<?php

namespace Tests\Feature;

use App\Models\{Order, OrderItem, StoreInventory};
use Illuminate\Support\Facades\{Cache, DB};
use Tests\Support\{CategoryFixture, TransactionTestCase};

class SupervisorTopProductsTest extends TransactionTestCase
{
    public function test_quantity_ranking_keeps_variants_and_ties_and_caps_the_dashboard_at_twenty(): void
    {
        $canceled = $this->placeOrder();
        $this->putJson('/api/shopper/orders/'.$canceled.'/cancellation', ['reason' => 'Changed plan'])->assertOk();
        $this->placeOrder(); // Still waiting after the main order is handed over.
        $this->signIn($this->supervisor)->getJson('/api/dashboard/summary')->assertOk()->assertJsonCount(0, 'top_products.rows');
        $order = $this->completeOrder();

        // Use purchased snapshots of similarly named products with different pack sizes.
        // The original Rice line sells fewer units at much higher revenue.
        $variants = [
            ['1 kg', 5, 200, 'Budget rice'],
            ['2 kg', 5, 100, 'Budget rice'],
            ['03 kg', 1, 100, 'Budget rice'],
            ...array_map(fn ($i) => [sprintf('%02d kg', $i), 1, 100, 'Budget rice'], range(4, 20)),
        ];
        $this->inventory->update(['status' => 'inactive']);
        $subtotal = $order->subtotal_centavos;
        foreach ($variants as $i => [$size, $quantity, $price, $name]) {
            $product = CategoryFixture::product([
                'store_id' => $this->store->store_id, 'product_name' => $name, 'sku' => 'TOP-'.$i, 'category' => 'Staples',
            ]);
            $inventory = StoreInventory::create([
                'store_id' => $this->store->store_id, 'product_id' => $product->product_id,
                'selling_price' => '1.00', 'hard_stock_qty' => 0, 'soft_stock_qty' => 0, 'status' => 'inactive',
            ]);
            $lineTotal = $quantity * $price;
            OrderItem::create([
                'order_id' => $order->order_id, 'store_id' => $order->store_id,
                'store_inventory_id' => $inventory->store_inventory_id, 'product_name' => $name,
                'sku' => $product->sku, 'size' => $size, 'selling_unit' => 'bag', 'quantity' => $quantity,
                'unit_price_centavos' => $price, 'line_total_centavos' => $lineTotal,
            ]);
            $subtotal += $lineTotal;
            if (!in_array($i + 2, [2, 3, 4, 21], true)) {
                continue;
            }
            $total = $subtotal + $order->service_fee_centavos;
            $order->forceFill(['subtotal_centavos' => $subtotal, 'total_centavos' => $total])->save();
            DB::table('order_payments')->where('order_id', $order->order_id)->update(['amount_centavos' => $total]);

            DB::enableQueryLog();
            DB::flushQueryLog();
            $response = $this->getJson('/api/dashboard/summary')->assertOk()
                ->assertJsonPath('active_orders', 1)->assertJsonPath('sales.completed_today', 1)
                ->assertJsonPath('sales.sales_today_centavos', $subtotal)->assertJsonPath('top_products.available', true)
                ->assertJsonCount(min($i + 2, 20), 'top_products.rows')
                ->assertJsonPath('top_products.rows.0.product', 'Budget rice')
                ->assertJsonPath('top_products.rows.0.unit', 'bag')
                ->assertJsonPath('top_products.rows.0.size', '1 kg')->assertJsonPath('top_products.rows.0.quantity', 5);
            $handoverReads = collect(DB::getQueryLog())->filter(fn ($query) => str_contains($query['query'], 'from "order_handovers" as "h"'));
            $this->assertCount(1, $handoverReads);
            DB::disableQueryLog();

            $rows = $response->json('top_products.rows');
            $this->assertSame(range(1, count($rows)), array_column($rows, 'rank'));
            $this->assertSame('Rice', $rows[$i === 0 ? 1 : 2]['product']);
            if ($i > 0) {
                $this->assertSame('2 kg', $rows[1]['size']);
                $this->assertSame(5, $rows[1]['quantity']);
            }
        }
        $this->assertNotContains('20 kg', array_column($rows, 'size'));
    }

