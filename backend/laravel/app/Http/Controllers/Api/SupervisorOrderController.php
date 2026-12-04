<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Services\{OrderData, OrderReference, StoreStaffAccess, SupervisorOrderQueue};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class SupervisorOrderController extends Controller
{
    public function index(Request $request, StoreStaffAccess $access, OrderData $data, SupervisorOrderQueue $queues)
    {
        $input = $request->validate(['store_id'=>['prohibited'], 'user_id'=>['prohibited'], 'shopper_user_id'=>['prohibited'],
            'queue'=>['sometimes',Rule::in(['active','all','waiting','preparing','ready','schedule_reviews','resolutions'])],
            'status'=>['nullable',Rule::in(['waiting','preparing','ready_for_pickup','completed','canceled'])],
            'search'=>['nullable','string','max:100'], 'page'=>['sometimes','integer','between:1,100000'],
            'case_status'=>['sometimes',Rule::in(['all','pending','resolved'])]]);
        return DB::transaction(function () use ($request,$input,$access,$data,$queues) {
            $context=$access->resolve($request->user(),['supervisor']); $data->requireSchema();
            $query=$queues->filter(Order::where('store_id',$context['store']->store_id),$input['queue']??'active');
            if (!empty($input['status'])) $query->where('status',$input['status']);
            if (($input['queue']??'')==='resolutions' && ($input['case_status']??'all')!=='all') {
                $pending=($input['case_status']==='pending');
                $query->where(fn($q)=>$pending ? $q->whereNotIn('refund_status',['completed','declined'])
                    ->where(fn ($r) => $r->whereIn('claim_status',['no_show','unclaimed_pending_resolution'])->orWhereExists($queues->shortageQuery(...)))
                    : $q->where(fn($r)=>$r->whereIn('refund_status',['completed','declined'])->orWhereExists(fn($d)=>$d->selectRaw('1')->from('order_dispositions')->whereColumn('order_dispositions.order_id','orders.order_id'))));
            }
            $search=trim($input['search']??'');
            if ($search!=='') {
                $id=preg_match('/^(?:GE-ORD-)?0*([1-9][0-9]*)$/i',$search,$match)?(int)$match[1]:null;
                $pattern='%'.addcslashes($search,'%_\\').'%';
                $query->where(fn($q)=>$q->where('shopper_name','like',$pattern)->orWhere('store_name','like',$pattern)
                    ->when($id,fn($q)=>$q->orWhere('order_id',$id)));
            }
            $total=(clone $query)->count(); $last=max(1,(int)ceil($total/10));$page=min((int)($input['page']??1),$last);
            $orders=$query->orderBy('pickup_window_start_at')->orderBy('order_id')->offset(($page-1)*10)->limit(10)->get();
            $rows=$orders->map(function($order) use($queues,$data) {
                $pickup=$data->pickupSummary($order,true);
                return [...$order->only(['order_id','store_id','shopper_name','status','payment_method','payment_status','claim_status','reservation_status','refund_status','total_centavos']),
                    'order_reference'=>OrderReference::format($order->order_id),'pickup_window_start_at'=>$order->pickup_window_start_at?->toIso8601String(),
                    'pickup_window_end_at'=>$order->pickup_window_end_at?->toIso8601String(),'pickup_schedule_review_required'=>(bool)$order->pickup_schedule_review_required,
                    'operations'=>$queues->actions($order,$pickup)];
            });
            return response()->json(['store'=>$context['store']->only(['store_id','store_name','logo_url']), 'orders'=>$rows,
                'pagination'=>['current_page'=>$page,'last_page'=>$last,'per_page'=>10,'total'=>$total,'from'=>$total?($page-1)*10+1:0,'to'=>min($page*10,$total)],
                'server_time'=>now()->toIso8601String()])->header('Cache-Control','no-store, private');
        });
    }

    public function show(Request $request, int $order, StoreStaffAccess $access, OrderData $data, SupervisorOrderQueue $queues)
    {
        $request->validate(['store_id'=>['prohibited'],'shopper_user_id'=>['prohibited'],'resolution_only'=>['sometimes','boolean']]);
        return DB::transaction(function() use($request,$order,$access,$data,$queues) {
            $context=$access->resolve($request->user(),['supervisor']);$data->requireSchema();
            $query=Order::where('store_id',$context['store']->store_id)->whereKey($order);
            if($request->boolean('resolution_only'))$queues->filter($query,'resolutions');
            $record=$query->lockForUpdate()->firstOrFail();
            $present=$data->present($record,true);
            return response()->json(['store'=>$context['store']->only(['store_id','store_name','logo_url']),
                'order'=>[...$present,'operations'=>$queues->actions($record,$present['pickup']),
                    'resolution_history'=>DB::table('order_resolution_logs')->where('order_id',$order)->orderBy('id')->get(['id','action','reason','created_at']),
                    'dispositions'=>DB::table('order_dispositions')->where('order_id',$order)->orderBy('id')->get(['id','disposition','reason','created_at'])]])->header('Cache-Control','no-store, private');
        });
    }
}
