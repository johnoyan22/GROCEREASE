<?php

namespace Tests\Feature;

use App\Models\StoreInventory;
use App\Services\OrderReference;
use Illuminate\Support\Facades\DB;
use Tests\Support\CategoryFixture;
use Tests\Support\TransactionTestCase;

class StaffActivityTest extends TransactionTestCase
{
    public function test_product_changes_notify_other_store_staff_and_ignore_no_op_edits(): void
    {
        $payload = [
            'product_name' => 'Juice', 'size_amount' => 1, 'size_unit' => 'L', 'selling_unit' => 'bottle',
            'category_id' => CategoryFixture::id($this->store->store_id, 'Beverages'), 'selling_price' => '25.50', 'status' => 'active',
        ];
        $item = $this->signIn($this->inventoryWorker)->postJson('/api/inventory/items', $payload)
            ->assertCreated()->json('inventory.store_inventory_id');
        $path = '/api/inventory/items/'.$item;
        $this->putJson($path, $payload)->assertOk();
        $this->putJson($path, array_replace($payload, ['product_name' => 'Orange Juice']))->assertOk();
        $this->putJson($path, array_replace($payload, ['product_name' => 'Orange Juice', 'status' => 'inactive']))->assertOk();
        $this->getJson('/api/staff/activity')->assertOk()->assertJsonPath('unread.products', 0);

        $summary = $this->signIn($this->supervisor)->getJson('/api/staff/activity?recent=1')->assertOk()
            ->assertJsonPath('unread.products', 3)->assertJsonPath('recent.products.0.title', 'Product deactivated')
            ->assertJsonPath('recent.products.0.subject', 'Orange Juice')->assertJsonPath('recent.products.2.title', 'Product added');
        $this->putJson('/api/staff/activity/products/read', ['store' => $this->store->store_id, 'through' => $summary->json('through.products')])->assertOk();
        $this->getJson('/api/staff/activity?recent=1')->assertOk()->assertJsonPath('unread.products', 0)
            ->assertJsonPath('recent.products.0.unread', false)->assertJsonPath('unread.orders', 1);
        $this->putJson('/api/supervisor/inventory/items/'.$item.'/price', ['selling_price' => '27', 'expected_price' => '25.50'])->assertOk();
        $this->signIn($this->inventoryWorker)->getJson('/api/staff/activity?recent=1')->assertOk()
            ->assertJsonPath('unread.products', 1)->assertJsonPath('recent.products.0.title', 'Selling price updated');
        $this->signIn($this->foreign)->getJson('/api/staff/activity?recent=1')->assertOk()->assertJsonCount(0, 'recent.products');
    }

    public function test_order_updates_are_store_scoped_and_opening_acknowledges_only_the_seen_snapshot(): void
    {
        $first = $this->signIn($this->supervisor)->getJson('/api/staff/activity?recent=1')->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('unread.orders', 1)
            ->assertJsonPath('recent.orders.0.title', 'New order')
            ->assertJsonPath('recent.orders.0.subject', OrderReference::format($this->orderId))->json('through.orders');
        $this->signIn($this->shopper)->putJson($this->shopperPath('cancellation'), ['reason' => 'Changed schedule'])->assertOk();
        $input = ['store' => $this->store->store_id, 'through' => $first];
        $this->signIn($this->supervisor)->putJson('/api/staff/activity/orders/read', $input)->assertOk();
        $second = $this->getJson('/api/staff/activity?recent=1')->assertOk()->assertJsonPath('unread.orders', 1)
            ->assertJsonPath('recent.orders.0.title', 'Order canceled')->assertJsonPath('recent.orders.0.unread', true)
            ->assertJsonPath('recent.orders.1.unread', false)->json('through.orders');
        $this->putJson('/api/staff/activity/orders/read', array_replace($input, ['through' => $second]))->assertOk();
        $this->putJson('/api/staff/activity/orders/read', $input)->assertOk();
        $this->getJson('/api/staff/activity')->assertOk()->assertJsonPath('unread.orders', 0);
        $this->signIn($this->inventoryWorker)->getJson('/api/staff/activity')->assertOk()->assertJsonPath('unread.orders', 2);
        $this->signIn($this->foreign)->getJson('/api/staff/activity')->assertOk()->assertJsonPath('unread.orders', 0);
        $this->putJson('/api/staff/activity/orders/read', $input)->assertConflict();
        $this->putJson('/api/staff/activity/orders/read', array_replace($input, ['store' => $this->otherStore->store_id]))->assertNotFound();
        $this->signIn($this->shopper)->getJson('/api/staff/activity')->assertForbidden();
    }

    public function test_low_stock_badge_reuses_each_users_alerts_and_opening_one_product_keeps_other_alerts_unread(): void
    {
        $other = CategoryFixture::product(['store_id' => $this->store->store_id, 'product_name' => 'Tea', 'sku' => 'TEA', 'category' => 'Beverages']);
        $tea = StoreInventory::create([
            'store_id' => $this->store->store_id, 'product_id' => $other->product_id,
            'selling_price' => '10.00', 'hard_stock_qty' => 0, 'soft_stock_qty' => 0, 'status' => 'active',
        ]);
        $this->signIn($this->supervisor);
        foreach ([$this->inventory, $tea] as $item) {
            $this->putJson('/api/supervisor/inventory/items/'.$item->store_inventory_id.'/policy', [
                'low_stock_threshold' => $item->hard_stock_qty, 'max_per_order' => null,
            ])->assertOk();
        }
        $through = $this->getJson('/api/staff/activity')->assertOk()->assertJsonPath('unread.low_stock', 2)->json('through.low_stock');
        $input = ['store' => $this->store->store_id, 'through' => $through];
        $this->putJson('/api/staff/activity/low_stock/read', $input + ['product' => $this->inventory->store_inventory_id])->assertOk();
        $this->getJson('/api/staff/activity')->assertOk()->assertJsonPath('unread.low_stock', 1);
        $unread = $this->getJson('/api/staff/low-stock-notifications?unread=1')->assertOk()->assertJsonPath('unread_count', 1)->json('notifications.0.id');
        $this->putJson('/api/staff/low-stock-notifications/'.$unread.'/read')->assertOk();
        $this->getJson('/api/staff/activity')->assertOk()->assertJsonPath('unread.low_stock', 0);
        $this->signIn($this->inventoryWorker)->getJson('/api/staff/activity')->assertOk()->assertJsonPath('unread.low_stock', 2);
        $this->getJson('/api/inventory/low-stock')->assertOk()->assertJsonPath('pagination.total', 2);
        $this->assertSame(2, DB::table('low_stock_episodes')->whereNull('closed_at')->count());
    }
}