    public function test_two_stores_with_sales_see_only_their_own_ranking_and_sales(): void
    {
        $firstOrder = $this->completeOrder();
        $original = [$this->store, $this->supervisor, $this->inventoryWorker, $this->inventory, $this->orderId];

        $this->store = $this->otherStore;
        $this->supervisor = $this->foreign;
        $this->inventoryWorker = $this->account('inventory_worker', $this->otherStore, $this->admin);
        $product = CategoryFixture::product([
            'store_id' => $this->otherStore->store_id, 'product_name' => 'Foreign oil', 'sku' => 'FOREIGN-OIL', 'category' => 'Staples',
        ]);
        $this->inventory = StoreInventory::create([
            'store_id' => $this->otherStore->store_id, 'product_id' => $product->product_id,
            'selling_price' => '25.00', 'hard_stock_qty' => 100, 'soft_stock_qty' => 0, 'status' => 'active',
        ]);
        $this->orderId = $this->placeOrder();
        $secondOrder = $this->completeOrder();
        [$this->store, $this->supervisor, $this->inventoryWorker, $this->inventory, $this->orderId] = $original;

        foreach ([[$this->supervisor, $firstOrder, 'Rice'], [$this->foreign, $secondOrder, 'Foreign oil']] as [$user, $order, $name]) {
            $this->signIn($user)->getJson('/api/dashboard/summary')->assertOk()
                ->assertJsonCount(1, 'top_products.rows')->assertJsonPath('top_products.rows.0.product', $name)
                ->assertJsonPath('sales.days.5.sales_centavos', $order === $firstOrder ? $order->subtotal_centavos : 0)
                ->assertJsonPath('sales.sales_today_centavos', $order === $secondOrder ? $order->subtotal_centavos : 0);
        }
    }

    public function test_retired_report_is_unavailable_for_generation_and_daily_sales_still_exports(): void
    {
        config(['reports.cache_store' => 'array']);
        $this->signIn($this->supervisor)->getJson('/api/reports/options')->assertOk()->assertJsonMissing(['id' => 'top_products']);
        $this->postJson('/api/reports', ['type' => 'top_products'])->assertUnprocessable()->assertJsonValidationErrors('type');
        $report = $this->postJson('/api/reports', ['type' => 'daily_sales'])->assertCreated()->json('report');
        $this->get('/api/reports/'.$report['id'].'/csv')->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8');
        $this->get('/api/reports/'.$report['id'].'/pdf')->assertOk()->assertHeader('Content-Type', 'application/pdf');
    }

    public function test_saved_top_products_report_can_still_be_read_and_exported_with_its_original_retention(): void
    {
        config(['reports.cache_store' => 'array']);
        $this->signIn($this->supervisor)->getJson('/api/reports/options')->assertOk();
        $id = str_repeat('c', 64);
        $label = 'Top 20 Most Purchased Products';
        $date = now('Asia/Manila')->toDateString();
        $snapshot = [
            'id' => $id, 'type' => 'top_products', 'title' => $label, 'role' => 'supervisor', 'generated_by' => 'Fixture',
            'generated_at' => now()->toIso8601String(), 'expires_at' => now()->addMinutes(20)->toIso8601String(),
            'filters' => ['type' => 'top_products', 'store_id' => $this->store->store_id, 'from' => $date, 'until' => $date],
            'store_label' => $this->store->store_name, 'metrics' => [], 'notes' => [],
            'sections' => [[
                'key' => 'top_products', 'title' => $label, 'basis' => 'Physical handovers', 'row_count' => 2,
                'columns' => [
                    ['key' => 'rank', 'label' => 'Rank', 'format' => 'text', 'weight' => 1],
                    ['key' => 'product', 'label' => 'Product', 'format' => 'text', 'weight' => 2],
                ],
                'rows' => [['rank' => 1, 'product' => '=SUM(1,1)'], ['rank' => 2, 'product' => "Piñata, \"ñ\"\nItem"]],
            ]],
            '_owner' => $this->supervisor->id, '_assigned_store' => $this->store->store_id,
            '_session' => hash('sha256', app('session')->driver()->getId()),
        ];
        Cache::store('array')->put('report:'.$id, $snapshot, now()->addMinutes(20));
        $url = '/api/reports/'.$id;
        $this->getJson($url)->assertOk()->assertJsonPath('report.sections.0.rows.0.product', '=SUM(1,1)')
            ->assertJsonMissingPath('report._session');
        $this->get($url.'/pdf')->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $csv = $this->get($url.'/csv')->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8')->getContent();
        $this->assertStringContainsString("'=SUM(1,1)", $csv);
        $this->assertStringContainsString('Piñata', $csv);
        $this->assertSame($csv, $this->get($url.'/csv')->assertOk()->getContent());
        $this->get($url.'/csv?store_id='.$this->otherStore->store_id)->assertUnprocessable();
        $this->signIn($this->foreign)->getJson($url)->assertForbidden();
        $this->supervisor->staffStoreAssignment()->update(['store_id' => $this->otherStore->store_id]);
        $this->signIn($this->supervisor)->get($url.'/pdf')->assertForbidden();
        $this->travel(21)->minutes();
        $this->getJson($url)->assertGone();
    }

    private function completeOrder(): Order
    {
        $credential = $this->ready();
        $order = Order::findOrFail($this->orderId);
        $this->travelTo($order->pickup_window_start_at->copy()->addMinutes(5));
        $this->cash();
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();

        return $order->fresh();
    }
}
