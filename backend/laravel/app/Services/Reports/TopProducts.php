<?php
namespace App\Services\Reports;
use App\Services\StockCost;
class TopProducts {
 public function build(array $filters):array {
  $source=app(CompletedPurchases::class)->load($filters);$groups=[];
  foreach($source['rows'] as $sale){$o=$sale['order'];foreach($sale['lines'] as $line){
   $key=json_encode([$o->store_id,$line->store_inventory_id,$line->sku,$line->size,$line->selling_unit]);
   $groups[$key]??=['store'=>$o->store_name.' (#'.$o->store_id.')','store_id'=>$o->store_id,'inventory_id'=>(int)$line->store_inventory_id,'product'=>$line->product_name,'sku'=>$line->sku,'size'=>$line->size,'unit'=>$line->selling_unit??'Unrecorded','quantity'=>0,'amount'=>0,'orders'=>[]];
   $g=&$groups[$key];$g['product']=$line->product_name;$g['quantity']=StockCost::add($g['quantity'],(int)$line->quantity);$g['amount']=StockCost::add($g['amount'],(int)$line->line_total_centavos);$g['orders'][$o->order_id]=true;unset($g);
  }}
  $byStore=[];foreach($groups as $g)$byStore[$g['store_id']][]=$g;ksort($byStore);$rows=[];
  foreach($byStore as $group){usort($group,fn($a,$b)=>[-$a['quantity'],$a['inventory_id'],$a['sku'],$a['size'],$a['unit']]<=>[-$b['quantity'],$b['inventory_id'],$b['sku'],$b['size'],$b['unit']]);foreach(array_slice($group,0,20) as $i=>$g){$g['rank']=$i+1;$g['orders']=count($g['orders']);$rows[]=$g;}}
  $columns=[];foreach(['rank'=>'Rank','store'=>'Store','product'=>'Product (recorded)','sku'=>'SKU','size'=>'Size','unit'=>'Unit','quantity'=>'Purchased quantity','orders'=>'Completed orders','amount'=>'Merchandise sales'] as $key=>$label)$columns[]=['key'=>$key,'label'=>$label,'format'=>$key==='amount'?'money':'text','weight'=>in_array($key,['store','product'])?2:1];
  return ['metrics'=>[['label'=>'Ranked products','value'=>count($rows),'format'=>'number']],'sections'=>[['key'=>'top_products','title'=>'Top 20 Most Purchased Products','basis'=>'Verified paid physical handover date (PH); up to 20 per store.','columns'=>$columns,'rows'=>$rows,'row_count'=>count($rows)]],'notes'=>['Quantity ranks mix selling units; a bag, can and bottle are not equivalent measures of weight. Recorded merchandise amounts exclude platform fees and are before refunds.']];
 }
}
