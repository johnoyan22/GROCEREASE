<?php
namespace Tests\Feature;

use App\Models\Order;
use Illuminate\Support\Facades\DB;
use Tests\Support\TransactionTestCase;

class ReportOnlyTaxTest extends TransactionTestCase
{
    public function test_checkout_uses_retail_price_without_tax_setup_or_an_added_tax(): void
    {
        $this->assertDatabaseCount('seller_tax_profiles',0);
        $this->signIn($this->shopper)->postJson('/api/shopper/checkout/quote',$this->cart())
            ->assertOk()->assertJsonPath('quote.total_centavos',13400)->assertJsonMissingPath('quote.tax_snapshot');
        $this->getJson('/api/shopper/stores/'.$this->store->store_id.'/products')->assertOk()->assertJsonMissingPath('products.0.tax_ready');
        $this->assertNull(Order::findOrFail($this->orderId)->tax_snapshot);
        $this->signIn($this->admin)->putJson('/api/admin/tax/profile',['registration'=>'vat_registered'])->assertNotFound();
        $this->signIn($this->supervisor)->putJson('/api/supervisor/tax/items/'.$this->inventory->store_inventory_id,[])->assertNotFound();
    }

    public function test_reference_report_has_completed_sales_without_fabricating_tax_payable(): void
    {
        config(['reports.cache_store'=>'array']);$credential=$this->ready();
        $this->travelTo(Order::findOrFail($this->orderId)->pickup_window_start_at->copy()->addMinutes(5));$this->cash();
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'),$this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'),['physically_handed_over'=>true])->assertOk();
        $f=['type'=>'tax_sales','from'=>now('Asia/Manila')->format('Y-m-d'),'until'=>now('Asia/Manila')->format('Y-m-d')];
        $r=$this->postJson('/api/reports',$f)->assertCreated()->assertJsonPath('report.title','Tax Reference Summary')->assertJsonPath('report.sections.0.rows.0.sales',13400)->assertJsonPath('report.metrics.2.value',null)->json('report');
        $this->get('/api/reports/'.$r['id'].'/csv')->assertOk()->assertSee('Unavailable');
        $this->get('/api/reports/'.$r['id'].'/pdf')->assertOk();
        $this->assertDatabaseCount('seller_tax_profiles',0);
        $this->signIn($this->inventoryWorker)->postJson('/api/reports',$f)->assertForbidden();
    }
}
