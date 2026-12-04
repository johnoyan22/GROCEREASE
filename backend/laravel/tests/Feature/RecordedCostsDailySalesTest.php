<?php

namespace Tests\Feature;

use App\Models\{InventoryBatch, Order, StoreInventory, StockReceipt};
use App\Services\{FinancialLedger, PickupClaim, StockCost};
use Illuminate\Support\Facades\{DB, Http};
use Illuminate\Support\Str;
use Tests\Support\TransactionTestCase;

class RecordedCostsDailySalesTest extends TransactionTestCase
{
    private function product(string $price = '30.00', string $unit = 'bottle', string $name = 'Costed bottle'): int
    {
        $p = \Tests\Support\CategoryFixture::product(['store_id' => $this->store->store_id, 'product_name' => $name, 'sku' => 'COST-'.Str::random(8), 'category' => 'Drinks', 'selling_unit' => $unit]);
        return StoreInventory::create(['store_id' => $this->store->store_id, 'product_id' => $p->product_id, 'selling_price' => $price, 'hard_stock_qty' => 0, 'soft_stock_qty' => 0, 'status' => 'active', 'batches_initialized' => true])->store_inventory_id;
    }
    private function receipt(int $item, int $quantity, ?string $cost, string $expiry = '2027-01-01'): array
    {
        return $this->signIn($this->inventoryWorker)->postJson('/api/inventory/items/'.$item.'/stock-receipts', ['operation_id' => (string) Str::uuid(), 'quantity' => $quantity,
            'received_date' => now('Asia/Manila')->format('Y-m-d'), 'expiry_date' => $expiry, 'description' => 'Isolated delivery cost', 'unit_purchase_cost' => $cost])->assertCreated()->json('receipt');
    }
    private function receive(int $item, int $quantity, ?string $cost, string $expiry = '2027-01-01'): InventoryBatch
    {
        $r = $this->receipt($item, $quantity, $cost, $expiry);
        $this->signIn($this->supervisor)->putJson('/api/supervisor/stock-receipts/'.$r['id'].'/decision', ['decision' => 'approved'])->assertOk();
        return InventoryBatch::where('stock_receipt_id', $r['id'])->firstOrFail();
    }
    private function place(int $item, int $quantity = 1): int
    {
        $cart = ['store_id' => $this->store->store_id, 'items' => [['store_inventory_id' => $item, 'quantity' => $quantity]],
            'pickup_date' => now('Asia/Manila')->addDay()->format('Y-m-d'), 'pickup_start' => '10:00', 'pickup_end' => '11:00'];
        $token = $this->signIn($this->shopper)->postJson('/api/shopper/checkout/quote', $cart)->assertOk()->json('quote_token');
        return $this->postJson('/api/shopper/orders', $cart + ['quote_token' => $token, 'idempotency_key' => (string) Str::uuid()])->assertCreated()->json('order.order_id');
    }
    private function readyPaid(int $order): array
    {
        $this->orderId = $order; $credential = $this->ready($order); $this->cash();
        $this->assertSame(0, DB::table('order_batch_allocations')->whereIn('order_item_id', Order::findOrFail($order)->items->pluck('order_item_id'))->whereNotNull('cost_captured_at')->count());
        return $credential;
    }
    private function handover(int $order, array $credential): void
    {
        $this->orderId = $order;
        $this->travelTo(Order::findOrFail($order)->pickup_window_start_at->copy()->addMinute());
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
    }
    private function report(string $from, ?string $until = null, array $extra = [])
    {
        return $this->postJson('/api/reports', $extra + ['type' => 'daily_sales', 'mode' => 'actual', 'include_profit' => true, 'from' => $from, 'until' => $until ?? $from]);
    }
    private function metric(array $report, string $label): mixed { return collect($report['metrics'])->firstWhere('label', $label)['value']; }
    private function correction(InventoryBatch $batch, ?string $cost, array $extra = []): array
    {
        return $extra + ['unit_purchase_cost' => $cost, 'expected_cost_version' => $batch->fresh()->cost_version, 'reason' => 'Supervisor reviewed supplier cost', 'operation_id' => (string) Str::uuid()];
    }

