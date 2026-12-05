<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\StoreStaffAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class CashierController extends Controller
{
    private function json(array $data,int $status=200) { return response()->json($data,$status)->header('Cache-Control','private, no-store'); }
    private function query() { return DB::table('store_cashiers as c')->join('cashier_people as p','p.id','=','c.person_id')->join('stores as s','s.store_id','=','c.store_id')->select('c.id','c.person_id','c.store_id','c.status','c.version','c.superseded_at','p.full_name','p.code','s.store_name'); }
    public function index(Request $r, StoreStaffAccess $access) {
        return DB::transaction(function () use ($r, $access) {
            $store = $access->resolve($r->user(), ['supervisor'])['store']->store_id;
            abort_if(array_diff(array_keys($r->all()), ['q', 'status', 'page']), 422);
            $in = $r->validate([
                'q' => ['nullable', 'string', 'max:80'],
                'status' => ['sometimes', Rule::in(['all', 'active', 'inactive'])],
                'page' => ['sometimes', 'integer', 'between:1,100000'],
            ]);
            $q = $this->query()->where('c.store_id', $store);
            if(($in['status']??'all')!=='all')$q->where('c.status',$in['status']);
            if(!empty($in['q'])) {$term='%'.str_replace(['!','%','_'],['!!','!%','!_'],$in['q']).'%';$q->where(fn($q)=>$q->whereRaw("p.full_name LIKE ? ESCAPE '!'",[$term])->orWhereRaw("p.code LIKE ? ESCAPE '!'",[$term]));}
            return $this->json(['records'=>$q->orderBy('p.full_name')->orderBy('c.id')->paginate(15),'store_id'=>$store]);
        });
    }
    public function store(Request $r, StoreStaffAccess $access) { return $this->write($r, $access, null); }
    public function update(Request $r, int $cashier, StoreStaffAccess $access) { return $this->write($r, $access, $cashier); }
    private function write(Request $r, StoreStaffAccess $access, ?int $id) {
        return DB::transaction(function () use ($r, $access, $id) {
            $context = $access->resolve($r->user(), ['supervisor']);
            $store = $context['store']->store_id;
            $actor = $context['user']->id;
            abort_if(array_diff(array_keys($r->all()), ['full_name', 'status', 'expected_version', 'reason']), 422, 'Unsupported cashier fields.');
            $in = $r->validate([
                'full_name' => ['required', 'string', 'max:150', 'regex:/\S/u'],
                'status' => [$id ? 'required' : 'sometimes', Rule::in(['active', 'inactive'])],
                'reason' => [$id ? 'required' : 'nullable', 'string', 'min:3', 'max:500'],
                'expected_version' => $id ? ['required', 'integer', 'min:1'] : ['prohibited'],
            ]);
            $status = $in['status'] ?? 'active';
            $before = null;
            if ($id !== null) {
                $old = DB::table('store_cashiers')->where(['id' => $id, 'store_id' => $store])->lockForUpdate()->first();
                abort_unless($old, 404);
                abort_if($old->superseded_at,409,'This earlier membership is read only. The cashier was reassigned.');
                abort_unless((int)$old->version===(int)$in['expected_version'],409,'Cashier changed. Refresh before saving.');
                $person=DB::table('cashier_people')->where('id',$old->person_id)->lockForUpdate()->first();
                $active=DB::table('store_cashiers')->where('active_person_key',$person->id)->lockForUpdate()->first();
                abort_if($active && (int)$active->id!==$id,409,'This earlier membership is read only. The cashier was reassigned.');
                $before=(array)$this->query()->where('c.id',$id)->first();
                DB::table('cashier_people')->where('id',$person->id)->update(['full_name'=>trim($in['full_name']),'updated_at'=>now()]);
            } else {
                $personId=DB::table('cashier_people')->insertGetId(['code'=>'GE-C-'.strtoupper(str_replace('-','',(string)Str::uuid())),'full_name'=>trim($in['full_name']),'created_at'=>now(),'updated_at'=>now()]);
                $person=(object)['id'=>$personId];
            }
            $values=['status'=>$status,'active_person_key'=>$status==='active'?$person->id:null,'updated_by_user_id'=>$actor,'updated_at'=>now()];
            if ($id !== null) DB::table('store_cashiers')->where('id',$id)->update($values+['version'=>$old->version+1]);
            else $id=DB::table('store_cashiers')->insertGetId($values+['person_id'=>$person->id,'store_id'=>$store,'created_by_user_id'=>$actor,'created_at'=>now()]);
            $result=(array)$this->query()->where('c.id',$id)->first();
            $this->audit($id,$actor,$before?'updated':'created',$before,$result,$in['reason'] ?? 'Cashier added by Supervisor.');
            return $this->json(['cashier'=>$result]);
        },3);
    }
    private function audit(int $id,int $actor,string $action,?array $before,array $after,string $reason):void {
        DB::table('cashier_changes')->insert(['membership_id'=>$id,'actor_id'=>$actor,'action'=>$action,'before'=>$before?json_encode($before):null,'after'=>json_encode($after),'reason'=>trim($reason),'created_at'=>now()]);
    }
}
