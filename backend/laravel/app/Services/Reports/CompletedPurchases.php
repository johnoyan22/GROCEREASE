<?php
namespace App\Services\Reports;

use App\Models\Order;
use App\Services\{PaymentEvidence,StockCost};
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class CompletedPurchases
{
 private int $count=0;
 private function rows($q){$rows=$q->limit(config('reports.max_source_rows')+1)->get();$this->count+=$rows->count();abort_if($this->count>config('reports.max_source_rows'),422,'Too many sales source records. Narrow the period/store; no rows were truncated.');return $rows;}
 public function load(array $f):array {
  foreach(['orders','order_handovers','order_payments','order_items'] as $table) abort_unless(\Illuminate\Support\Facades\Schema::hasTable($table),503,'Sales source unavailable: '.$table);
  $this->count=0;$start=CarbonImmutable::parse($f['from'],'Asia/Manila')->startOfDay()->utc();$end=CarbonImmutable::parse($f['until'],'Asia/Manila')->addDay()->startOfDay()->utc();
  $h=$this->rows(DB::table('order_handovers as h')->join('orders as o','o.order_id','=','h.order_id')->when($f['store_id']!==null,fn($q)=>$q->where('o.store_id',$f['store_id']))->where('h.handed_over_at','>=',$start)->where('h.handed_over_at','<',$end)->orderBy('h.handed_over_at')->orderBy('h.id')->select('h.*'));
  $orders=$this->rows(Order::whereIn('order_id',$h->pluck('order_id')))->keyBy('order_id');
  $payments=$this->rows(DB::table('order_payments')->whereIn('id',$h->pluck('order_payment_id')))->keyBy('id');
  $items=$this->rows(DB::table('order_items')->whereIn('order_id',$orders->keys())->orderBy('order_item_id'))->groupBy('order_id');
  $rows=[];$seen=[];$excluded=0;$otherModes=0;
  foreach($h as $handover){
   abort_if(isset($seen[$handover->order_id]),422,'Duplicate physical handover source. Reconcile before reporting.');$seen[$handover->order_id]=true;
   $o=$orders->get($handover->order_id);$p=$payments->get($handover->order_payment_id);
   if(!$o||$o->status!=='completed'||$o->claim_status!=='completed'||$o->reservation_status!=='fulfilled'||!$p||(int)$p->order_id!==$o->order_id||!app(PaymentEvidence::class)->valid($o,$p)){$excluded++;continue;}
   if(($f['mode']??'all')!=='all'&&app(PaymentEvidence::class)->mode($p)!==$f['mode']){$otherModes++;continue;}
   abort_unless($o->currency==='PHP'&&$o->subtotal_centavos>=0&&$o->service_fee_centavos>=0&&StockCost::add($o->subtotal_centavos,$o->service_fee_centavos)===$o->total_centavos,422,'Inconsistent completed order totals.');
   $lines=$items->get($o->order_id,collect());abort_if($lines->isEmpty(),422,'A completed sale has no item source.');$sum=0;
   foreach($lines as $line){abort_unless((int)$line->store_id===$o->store_id&&$line->quantity>0&&$line->unit_price_centavos>=0&&StockCost::multiply((int)$line->quantity,(int)$line->unit_price_centavos)===(int)$line->line_total_centavos,422,'Completed item quantities/prices do not reconcile.');$sum=StockCost::add($sum,(int)$line->line_total_centavos);}
   abort_unless($sum===$o->subtotal_centavos,422,'Completed merchandise lines do not match the accepted subtotal.');
   $rows[]=['order'=>$o,'payment'=>$p,'handover'=>$handover,'lines'=>$lines,'date'=>CarbonImmutable::parse($handover->handed_over_at,'UTC')->setTimezone('Asia/Manila')->format('Y-m-d')];
  }
  return compact('rows','excluded','otherModes')+['source_rows'=>$this->count];
 }
}