    public function test_receipt_cost_is_exact_normalized_idempotent_reviewed_and_rejected_stock_has_no_posting(): void
    {
        $item = $this->product(); $r = $this->receipt($item, 2, '20');
        $payload = ['operation_id' => $r['operation_id'], 'quantity' => 2, 'received_date' => $r['received_date'], 'expiry_date' => $r['expiry_date'], 'description' => $r['description'], 'unit_purchase_cost' => '20.00'];
        $this->postJson('/api/inventory/items/'.$item.'/stock-receipts', $payload)->assertOk()->assertJsonPath('receipt.unit_purchase_cost_centavos', 2000);
        $this->postJson('/api/inventory/items/'.$item.'/stock-receipts', [...$payload, 'unit_purchase_cost' => '20.01'])->assertConflict();
        $this->assertSame(0, StoreInventory::findOrFail($item)->hard_stock_qty);
        $this->signIn($this->supervisor)->getJson('/api/inventory/stock-receipts')->assertOk()->assertJsonPath('receipts.0.unit_purchase_cost_centavos', 2000);
        $decision = '/api/supervisor/stock-receipts/'.$r['id'].'/decision';
        $this->putJson($decision, ['decision' => 'approved', 'unit_purchase_cost' => '1.00'])->assertUnprocessable();
        $this->putJson($decision, ['decision' => 'approved'])->assertOk();
        $this->putJson($decision, ['decision' => 'approved'])->assertConflict();
        $this->assertSame(1, InventoryBatch::where('stock_receipt_id', $r['id'])->count());
        $this->assertDatabaseHas('batch_cost_changes', ['version' => 1, 'unit_purchase_cost_centavos' => 2000, 'actor_id' => $this->supervisor->id]);
        $zero = $this->receipt($item, 1, '0.00'); $unknown = $this->receipt($item, 1, null);
        $this->assertSame(0, $zero['unit_purchase_cost_centavos']); $this->assertNull($unknown['unit_purchase_cost_centavos']);
        $this->signIn($this->supervisor)->putJson('/api/supervisor/stock-receipts/'.$zero['id'].'/decision', ['decision' => 'rejected', 'decision_note' => 'Wrong shipment'])->assertOk();
        $this->assertSame(0, InventoryBatch::where('stock_receipt_id', $zero['id'])->count());
        foreach (['-1', '1.001', '1e2', '01.00', ' 1.00', '42949672.96', '100000000', 'no', 3.14] as $invalid) {
            $this->signIn($this->inventoryWorker)->postJson('/api/inventory/items/'.$item.'/stock-receipts', [...$payload, 'operation_id' => (string) Str::uuid(), 'unit_purchase_cost' => $invalid])->assertUnprocessable();
        }
        $this->postJson('/api/inventory/items/'.$item.'/stock-receipts', [...$payload, 'operation_id' => (string) Str::uuid(), 'quantity' => 2147483647, 'unit_purchase_cost' => '42949672.95'])->assertUnprocessable();
    }

