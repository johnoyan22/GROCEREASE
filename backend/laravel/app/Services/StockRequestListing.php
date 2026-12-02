<?php

namespace App\Services;

use Illuminate\Http\Request;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class StockRequestListing
{
    public function page(Request $request, Builder $query, int $storeId, bool $addition): array
    {
        $input=$request->validate(['page'=>['required','integer','between:1,100000'],'search'=>['nullable','string','max:100'],
            'request_status'=>['nullable',Rule::in(['pending','approved','rejected'])], 'per_page'=>['prohibited']]);
        $table=$addition?'stock_receipts':'stock_adjustments';
        if (!empty($input['request_status'])) $query->where('status',$input['request_status']);
        $search=trim($input['search']??'');
        if ($search!=='') {
            $like='%'.addcslashes($search,'%_\\').'%';
            $query->where(function($q) use($table,$addition,$search,$like) {
                $q->where($addition?'description':'reason','like',$like)
                    ->orWhereExists(fn($p)=>$p->selectRaw('1')->from('store_inventory as si')->join('products as p','p.product_id','=','si.product_id')
                        ->whereColumn('si.store_inventory_id',$table.'.store_inventory_id')->where(fn($p)=>$p->where('p.product_name','like',$like)->orWhere('p.sku','like',$like)));
                if (preg_match('/^#?([1-9][0-9]*)$/',$search,$id)) $q->orWhere('id',(int)$id[1]);
                if (!$addition) {
                    $number=DB::getDriverName()==='sqlite'
                        ? "CASE WHEN b.reference GLOB 'B-[0-9]*' AND substr(b.reference,3) NOT GLOB '*[^0-9]*' THEN b.reference ELSE 'B-' || printf('%06d',b.id) END"
                        : "CASE WHEN b.reference REGEXP '^B-[0-9]+$' THEN b.reference ELSE CONCAT('B-',LPAD(b.id,GREATEST(6,CHAR_LENGTH(b.id)),'0')) END";
                    $q->orWhereExists(fn($b)=>$b->selectRaw('1')->from('inventory_batches as b')->whereColumn('b.id','stock_adjustments.inventory_batch_id')->whereRaw($number.' LIKE ?',[$like]));
                }
            });
        }
        $total=(clone $query)->count();$last=max(1,(int)ceil($total/10));$page=min((int)$input['page'],$last);
        $additions=DB::table('stock_receipts')->where('store_id',$storeId)->where('status','pending')->count();
        $corrections=DB::table('stock_adjustments')->where('store_id',$storeId)->where('status','pending')->count();
        return ['rows'=>$query->orderByDesc('id')->offset(($page-1)*10)->limit(10)->get(),
            'pagination'=>['current_page'=>$page,'last_page'=>$last,'per_page'=>10,'total'=>$total,'from'=>$total?($page-1)*10+1:0,'to'=>min($page*10,$total)],
            'pending_counts'=>['addition'=>$additions,'correction'=>$corrections,'total'=>$additions+$corrections]];
    }
}
