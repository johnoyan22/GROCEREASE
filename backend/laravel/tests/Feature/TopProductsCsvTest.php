<?php
namespace Tests\Feature;
use App\Models\{Order,OrderItem,StoreInventory};
use Illuminate\Support\Facades\DB;
use Tests\Support\TransactionTestCase;
class TopProductsCsvTest extends TransactionTestCase {
 public function test_rankings_keep_variants_inactive_history_and_full_immutable_csv():void {
  config(['reports.cache_store'=>'array','reports.page_size'=>10]);
  $credential=$this->ready();$o=Order::findOrFail($this->orderId);$this->travelTo($o->pickup_window_start_at->copy()->addMinutes(5));$this->cash();
  $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'),$this->identity($credential))->assertOk();$this->putJson($this->path('handover'),['physically_handed_over'=>true])->assertOk();
  $sum=$o->subtotal_centavos;
  for($i=1;$i<=24;$i++){
   $p=\Tests\Support\CategoryFixture::product(['store_id'=>$this->store->store_id,'product_name'=>$i===24?'=SUM(1,1)':($i===23?"Piñata, \"ñ\"\nItem":'Same historical name'),'sku'=>'TOP-'.$i,'category'=>'Staples']);
   $inv=StoreInventory::create(['store_id'=>$this->store->store_id,'product_id'=>$p->product_id,'selling_price'=>'1.00','hard_stock_qty'=>0,'soft_stock_qty'=>0,'status'=>'inactive']);
   OrderItem::create(['order_id'=>$o->order_id,'store_id'=>$o->store_id,'store_inventory_id'=>$inv->store_inventory_id,'product_name'=>$p->product_name,'sku'=>$p->sku,'size'=>'1 pack','selling_unit'=>'pack','quantity'=>$i,'unit_price_centavos'=>100,'line_total_centavos'=>$i*100]);$sum+=$i*100;
  }
  $o->forceFill(['subtotal_centavos'=>$sum,'total_centavos'=>$sum])->save();DB::table('order_payments')->where('order_id',$o->order_id)->update(['amount_centavos'=>$sum]);
  $f=['type'=>'top_products','from'=>now('Asia/Manila')->format('Y-m-d'),'until'=>now('Asia/Manila')->format('Y-m-d')];
  $report=$this->postJson('/api/reports',$f)->assertCreated()->json('report');
  $this->assertSame(20,$report['sections'][0]['row_count']);$this->assertCount(10,$report['sections'][0]['rows']);$this->assertSame(24,$report['sections'][0]['rows'][0]['quantity']);$this->assertSame('TOP-24',$report['sections'][0]['rows'][0]['sku']);
  $csv=$this->get('/api/reports/'.$report['id'].'/csv')->assertOk()->assertHeader('Content-Type','text/csv; charset=UTF-8')->getContent();
  $this->assertStringStartsWith("\xEF\xBB\xBF",$csv);$this->assertStringContainsString("'=SUM(1,1)",$csv);$this->assertStringContainsString('TOP-5',$csv);$this->assertStringNotContainsString('TOP-4,',$csv);$this->assertStringContainsString('Piñata',$csv);
  foreach(['_owner','_session','cashier_name','evidence_reference','quote_token'] as $private)$this->assertStringNotContainsString($private,$csv);
  DB::table('order_items')->where('order_id',$o->order_id)->update(['product_name'=>'Changed source']);
  $this->assertSame($csv,$this->get('/api/reports/'.$report['id'].'/csv')->assertOk()->getContent());
  $this->get('/api/reports/'.$report['id'].'/csv?store_id=2')->assertUnprocessable();
  $this->signIn($this->foreign)->get('/api/reports/'.$report['id'].'/csv')->assertForbidden();
  $this->signIn($this->inventoryWorker)->postJson('/api/reports',$f)->assertForbidden();
 }
 public function test_unpaid_or_unfulfilled_activity_does_not_rank_and_dates_are_scoped():void {
  config(['reports.cache_store'=>'array']);$this->signIn($this->supervisor)->postJson('/api/reports',['type'=>'top_products','from'=>'2026-10-19','until'=>'2026-10-21'])->assertCreated()->assertJsonPath('report.sections.0.row_count',0);
 }
}