    public function test_real_fefo_handover_reconciles_four_unit_example_fees_and_collection_dates_and_snapshot_stays_fixed(): void
    {
        config(['reports.cache_store' => 'array']);
        app(FinancialLedger::class)->execute($this->admin->id, $this->store->store_id, 'actual', 'policy', (string) Str::uuid(),
            ['reason' => 'Approved isolated service fee', 'expected_version' => 0, 'fee_enabled' => true, 'rate_bps' => 300, 'approval_note' => 'Store approved', 'digital_enabled' => false]);
        $item = $this->product(); $a = $this->receive($item, 2, '20.00'); $b = $this->receive($item, 2, '24.00', '2027-02-01');
        $order = $this->place($item, 4); $credential = $this->readyPaid($order);
        $early = $this->report('2026-10-19')->assertCreated()->json('report'); $this->assertSame(0, $this->metric($early, 'Merchandise sales'));
        $collections = $this->postJson('/api/reports', ['type' => 'payments', 'from' => '2026-10-19', 'until' => '2026-10-19', 'mode' => 'actual'])->assertCreated()->json('report');
        $this->assertSame(12360, $this->metric($collections, 'Gross actual payments collected'));
        $this->handover($order, $credential);
        $report = $this->report('2026-10-20')->assertCreated()->json('report');
        foreach (['Completed orders' => 1, 'Merchandise sales' => 12000, 'Recorded COGS (known allocations)' => 8800, 'Estimated gross profit' => 3200, 'Platform service charges (separate)' => 360] as $label => $expected) $this->assertSame($expected, $this->metric($report, $label));
        $this->assertSame('Complete (1/1 completed lines fully costed)', $this->metric($report, 'Cost coverage'));
        $this->assertSame([4000, 4800], DB::table('order_batch_allocations')->whereNotNull('cost_captured_at')->orderBy('id')->pluck('fulfilled_cost_centavos')->map(fn ($v) => (int) $v)->all());
        $before = DB::table('order_batch_allocations')->whereNotNull('cost_captured_at')->get()->toJson();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertConflict();
        $this->putJson('/api/supervisor/batches/'.$a->id.'/cost', $this->correction($a, '99.00'))->assertOk();
        StoreInventory::findOrFail($item)->update(['status' => 'inactive', 'selling_price' => '99.00']);
        $this->assertSame($before, DB::table('order_batch_allocations')->whereNotNull('cost_captured_at')->get()->toJson());
        $fresh = $this->report('2026-10-20')->assertCreated()->json('report'); $this->assertSame(3200, $this->metric($fresh, 'Estimated gross profit'));
        $this->getJson('/api/reports/'.$report['id'])->assertOk()->assertJsonPath('report.metrics.4.value', 3200);
        $pdf = $this->get('/api/reports/'.$report['id'].'/pdf')->assertOk()->assertHeader('Content-Type', 'application/pdf');
        if (getenv('DAILY_SALES_PDF_QA')) {
            $directory = base_path('../../tmp/daily-sales-pdf'); if (!is_dir($directory)) mkdir($directory, 0777, true);
            file_put_contents($directory.'/complete.pdf', $pdf->getContent());
        }
        Http::assertNothingSent();
    }

    public function test_missing_and_legacy_costs_stay_unknown_zero_cost_is_known_and_losses_are_not_clamped(): void
    {
        $item = $this->product(); $unknown = $this->receive($item, 1, null);
        $order = $this->place($item); $this->handover($order, $this->readyPaid($order));
        $report = $this->report('2026-10-20')->assertCreated()->json('report');
        $this->assertNull($this->metric($report, 'Estimated gross profit')); $this->assertSame(0, $this->metric($report, 'Recorded COGS (known allocations)'));
        $this->putJson('/api/supervisor/batches/'.$unknown->id.'/cost', $this->correction($unknown, '10.00'))->assertOk();
        $this->assertNull($this->metric($this->report('2026-10-20')->assertCreated()->json('report'), 'Estimated gross profit'));
        $this->get('/api/reports/'.$report['id'].'/pdf')->assertOk();
        $zeroItem = $this->product(); $this->receive($zeroItem, 1, '0.00'); $id = $this->place($zeroItem); $this->handover($id, $this->readyPaid($id));
        $r = $this->report('2026-10-21')->assertCreated()->json('report'); $this->assertSame(3000, $this->metric($r, 'Estimated gross profit'));
        $loss = $this->product(); $this->receive($loss, 1, '40.00'); $id = $this->place($loss); $this->handover($id, $this->readyPaid($id));
        $r = $this->report('2026-10-22')->assertCreated()->json('report'); $this->assertSame(-1000, $this->metric($r, 'Estimated gross profit'));
        $range = $this->report('2026-10-20', '2026-10-22')->assertCreated()->json('report');
        $this->assertNull($this->metric($range, 'Estimated gross profit')); $this->assertSame(4000, $this->metric($range, 'Recorded COGS (known allocations)'));
        $this->assertStringContainsString('2/3', $this->metric($range, 'Cost coverage'));
    }

