<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Store;
use App\Models\StoreInventory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\CategoryFixture;
use Tests\Support\TransactionTestCase;

class OrderShortageTest extends TransactionTestCase
{
    private function product(Store $store, string $name, string $price = '67.00', int $stock = 4, string $category = 'Staples'): StoreInventory
    {
        $product = CategoryFixture::product(['store_id' => $store->store_id, 'product_name' => $name, 'sku' => (string) Str::ulid(), 'size' => '500 g', 'category' => $category]);
        return StoreInventory::create([
            'store_id' => $store->store_id, 'product_id' => $product->product_id, 'selling_price' => $price,
            'hard_stock_qty' => $stock, 'status' => 'active',
        ]);
    }

    private function start(int $order): int
    {
        $this->assignWorker($order);
        $this->putJson($this->path('status', $order), ['status' => 'preparing'])->assertOk();
        return Order::findOrFail($order)->items()->firstOrFail()->order_item_id;
    }

    public function test_partial_replacement_preserves_purchase_and_uses_the_actual_batch(): void
    {
        $this->store->forceFill(['paid_order_holding_hours' => 24])->save();
        config(['demo.enabled' => true]);
        $this->signIn($this->admin)->postJson('/api/admin/worker-incentives/stores/'.$this->store->store_id.'/configure', [
            'rate' => '1.50', 'credits' => 3, 'effective_on' => '2026-10-19', 'expected_plan_id' => null,
            'expected_version' => 0, 'idempotency_key' => (string) Str::uuid(), 'reason' => 'Isolated shortage test',
        ])->assertOk();
        $this->recordProviderPayment();
        Order::whereKey($this->orderId)->update(['accounting_context' => 'test']);
        $payment = (array) DB::table('order_payments')->first();
        $item = $this->start($this->orderId);
        $originalBatch = $this->inventory->batches()->firstOrFail();
        $originalBatch->decrement('remaining_quantity');
        $availableBatch = app(\App\Services\BatchStock::class)->create($this->inventory, 1);
        DB::table('order_batch_allocations')->where('order_item_id', $item)->update(['quantity' => 1]);
        DB::table('order_batch_allocations')->insert([
            'order_item_id' => $item, 'inventory_batch_id' => $availableBatch->id, 'quantity' => 1,
            'status' => 'reserved', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $replacement = $this->product($this->store, 'Same-price rice');
        $foreign = $this->product($this->otherStore, 'Foreign rice');
        $costly = $this->product($this->store, 'Costly rice', '68.00');
        $differentCategory = $this->product($this->store, 'Same-price chips', category: 'Snacks');
        $soldOut = $this->product($this->store, 'Sold out rice', stock: 0);
        $base = 'items/'.$item.'/';
        $this->getJson($this->path($base.'substitutes').'?quantity=1')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'Same-price rice')->assertJsonPath('data.0.unit_price_centavos', 6700);
        $this->getJson($this->path($base.'substitutes').'?quantity=1&q=chips')->assertOk()->assertJsonCount(0, 'data');
        foreach ([$foreign, $costly, $differentCategory, $soldOut] as $ineligible) {
            $this->putJson($this->path($base.'shortage'), ['quantity' => 1, 'replacement_inventory_id' => $ineligible->getKey()])->assertUnprocessable();
        }
        $offer = ['quantity' => 1, 'replacement_inventory_id' => $replacement->getKey()];
        $this->putJson($this->path($base.'shortage'), $offer)->assertUnprocessable();
        $offer['batches'] = [['batch_id' => $originalBatch->id, 'quantity' => 1]];
        $this->signIn($this->foreign)->putJson($this->path($base.'shortage'), $offer)->assertNotFound();
        $this->signIn($this->supervisor)->putJson($this->path($base.'shortage'), $offer)->assertOk()
            ->assertJsonPath('order.items.0.shortage.status', 'proposed');
        $this->putJson($this->path($base.'shortage'), $offer)->assertOk();
        $this->assertDatabaseCount('order_item_shortages', 1);
        $this->assertDatabaseHas('inventory_batches', ['store_inventory_id' => $this->inventory->getKey(), 'status' => 'on_hold', 'remaining_quantity' => 1]);
        $this->assertSame(98, $this->inventory->fresh()->availableStock());
        $this->putJson($this->path('status'), ['status' => 'ready_for_pickup'])->assertConflict();
        $this->putJson($this->path('preparation-completion'), ['role' => 'preparation', 'packing_confirmed' => true])->assertConflict();
        $decision = $this->shopperPath($base.'substitution');
        $this->signIn($this->other)->putJson($decision, ['decision' => 'accepted'])->assertNotFound();
        $this->signIn($this->shopper)->getJson('/api/shopper/order-notifications')->assertOk()->assertSee('accept or decline');
        $this->putJson($decision, ['decision' => 'accepted'])->assertOk()->assertJsonPath('order.items.0.shortage.status', 'accepted');
        $this->putJson($decision, ['decision' => 'accepted'])->assertOk();
        $this->assertSame(1, $replacement->fresh()->soft_stock_qty);
        $this->signIn($this->inventoryWorker)->putJson('/api/staff/orders/'.$this->orderId.'/preparation', [
            'items' => [['order_item_id' => $item, 'prepared_qty' => 2]],
        ])->assertOk();
        $this->signIn($this->supervisor)->putJson($this->path('preparation-completion'), ['role' => 'preparation', 'packing_confirmed' => true])->assertOk();
        $this->putJson($this->path('status'), ['status' => 'ready_for_pickup'])->assertOk();
        $order = Order::findOrFail($this->orderId);
        $this->travelTo($order->pickup_window_start_at->copy()->addMinutes(5));
        $credential = $this->signIn($this->shopper)->getJson($this->shopperPath('pickup'))->assertOk()->json('credential');
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertConflict();
        $this->assertSame($payment, (array) DB::table('order_payments')->first());
        $this->assertSame(99, $this->inventory->fresh()->hard_stock_qty);
        $this->assertSame(3, $replacement->fresh()->hard_stock_qty);
        $this->assertDatabaseCount('worker_incentive_outbox', 1);
        $this->assertDatabaseHas('order_batch_allocations', ['order_item_id' => $item, 'inventory_batch_id' => $replacement->batches()->value('id'), 'fulfilled_quantity' => 1]);
        $this->assertDatabaseHas('order_batch_allocations', ['order_item_id' => $item, 'inventory_batch_id' => $availableBatch->id, 'fulfilled_quantity' => 1]);
        $this->assertDatabaseHas('order_batch_allocations', ['order_item_id' => $item, 'inventory_batch_id' => $originalBatch->id, 'status' => 'released']);
        $this->signIn($this->shopper)->getJson($this->shopperPath('receipt'))->assertOk()
            ->assertJsonPath('receipt.order.items.0.product_name', 'Rice')
            ->assertJsonPath('receipt.order.items.0.substitution.replacement_name', 'Same-price rice')
            ->assertJsonPath('receipt.order.total_centavos', $order->total_centavos);
    }

    public function test_last_unit_unavailability_and_decline_stay_unresolved_without_no_show(): void
    {
        $second = $this->placeOrder();
        $third = $this->placeOrder();
        $this->recordProviderPayment();
        $replacement = $this->product($this->store, 'Last unit', stock: 1);
        $items = [];
        foreach ([$this->orderId, $second, $third] as $order) {
            $items[$order] = $this->start($order);
            $this->putJson($this->path('items/'.$items[$order].'/shortage', $order), [
                'quantity' => 1, 'replacement_inventory_id' => $replacement->getKey(),
            ])->assertOk();
        }
        $this->signIn($this->shopper)->putJson('/api/shopper/orders/'.$third.'/items/'.$items[$third].'/substitution', ['decision' => 'declined'])
            ->assertOk()->assertJsonPath('order.items.0.shortage.status', 'declined');
        $this->putJson('/api/shopper/orders/'.$second.'/items/'.$items[$second].'/substitution', ['decision' => 'accepted'])->assertOk()
            ->assertJsonPath('order.items.0.shortage.status', 'accepted');
        $this->putJson($this->shopperPath('items/'.$items[$this->orderId].'/substitution'), ['decision' => 'accepted'])->assertOk()
            ->assertJsonPath('order.items.0.shortage.status', 'unavailable');
        $this->assertSame(1, $replacement->fresh()->soft_stock_qty);
        $this->signIn($this->supervisor)->putJson($this->path('refund-review'), ['reason' => 'Prepaid store shortage'])->assertOk()
            ->assertJsonPath('order.payment_status', 'paid')->assertJsonPath('order.refund_status', 'pending');
        $this->putJson($this->path('refund-review'), ['reason' => 'Retry'])->assertOk();
        $this->assertDatabaseCount('order_resolution_logs', 1);
        $this->assertDatabaseCount('cop_strikes', 0);
        $this->putJson($this->path('cash-payment', $third), ['cash_collected' => true])->assertConflict();
        $this->signIn($this->shopper)->getJson('/api/shopper/orders/'.$third.'/pickup')->assertOk()->assertJsonPath('credential', null);
    }
}
