<?php

namespace Tests\Feature;

use App\Models\{InventoryBatch, Order, StoreInventory, User};
use App\Services\{DefenseDemo, FinancialDashboardSummary, Reports\DailySales, WorkerIncentives};
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\{DB, Http};
use Tests\Support\TransactionTestCase;

class DefenseDemoTest extends TransactionTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['demo.enabled' => true]);
        $this->travelTo(CarbonImmutable::parse('2026-11-28 16:00:00', 'Asia/Manila'));
        $this->store->forceFill(['is_demo' => true])->save();
        Http::preventStrayRequests();
    }

    public function test_preview_is_read_only_and_completed_scenario_uses_all_real_workflows(): void
    {
        $before = ['users' => User::count(), 'orders' => Order::count(), 'receipts' => DB::table('stock_receipts')->count()];
        $untouched = $this->inventory->fresh()->getAttributes();
        $service = app(DefenseDemo::class);
        $preview = $service->run($this->store->store_id, 'practice-2026-11-28', true);
        $this->assertTrue($preview['dry_run']);
        $this->assertSame($before['users'], User::count()); $this->assertSame($before['orders'], Order::count());
        $this->assertSame(0, DB::table('demo_scenarios')->count());
        $result = $service->run($this->store->store_id, 'practice-2026-11-28');
        $this->assertSame(3, $result['worker_summary']['distinct_orders']);
        $this->assertSame(3000, $result['worker_summary']['credit_units']);
        $this->assertSame(600, $result['worker_summary']['unpaid_centavos']);
        $this->assertSame(0, $result['worker_summary']['paid_centavos']);
        $this->assertSame(19400, $result['current_store_budget']['available_centavos']);
        $this->assertSame(600, $result['current_store_budget']['reserved_centavos']);
        $this->assertSame(0, $result['current_store_budget']['disbursed_centavos']);
        $this->assertSame(80000, $result['receipt_unallocated_centavos']);
        $this->assertSame([200, 400, 600], array_column($result['milestones'], 'earned_centavos'));
        $this->assertSame($before['users'] + 4, User::count());
        $this->assertSame($before['orders'] + 3, Order::count());
        $this->assertSame($before['receipts'] + 4, DB::table('stock_receipts')->count());
        $this->assertSame($untouched, $this->inventory->fresh()->getAttributes());
        $this->assertSame('waiting', Order::findOrFail($this->orderId)->status);
        $this->assertSame(0, DB::table('payment_checkout_attempts')->whereIn('order_id', $result['order_ids'])->count());
        $this->assertSame(6, DB::table('worker_incentive_earnings')->whereIn('order_id', $result['order_ids'])->count());
        foreach (Order::whereIn('order_id', $result['order_ids'])->get() as $order) {
            $this->assertSame('completed', $order->status); $this->assertSame('fulfilled', $order->reservation_status);
            $this->assertSame('demo', $order->accounting_context);
            $this->assertLessThanOrEqual(now(), $order->updated_at);
        }
        $batches = InventoryBatch::whereIn('store_inventory_id', $result['inventory_ids'])->get();
        $this->assertCount(4, $batches);
        $first = $batches->where('store_inventory_id', $result['inventory_ids'][0]);
        $this->assertSame(2, $first->pluck('expiry_date')->unique()->count());
        $this->assertSame([17, 20], $first->sortBy('expiry_date')->pluck('remaining_quantity')->values()->all());
        foreach ($batches as $batch) {
            if ($batch->expiry_date) {
                $this->assertGreaterThanOrEqual('2026-12-10', $batch->expiry_date->format('Y-m-d'));
                $this->assertLessThanOrEqual('2027-01-31', $batch->expiry_date->format('Y-m-d'));
            }
            $this->assertNotNull($batch->unit_purchase_cost_centavos);
        }
        $this->assertNull($batches->firstWhere('store_inventory_id', $result['inventory_ids'][2])->expiry_date);
        $this->assertNull(StoreInventory::findOrFail($result['inventory_ids'][2])->product->size_unit);
        foreach (StoreInventory::whereIn('store_inventory_id', $result['inventory_ids'])->with('batches')->get() as $inventory) {
            $this->assertSame($inventory->hard_stock_qty, $inventory->batches->sum('remaining_quantity'));
            $this->assertSame(0, $inventory->soft_stock_qty); $this->assertNull($inventory->low_stock_threshold);
        }
        $repeat = $service->run($this->store->store_id, 'practice-2026-11-28');
        $this->assertTrue($repeat['already_exists']); $this->assertSame($result['order_ids'], $repeat['order_ids']);
        $this->assertSame($before['orders'] + 3, Order::count());
        foreach (DB::table('worker_incentive_outbox as e')->join('worker_incentive_commitments as c', 'c.id', '=', 'e.commitment_id')->whereIn('c.order_id', $result['order_ids'])->pluck('e.id') as $event) app(WorkerIncentives::class)->process($event);
        $this->assertSame(6, DB::table('worker_incentive_earnings')->whereIn('order_id', $result['order_ids'])->count());
        $summary = app(FinancialDashboardSummary::class)->read();
        $this->assertSame(100000, $summary['subscription_revenue_centavos']);
        $this->assertSame(80000, $summary['unallocated_subscription_centavos']);
        $sales = app(DailySales::class)->build(['store_id' => $this->store->store_id, 'from' => '2026-11-28', 'until' => '2026-11-28', 'mode' => 'all', 'include_profit' => true]);
        $this->assertSame(30000, $sales['metrics'][1]['value']);
        $this->assertSame(18000, $sales['metrics'][3]['value']);
        $this->signIn($this->admin)->getJson('/api/dashboard/summary')->assertOk()->assertJsonPath('incentive_reserved_centavos', 600)->assertJsonPath('incentive_unpaid_centavos', 600)
            ->assertJsonPath('todays_completed_sales_centavos', 30000)->assertJsonPath('todays_sales_centavos', 30000);
        Http::assertNothingSent();
    }

    private function blocked(callable $action, int $status): void
    {
        try { $action(); $this->fail('An unsafe demo operation was accepted.'); }
        catch (\Symfony\Component\HttpKernel\Exception\HttpExceptionInterface $e) { $this->assertSame($status, $e->getStatusCode()); }
    }

    public function test_non_demo_operation_unmarked_stores_future_dates_and_early_handovers_are_refused(): void
    {
        $service = app(DefenseDemo::class); $id = $this->store->store_id;
        $before = User::count();
        config(['demo.enabled' => false]);
        $this->blocked(fn () => $service->run($id, 'practice-2026-11-28', true), 403);
        config(['demo.enabled' => true]); $this->store->forceFill(['is_demo' => false])->save();
        $this->blocked(fn () => $service->run($id, 'practice-2026-11-28'), 409);
        $this->store->forceFill(['is_demo' => true])->save();
        $this->blocked(fn () => $service->run($id, 'defense-2026-12-07'), 422);
        $this->travelTo(CarbonImmutable::parse('2026-11-28 00:02:00', 'Asia/Manila'));
        $this->blocked(fn () => $service->run($id, 'practice-2026-11-28'), 409);
        $this->assertSame('2026-11-28 00:02', now('Asia/Manila')->format('Y-m-d H:i'));
        $this->assertSame($before, User::count()); $this->assertDatabaseCount('demo_scenarios', 0);
        Http::assertNothingSent();
    }

    public function test_mid_workflow_failure_rolls_back_all_fixture_records_and_restores_the_clock(): void
    {
        $before = User::count(); $inventory = $this->inventory->fresh()->getAttributes();
        $this->partialMock(\App\Services\CheckoutPricing::class, fn ($mock) => $mock->shouldReceive('resolve')->once()->andThrow(\Illuminate\Validation\ValidationException::withMessages(['cart' => 'Isolated late checkout rejection'])));
        try { app(DefenseDemo::class)->run($this->store->store_id, 'practice-2026-11-28'); $this->fail('Expected an isolated rejection.'); }
        catch (\Illuminate\Validation\ValidationException $e) { $this->assertArrayHasKey('cart', $e->errors()); }
        $this->assertSame($before, User::count()); $this->assertDatabaseCount('demo_scenarios', 0);
        $this->assertDatabaseCount('stock_receipts', 0); $this->assertDatabaseCount('subscription_payments', 0);
        $this->assertDatabaseCount('worker_incentive_plans', 0); $this->assertDatabaseCount('orders', 1);
        $this->assertSame($inventory, $this->inventory->fresh()->getAttributes());
        $this->assertSame('2026-11-28 16:00', now('Asia/Manila')->format('Y-m-d H:i'));
        Http::assertNothingSent();
    }

    public function test_defense_day_creation_does_not_replace_an_active_plan_and_previous_practice_stays_historical(): void
    {
        $service = app(DefenseDemo::class); $id = $this->store->store_id;
        $practice = $service->run($id, 'practice-2026-11-28');
        $before = DB::table('incentive_budgets')->where('store_id', $id)->first();
        $this->travelTo(CarbonImmutable::parse('2026-12-07 16:00:00', 'Asia/Manila'));
        $this->blocked(fn () => $service->run($id, 'defense-2026-12-07'), 409);
        $again = $service->run($id, 'practice-2026-11-28');
        $this->assertTrue($again['already_exists']); $this->assertSame('2026-11-28', $again['scenario_date']);
        $this->assertSame((array) $before, (array) DB::table('incentive_budgets')->where('store_id', $id)->first());
        // Explicit Admin action through the existing service, not a seeder overwrite.
        $plan = DB::table('worker_incentive_plans')->find($practice['funding']['plan_id']);
        app(WorkerIncentives::class)->execute($practice['actors']['admin'], $id, 'test', 'rules', (string) \Illuminate\Support\Str::uuid(), [
            'id' => $plan->id, 'expected_version' => (int) $plan->version, 'status' => 'inactive', 'rate' => '2.00', 'effective_on' => '2026-12-07', 'reason' => 'Explicit practice-plan deactivation, preserving unpaid reserves',
        ]);
        $defense = $service->run($id, 'defense-2026-12-07');
        $this->assertSame('2026-12-07', $defense['scenario_date']); $this->assertSame(3, $defense['worker_summary']['distinct_orders']);
        $this->assertNotSame($practice['funding']['plan_id'], $defense['funding']['plan_id']);
        $this->assertSame(1200, $defense['current_store_budget']['reserved_centavos']);
        $this->assertSame(19400, $defense['scenario_delta_at_creation']['available_centavos']);
        $this->assertDatabaseCount('orders', 7); $this->assertDatabaseCount('subscription_payments', 2);
        $this->assertSame('2026-11-28', Order::findOrFail($practice['order_ids'][0])->updated_at->setTimezone('Asia/Manila')->format('Y-m-d'));
        $this->assertSame('2026-12-07', Order::findOrFail($defense['order_ids'][0])->updated_at->setTimezone('Asia/Manila')->format('Y-m-d'));
    }

    public function test_command_requires_explicit_store_and_exposes_a_read_only_preview(): void
    {
        $this->artisan('grocerease:demo', ['--scenario' => 'practice-2026-11-28'])->assertFailed();
        $this->artisan('grocerease:demo', ['--store' => $this->store->store_id, '--scenario' => 'practice-2026-11-28', '--dry-run' => true])->expectsOutputToContain('"dry_run": true')->assertSuccessful();
        $this->assertDatabaseCount('demo_scenarios', 0); $this->assertDatabaseCount('orders', 1);
    }
}