    public function test_cost_correction_audit_retry_scope_stale_version_and_receiving_cost_privacy(): void
    {
        $item = $this->product(); $batch = $this->receive($item, 2, '20.00');
        $change = $this->correction($batch, '22.00'); $path = '/api/supervisor/batches/'.$batch->id.'/cost';
        $inventoryBefore = StoreInventory::findOrFail($item)->toJson();
        $this->putJson($path, $change)->assertOk()->assertJsonPath('batch.cost_version', 2);
        $this->putJson($path, $change)->assertOk(); $this->assertSame(2, DB::table('batch_cost_changes')->where('inventory_batch_id', $batch->id)->count());
        $this->putJson($path, [...$change, 'operation_id' => (string) Str::uuid()])->assertConflict();
        $this->putJson($path, [...$change, 'unit_purchase_cost' => '23.00'])->assertConflict();
        $this->putJson($path, [...$change, 'reason' => ''])->assertUnprocessable();
        $this->assertSame($inventoryBefore, StoreInventory::findOrFail($item)->toJson());
        $this->getJson($path)->assertOk()->assertJsonPath('history.total', 2)->assertJsonPath('history.data.0.reason', $change['reason']);
        $this->signIn($this->foreign)->getJson($path)->assertNotFound(); $this->putJson($path, $change)->assertNotFound();
        $this->signIn($this->inventoryWorker)->putJson($path, $change)->assertForbidden();
        $this->getJson('/api/inventory/items/'.$item.'/batches')->assertOk()->assertJsonPath('batches.0.unit_purchase_cost_centavos', 2200)->assertDontSee($change['reason']);
        $this->assertArrayNotHasKey('unit_purchase_cost_centavos', $batch->fresh()->publicData());
        $this->assertArrayNotHasKey('cost_version', $batch->fresh()->publicData());
        $this->signIn($this->shopper)->getJson($path)->assertForbidden();
    }

    public function test_failed_handover_rolls_back_cost_stock_and_completion_then_retry_posts_once(): void
    {
        $item = $this->product(); $batch = $this->receive($item, 2, '20.00'); $id = $this->place($item);
        $credential = $this->readyPaid($id);
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        app()->instance(PickupClaim::class, new class extends PickupClaim {
            public function handover(Order $record, \App\Models\Store $store, int $actorId): void { parent::handover($record, $store, $actorId); throw new \RuntimeException('Isolated rollback after cost capture'); }
        });
        $this->withExceptionHandling()->putJson($this->path('handover'), ['physically_handed_over' => true])->assertStatus(500);
        $this->assertSame('ready_for_pickup', Order::findOrFail($id)->status); $this->assertSame(2, $batch->fresh()->remaining_quantity);
        $this->assertDatabaseCount('order_handovers', 0); $this->assertSame(0, DB::table('order_batch_allocations')->whereNotNull('cost_captured_at')->count());
        app()->forgetInstance(PickupClaim::class);
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
        $this->assertSame(1, DB::table('order_batch_allocations')->whereNotNull('cost_captured_at')->count());
    }

    public function test_report_authorization_modes_bad_sources_empty_and_reassigned_snapshot_exports(): void
    {
        config(['reports.cache_store' => 'array']);
        $this->signIn($this->inventoryWorker); $this->report('2026-10-19')->assertForbidden();
        $this->signIn($this->shopper); $this->report('2026-10-19')->assertForbidden();
        $this->signIn($this->supervisor); $this->report('2026-10-19', extra: ['store_id' => $this->otherStore->store_id])->assertUnprocessable();
        $this->report('2026-10-19', extra: ['mode' => 'invalid'])->assertUnprocessable();
        $this->report('2026-01-01', '2026-10-19')->assertUnprocessable();
        $empty = $this->report('2026-10-19')->assertCreated()->json('report');
        $this->assertSame(0, $this->metric($empty, 'Estimated gross profit')); $this->assertSame('N/A — no completed sales', $this->metric($empty, 'Cost coverage'));
        $this->getJson('/api/reports/stores')->assertForbidden();
        $this->signIn($this->admin)->getJson('/api/reports/stores?page=1')->assertOk()->assertJsonPath('stores.per_page', 15);
        $this->signIn($this->supervisor);
        $item = $this->product(); $this->receive($item, 1, '20.00'); $id = $this->place($item); $this->handover($id, $this->readyPaid($id));
        foreach (['test', 'legacy'] as $mode) $this->assertSame(0, $this->metric($this->report('2026-10-20', extra: ['mode' => $mode])->assertCreated()->json('report'), 'Merchandise sales'));
        $report = $this->report('2026-10-20')->assertCreated()->json('report');
        $this->signIn($this->foreign)->get('/api/reports/'.$report['id'].'/pdf')->assertForbidden();
        $this->signIn($this->supervisor);
        DB::table('staff_store_assignments')->where('user_id', $this->supervisor->id)->update(['store_id' => $this->otherStore->store_id]);
        $this->get('/api/reports/'.$report['id'].'/pdf')->assertForbidden();
        $this->report('2026-10-20')->assertCreated()->assertJsonPath('report.metrics.0.value', 0);
        $this->signIn($this->admin);
        $this->report('2026-10-20')->assertForbidden();
        $this->getJson('/api/reports/'.$report['id'])->assertForbidden();
        DB::table('staff_store_assignments')->where('user_id', $this->supervisor->id)->update(['store_id' => $this->store->store_id]);
        $this->signIn($this->supervisor);
        DB::table('order_items')->where('order_id', $id)->update(['line_total_centavos' => 1]);
        $this->report('2026-10-20')->assertUnprocessable();
    }

