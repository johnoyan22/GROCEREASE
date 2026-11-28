<?php

namespace Tests\Feature;

use App\Models\Order;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\TransactionTestCase;

class ProductMarkupTest extends TransactionTestCase
{
    private function setting(?int $rate, int $version = 0)
    {
        return $this->signIn($this->admin)->postJson('/api/admin/financial/'.$this->store->store_id.'/markup', [
            'mode'=>'test', 'expected_version'=>$version, 'rate_bps'=>$rate, 'approval_note'=>'Supermarket-approved suggestion',
            'reason'=>'Approved pricing guidance', 'idempotency_key'=>(string)Str::uuid(),
        ]);
    }

    private function receive(?string $cost, string $received): int
    {
        $id=$this->signIn($this->inventoryWorker)->postJson('/api/inventory/items/'.$this->inventory->store_inventory_id.'/stock-receipts',[
            'operation_id'=>(string)Str::uuid(),'quantity'=>10,'received_date'=>$received,'expiry_date'=>'2027-01-01','description'=>'Approved price test receipt','unit_purchase_cost'=>$cost,
        ])->assertCreated()->json('receipt.id');
        $this->signIn($this->supervisor)->putJson('/api/supervisor/stock-receipts/'.$id.'/decision',['decision'=>'approved'])->assertOk();
        return $id;
    }

    private function batches()
    {
        return $this->getJson('/api/inventory/items/'.$this->inventory->store_inventory_id.'/batches');
    }

    public function test_latest_approved_cost_suggestion_manual_override_catalog_and_checkout(): void
    {
        $previousOrder=Order::findOrFail($this->orderId)->total_centavos;
        $this->receive('90.00','2026-10-17'); $this->receive('80.00','2026-10-18');
        $version=$this->setting(2000)->assertOk()->json('result.version');
        $this->assertSame('67.00',$this->inventory->fresh()->selling_price);
        $this->signIn($this->supervisor); $this->batches()->assertOk()->assertJsonPath('pricing_suggestion.unit_cost_centavos',8000)
            ->assertJsonPath('pricing_suggestion.received_date','2026-10-18')->assertJsonPath('pricing_suggestion.suggested_centavos',9600);
        $path='/api/supervisor/inventory/items/'.$this->inventory->store_inventory_id.'/price';
        $this->putJson($path,['selling_price'=>'96.00','expected_price'=>'67.00'])->assertOk();
        $this->putJson($path,['selling_price'=>'95.00','expected_price'=>'96.00'])->assertOk()->assertJsonPath('selling_price','95.00');
        $this->putJson($path,['selling_price'=>'90.00','expected_price'=>'67.00'])->assertConflict();
        $this->setting(3000,$version)->assertOk(); $this->assertSame('95.00',$this->inventory->fresh()->selling_price);
        $this->assertSame($previousOrder,Order::findOrFail($this->orderId)->total_centavos);
        $this->signIn($this->shopper)->getJson('/api/shopper/stores/'.$this->store->store_id.'/products')->assertOk()->assertJsonPath('products.0.selling_price','95.00')->assertDontSee('unit_cost_centavos');
        $cart=$this->cart(); $cart['items'][0]['quantity']=1;
        $quote=$this->postJson('/api/shopper/checkout/quote',$cart)->assertOk()->assertJsonPath('quote.total_centavos',9500)->json('quote_token');
        $this->postJson('/api/shopper/orders',$cart+['quote_token'=>$quote,'idempotency_key'=>(string)Str::uuid()])->assertCreated()->assertJsonPath('order.total_centavos',9500);
        $this->assertDatabaseCount('selling_price_changes',2);
        $this->signIn($this->foreign)->putJson($path,['selling_price'=>'50.00','expected_price'=>'95.00'])->assertNotFound();
        $this->signIn($this->inventoryWorker)->putJson($path,['selling_price'=>'50.00','expected_price'=>'95.00'])->assertForbidden();
    }

    public function test_missing_cost_or_markup_keeps_manual_pricing_and_unknown_cost_is_never_inferred(): void
    {
        $this->setting(2000)->assertOk(); $this->signIn($this->supervisor);
        $this->batches()->assertOk()->assertJsonPath('pricing_suggestion.suggested_centavos',null)->assertJsonPath('pricing_suggestion.unit_cost_centavos',null);
        $this->receive(null,'2026-10-18'); $this->batches()->assertOk()->assertJsonPath('pricing_suggestion.unit_cost_centavos',null);
        $this->putJson('/api/supervisor/inventory/items/'.$this->inventory->store_inventory_id.'/price',['selling_price'=>'95.00','expected_price'=>'67.00'])->assertOk();
        $v=DB::table('store_markup_versions')->max('id'); $this->setting(null,$v)->assertOk();
        $this->receive('80.00','2026-10-19'); $this->batches()->assertOk()->assertJsonPath('pricing_suggestion.unit_cost_centavos',8000)->assertJsonPath('pricing_suggestion.suggested_centavos',null);
    }
}