    public function test_partial_allocations_legacy_snapshots_and_invalid_evidence_have_explicit_completeness(): void
    {
        $item = $this->product(); $known = $this->receive($item, 1, '20.00'); $this->receive($item, 1, null, '2027-02-01');
        $id = $this->place($item, 2); $this->handover($id, $this->readyPaid($id));
        $r = $this->report('2026-10-20')->assertCreated()->json('report');
        $this->assertSame(6000, $this->metric($r, 'Merchandise sales')); $this->assertSame(2000, $this->metric($r, 'Recorded COGS (known allocations)'));
        $this->assertNull($this->metric($r, 'Estimated gross profit')); $this->assertStringContainsString('0/1', $this->metric($r, 'Cost coverage'));
        $columns = ['fulfilled_quantity', 'fulfilled_unit_cost_centavos', 'fulfilled_cost_centavos', 'fulfilled_cost_version', 'fulfilled_cost_change_id', 'cost_captured_at'];
        DB::table('order_batch_allocations')->where('inventory_batch_id', $known->id)->update(array_fill_keys($columns, null));
        $this->putJson('/api/supervisor/batches/'.$known->id.'/cost', $this->correction($known, '1.00'))->assertOk();
        $legacy = $this->report('2026-10-20')->assertCreated()->json('report');
        $this->assertSame(0, $this->metric($legacy, 'Recorded COGS (known allocations)')); $this->assertNull($this->metric($legacy, 'Estimated gross profit'));
        DB::table('order_payments')->where('order_id', $id)->update(['amount_centavos' => 1]);
        $excluded = $this->report('2026-10-20')->assertCreated()->json('report');
        $this->assertSame(0, $this->metric($excluded, 'Merchandise sales')); $this->assertSame(1, $this->metric($excluded, 'Ineligible handovers excluded (all modes)'));
        config(['reports.max_source_rows' => 1]);
        $this->report('2026-10-20')->assertUnprocessable();
    }

    public function test_manila_midnight_boundaries_and_separate_store_breakdowns(): void
    {
        $item = $this->product(); $this->receive($item, 2, '20.00');
        $id = $this->place($item); $credential = $this->readyPaid($id);
        $this->travelTo(\Carbon\Carbon::parse('2026-10-20 15:58:59', 'UTC'));
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
        $firstStore = $this->store;
        $firstSupervisor = $this->supervisor;
        $this->store = $this->otherStore; $this->supervisor = $this->foreign;
        $this->store->forceFill(['operating_hours' => array_fill(1, 7, ['opens_at' => '00:00', 'closes_at' => '23:59'])])->save();
        $this->inventoryWorker = $this->account('inventory_worker', $this->store, $this->admin);
        $item = $this->product('50.00'); $this->receive($item, 1, '25.00'); $id = $this->place($item); $credential = $this->readyPaid($id);
        $this->travelTo(\Carbon\Carbon::parse('2026-10-20 16:00:00', 'UTC'));
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
        $this->signIn($this->admin);
        $this->report('2026-10-20', '2026-10-21')->assertForbidden();
        $all = app(\App\Services\Reports\DailySales::class)->build(['from' => '2026-10-20', 'until' => '2026-10-21', 'mode' => 'all', 'store_id' => null]);
        $this->assertSame(8000, $this->metric($all, 'Total sales'));
        $rows = $all['sections'][0]['rows'];
        $this->assertSame(['2026-10-20', '2026-10-21'], array_column($rows, 'date'));
        $this->assertSame([$firstStore->store_id, $this->otherStore->store_id], array_column($rows, 'store_id'));
        $this->signIn($firstSupervisor)->report('2026-10-20', '2026-10-21')->assertCreated()
            ->assertJsonPath('report.metrics.1.value', 3000)->assertJsonPath('report.sections.0.rows.0.date', '2026-10-20');
        $this->signIn($this->supervisor)->report('2026-10-20', '2026-10-21')->assertCreated()
            ->assertJsonPath('report.metrics.1.value', 5000)->assertJsonPath('report.sections.0.rows.0.date', '2026-10-21');
        $this->supervisor->forceFill(['account_status' => 'inactive'])->save();
        $this->report('2026-10-20')->assertForbidden();
    }

    public function test_completed_provider_test_sale_is_separated_from_actual_and_no_costs_leak_to_shopper_documents(): void
    {
        $item = $this->product(); $this->receive($item, 2, '20.00'); $id = $this->place($item);
        $this->store->forceFill(['paid_order_holding_hours' => 24])->save();
        $this->orderId = $id; $this->recordProviderPayment();
        $credential = $this->ready($id); $this->handover($id, $credential);
        $this->report('2026-10-20', extra: ['mode' => 'test'])->assertCreated()->assertJsonPath('report.metrics.1.value', 3000)->assertJsonPath('report.metrics.4.value', 1000);
        $this->report('2026-10-20', extra: ['mode' => 'actual'])->assertCreated()->assertJsonPath('report.metrics.1.value', 0);
        $this->signIn($this->shopper)->getJson('/api/shopper/orders/'.$id)->assertOk()->assertDontSee('fulfilled_unit_cost')->assertDontSee('unit_purchase_cost')->assertDontSee('cost_version');
        $this->getJson($this->shopperPath('summary'))->assertOk()->assertDontSee('unit_purchase_cost')->assertDontSee('fulfilled_cost')->assertDontSee('batch_cost_changes');
        $this->getJson($this->shopperPath('receipt'))->assertOk()->assertDontSee('unit_purchase_cost')->assertDontSee('fulfilled_cost');
        $this->getJson('/api/shopper/stores/'.$this->store->store_id.'/products')->assertOk()->assertDontSee('unit_purchase_cost')->assertDontSee('cost_version');
        config(['habel_ai.gemini.key' => null, 'habel_ai.gemini.model' => null]);
        $this->withHeader('Origin', 'http://localhost:5173');
        $this->putJson('/api/shopper/selected-store', ['store_id' => $this->store->store_id])->assertOk();
        $this->getJson('/api/shopper/stores/'.$this->store->store_id.'/ai-recommendations')->assertOk()->assertJsonFragment(['store_inventory_id' => $item])->assertDontSee('unit_purchase_cost')->assertDontSee('fulfilled_cost')->assertDontSee('batch_cost_changes');
    }

    public function test_multiple_items_allocations_and_fee_components_never_multiply_daily_totals(): void
    {
        app(FinancialLedger::class)->execute($this->admin->id, $this->store->store_id, 'actual', 'policy', (string) Str::uuid(),
            ['reason' => 'Approved isolated fee', 'expected_version' => 0, 'fee_enabled' => true, 'rate_bps' => 300, 'approval_note' => 'Store approved', 'digital_enabled' => false]);
        $riceBatch = $this->inventory->batches()->firstOrFail();
        $this->signIn($this->supervisor)->putJson('/api/supervisor/batches/'.$riceBatch->id.'/cost', $this->correction($riceBatch, '30.00'))->assertOk();
        $item = $this->product(); $this->receive($item, 2, '20.00'); $this->receive($item, 2, '24.00', '2027-02-01');
        $cart = $this->cart(); $cart['items'][] = ['store_inventory_id' => $item, 'quantity' => 4];
        $token = $this->signIn($this->shopper)->postJson('/api/shopper/checkout/quote', $cart)->assertOk()->json('quote_token');
        $id = $this->postJson('/api/shopper/orders', $cart + ['quote_token' => $token, 'idempotency_key' => (string) Str::uuid()])->assertCreated()->json('order.order_id');
        $this->handover($id, $this->readyPaid($id));
        $r = $this->report('2026-10-20')->assertCreated()->json('report');
        foreach (['Completed orders' => 1, 'Merchandise sales' => 25400, 'Recorded COGS (known allocations)' => 14800, 'Estimated gross profit' => 10600, 'Platform service charges (separate)' => 762] as $label => $value) $this->assertSame($value, $this->metric($r, $label));
        $this->assertStringContainsString('2/2', $this->metric($r, 'Cost coverage'));
    }

    public function test_thirty_real_completed_days_page_and_export_one_immutable_snapshot_and_expire_safely(): void
    {
        config(['reports.cache_store' => 'array']);
        $item = $this->product(); $batch = $this->receive($item, 30, '20.00');
        for ($day = 0; $day < 30; $day++) {
            $id = $this->place($item); $this->handover($id, $this->readyPaid($id));
        }
        $until = now('Asia/Manila')->format('Y-m-d');
        $r = $this->report('2026-10-20', $until)->assertCreated()->json('report');
        $this->assertSame(90000, $this->metric($r, 'Merchandise sales')); $this->assertSame(30000, $this->metric($r, 'Estimated gross profit'));
        $this->assertSame(30, $r['sections'][0]['row_count']); $this->assertCount(25, $r['sections'][0]['rows']);
        $this->putJson('/api/supervisor/batches/'.$batch->id.'/cost', $this->correction($batch, '50.00'))->assertOk();
        $page = $this->getJson('/api/reports/'.$r['id'].'?pages[daily_sales]=2')->assertOk()->assertJsonPath('report.metrics.4.value', 30000)->assertJsonPath('report.generated_at', $r['generated_at'])->json('report');
        $this->assertCount(5, $page['sections'][0]['rows']); $this->assertSame($until, $page['sections'][0]['rows'][4]['date']);
        $pdf = $this->get('/api/reports/'.$r['id'].'/pdf')->assertOk();
        if (getenv('DAILY_SALES_PDF_QA')) {
            $directory = base_path('../../tmp/daily-sales-pdf'); if (!is_dir($directory)) mkdir($directory, 0777, true);
            file_put_contents($directory.'/multipage.pdf', $pdf->getContent());
            file_put_contents($directory.'/multipage.json', json_encode(['first_page' => $r, 'last_page' => $page], JSON_PRETTY_PRINT));
        }
        $this->travel(16)->minutes();
        $this->get('/api/reports/'.$r['id'].'/pdf')->assertStatus(410);
    }

    public function test_coke_deliveries_replay_sales_at_forty_five_and_optional_profit_without_consuming_older_stock(): void
    {
        config(['reports.cache_store' => 'array']);
        $item = $this->product('45.00', 'can', 'Coke');
        $old = $this->receive($item, 19, null, '2027-11-20');
        $first = $this->receive($item, 2, '20.00', '2026-11-25');
        $second = $this->receive($item, 2, '24.00', '2026-11-26');
        $id = $this->place($item, 4); $credential = $this->readyPaid($id);
        $this->report('2026-10-19', extra: ['include_profit' => false])->assertCreated()->assertJsonPath('report.metrics.1.value', 0);
        $this->handover($id, $credential);
        $this->assertSame(19, $old->fresh()->remaining_quantity); $this->assertSame(0, $first->fresh()->remaining_quantity); $this->assertSame(0, $second->fresh()->remaining_quantity);
        $simple = $this->postJson('/api/reports', ['type' => 'daily_sales', 'mode' => 'actual', 'from' => '2026-10-20', 'until' => '2026-10-20'])->assertCreated()->json('report');
        $this->assertSame('Sales', $simple['title']); $this->assertFalse($simple['filters']['include_profit']);
        $this->assertSame(18000, $this->metric($simple, 'Total sales')); $this->assertCount(4, $simple['sections'][0]['columns']);
        $this->assertArrayNotHasKey('cost', $simple['sections'][0]['rows'][0]); $this->assertArrayNotHasKey('profit', $simple['sections'][0]['rows'][0]);
        $profit = $this->report('2026-10-20')->assertCreated()->json('report');
        $this->assertSame('Sales', $profit['title']);
        $this->assertSame(18000, $this->metric($profit, 'Merchandise sales')); $this->assertSame(8800, $this->metric($profit, 'Recorded COGS (known allocations)')); $this->assertSame(9200, $this->metric($profit, 'Estimated gross profit'));
        $this->get('/api/reports/'.$simple['id'].'/pdf')->assertOk();
        DB::table('order_batch_allocations')->where('inventory_batch_id', $first->id)->update(['fulfilled_cost_centavos' => 1]);
        $this->report('2026-10-20', extra: ['include_profit' => false])->assertCreated()->assertJsonPath('report.metrics.1.value', 18000);
        $this->report('2026-10-20')->assertUnprocessable();
        $this->getJson('/api/reports/'.$profit['id'])->assertOk()->assertJsonPath('report.metrics.4.value', 9200);
        if (getenv('DAILY_SALES_PDF_QA')) {
            $directory = base_path('../../tmp/daily-sales-pdf'); if (!is_dir($directory)) mkdir($directory, 0777, true);
            file_put_contents($directory.'/simple-sales.pdf', $this->get('/api/reports/'.$simple['id'].'/pdf')->getContent());
        }
    }

    public function test_daily_sales_needs_no_purchase_cost_or_cost_snapshot_source(): void
    {
        $item = $this->product('45.00', 'can', 'Coke without a recorded purchase cost');
        $this->receive($item, 4, null); $id = $this->place($item, 4); $this->handover($id, $this->readyPaid($id));
        $this->report('2026-10-20', extra: ['include_profit' => false])->assertCreated()->assertJsonPath('report.metrics.1.value', 18000);
        $this->assertNull($this->metric($this->report('2026-10-20')->assertCreated()->json('report'), 'Estimated gross profit'));
        \Illuminate\Support\Facades\Schema::drop('order_batch_allocations'); // Isolated SQLite only; sales does not need cost tables.
        $this->report('2026-10-20', extra: ['include_profit' => false])->assertCreated()->assertJsonPath('report.metrics.1.value', 18000);
        $this->report('2026-10-20')->assertStatus(503);
        $this->travel(1)->minutes(); // Separate validation checks from the existing five-per-minute generation limit.
        $this->postJson('/api/reports', ['type' => 'payments', 'include_profit' => true])->assertUnprocessable();
        $this->postJson('/api/reports', ['type' => 'daily_sales', 'include_profit' => 'yes'])->assertUnprocessable();
    }

    public function test_sales_defaults_to_completed_cash_and_digital_orders_without_a_mode_control(): void
    {
        $item = $this->product('45.00', 'can', 'Coke');
        $this->receive($item, 2, '20.00');
        $cash = $this->place($item); $this->handover($cash, $this->readyPaid($cash));
        $digital = $this->place($item); $this->orderId = $digital;
        $this->store->forceFill(['paid_order_holding_hours' => 24])->save(); $this->recordProviderPayment();
        $this->handover($digital, $this->ready($digital));
        $report = $this->postJson('/api/reports', ['type' => 'daily_sales', 'from' => '2026-10-20', 'until' => '2026-10-21'])->assertCreated()->json('report');
        $this->assertSame('Sales', $report['title']); $this->assertSame('all', $report['filters']['mode']);
        $this->assertSame(2, $this->metric($report, 'Completed orders')); $this->assertSame(9000, $this->metric($report, 'Total sales'));
        $this->assertCount(2, $report['sections'][0]['rows']);
        foreach ($report['display_notes'] as $note) $this->assertDoesNotMatchRegularExpression('/actual|sandbox|test mode/i', $note);
        $this->get('/api/reports/'.$report['id'].'/pdf')->assertOk()->assertHeader('Content-Disposition', 'attachment; filename="GrocerEase-sales-2026-10-21.pdf"');
        $this->report('2026-10-20', '2026-10-21', ['include_profit' => false, 'mode' => 'actual'])->assertCreated()->assertJsonPath('report.metrics.1.value', 4500);
        $this->report('2026-10-20', '2026-10-21', ['include_profit' => false, 'mode' => 'test'])->assertCreated()->assertJsonPath('report.metrics.1.value', 4500);
    }
}
