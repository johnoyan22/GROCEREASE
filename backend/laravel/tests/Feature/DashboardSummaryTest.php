<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Support\TransactionTestCase;

class DashboardSummaryTest extends TransactionTestCase
{
    private string $endpoint = '/api/dashboard/summary';

    public function test_shopper_sees_only_own_active_orders_and_all_unread_notifications(): void
    {
        for ($i = 0; $i < 55; $i++) DB::table('order_notifications')->insert([
            'user_id' => $this->shopper->id, 'order_id' => $this->orderId, 'type' => 'fixture_'.$i,
            'message' => 'Real update', 'read_at' => $i === 0 ? now() : null, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->signIn($this->shopper)->getJson($this->endpoint)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('active_orders', 1)->assertJsonPath('unread_notifications', 54)
            ->assertJsonPath('recent_active_orders.0.order_id', $this->orderId)->assertJsonPath('recent_active_orders.0.item_quantity', 2);
        $this->signIn($this->other)->getJson($this->endpoint)->assertOk()->assertJsonPath('active_orders', 0)
            ->assertJsonPath('unread_notifications', 0)->assertJsonCount(0, 'recent_active_orders');
        $this->getJson($this->endpoint.'?shopper_user_id='.$this->shopper->id)->assertUnprocessable();
    }

    public function test_pending_receipts_and_corrections_are_counted_once_and_receipts_do_not_become_correction_updates(): void
    {
        $this->withHeader('Origin', 'http://localhost:5173');
        $receipt = $this->signIn($this->inventoryWorker)->postJson('/api/inventory/items/'.$this->inventory->store_inventory_id.'/stock-receipts', [
            'operation_id' => (string) \Illuminate\Support\Str::uuid(), 'quantity' => 5, 'received_date' => now('Asia/Manila')->format('Y-m-d'), 'expiry_date' => null, 'description' => 'New delivery pending approval',
        ])->assertCreated()->json('receipt.id');
        $correction = $this->postJson('/api/inventory/items/'.$this->inventory->store_inventory_id.'/stock-adjustments', [
            'inventory_batch_id' => $this->inventory->batches()->value('id'), 'operation_id' => (string) \Illuminate\Support\Str::uuid(),
            'requested_remaining_quantity' => 105, 'expected_stock_version' => $this->inventory->fresh()->stock_version, 'reason' => 'Recount pending approval',
        ])->assertCreated()->json('adjustment.id');
        foreach ([$this->supervisor, $this->inventoryWorker] as $user) {
            $this->signIn($user)->getJson($this->endpoint)->assertOk()->assertJsonPath('pending_stock_approvals', 2)->assertJsonPath('pending_stock_additions', 1)->assertJsonPath('pending_stock_corrections', 1)->assertJsonPath('stock_updates_today', 0);
        }
        $this->signIn($this->foreign)->getJson($this->endpoint)->assertOk()->assertJsonPath('pending_stock_approvals', 0);
        $this->signIn($this->supervisor)->putJson('/api/supervisor/stock-receipts/'.$receipt.'/decision', ['decision' => 'approved'])->assertOk();
        $this->getJson($this->endpoint)->assertOk()->assertJsonPath('pending_stock_approvals', 1)->assertJsonPath('stock_updates_today', 0);
        $this->putJson('/api/supervisor/stock-adjustments/'.$correction.'/decision', ['decision' => 'rejected', 'decision_note' => 'Fresh count needed after delivery'])->assertOk();
        $this->getJson($this->endpoint)->assertOk()->assertJsonPath('pending_stock_approvals', 0)->assertJsonPath('stock_updates_today', 0);
    }

    public function test_cancellation_and_physical_completion_refresh_active_counts_and_verified_sales(): void
    {
        $second = $this->placeOrder();
        $this->signIn($this->shopper)->putJson('/api/shopper/orders/'.$second.'/cancellation', ['reason' => 'Changed plan'])->assertOk();
        $this->getJson($this->endpoint)->assertOk()->assertJsonPath('active_orders', 1);
        $credential = $this->ready();
        $this->travelTo(Order::findOrFail($this->orderId)->pickup_window_start_at->copy()->addMinutes(5));
        $this->cash();
        $this->signIn($this->admin)->getJson($this->endpoint)->assertOk()->assertJsonPath('todays_sales_centavos', 13400);
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
        $this->signIn($this->shopper)->getJson($this->endpoint)->assertOk()->assertJsonPath('active_orders', 0);
        $this->signIn($this->admin)->getJson($this->endpoint)->assertOk()->assertJsonPath('active_orders', 0)->assertJsonPath('todays_sales_centavos', 13400);
    }

    public function test_staff_summary_is_own_store_and_counts_physical_reserved_and_available_separately(): void
    {
        $this->inventory->forceFill(['low_stock_threshold' => 100])->save();
        $this->assignWorker();
        $this->signIn($this->inventoryWorker)->postJson('/api/inventory/items/'.$this->inventory->store_inventory_id.'/stock-adjustments', [
            'inventory_batch_id' => $this->inventory->batches()->value('id'), 'operation_id' => (string) \Illuminate\Support\Str::uuid(), 'requested_remaining_quantity' => 105, 'expected_stock_version' => $this->inventory->fresh()->stock_version, 'reason' => 'Count',
        ])->assertCreated();
        foreach ([$this->inventoryWorker, $this->supervisor] as $user) {
            $this->signIn($user)->getJson($this->endpoint)->assertOk()->assertJsonPath('store.store_id', $this->store->store_id)
                ->assertJsonPath('physical_units', 100)->assertJsonPath('reserved_units', 2)->assertJsonPath('available_units', 98)
                ->assertJsonPath('products_managed', 1)->assertJsonPath('low_stock_products', 1)
                ->assertJsonPath('pending_stock_approvals', 1)->assertJsonPath('busy_workers', 1)->assertJsonPath('available_workers', 0);
            $this->getJson($this->endpoint.'?store_id='.$this->otherStore->store_id)->assertUnprocessable();
        }
        $this->signIn($this->foreign)->getJson($this->endpoint)->assertOk()->assertJsonPath('active_orders', 0)
            ->assertJsonPath('physical_units', 0)->assertJsonPath('busy_workers', 0)->assertJsonPath('pending_stock_approvals', 0)
            ->assertJsonCount(0, 'recent_adjustments');
    }

    public function test_staff_reads_recheck_approval_assignment_and_store_status(): void
    {
        $this->supervisor->forceFill(['staff_approved_at' => null])->save();
        $this->signIn($this->supervisor)->getJson($this->endpoint)->assertForbidden();
        $this->store->update(['status' => 'inactive']);
        $this->signIn($this->inventoryWorker)->getJson($this->endpoint)->assertForbidden();
    }

    public function test_admin_counts_registered_accounts_thresholds_current_restrictions_and_no_fake_fees(): void
    {
        $this->inventory->forceFill(['low_stock_threshold' => 100])->save();
        $ids = [$this->orderId, $this->placeOrder(), $this->placeOrder()];
        foreach ($ids as $index => $id) DB::table('cop_strikes')->insert([
            'order_id' => $id, 'shopper_user_id' => $this->shopper->id, 'store_id' => $this->store->store_id,
            'strike_number_at_issue' => $index + 1, 'issued_at' => now()->subDays(40), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->signIn($this->admin)->getJson($this->endpoint)->assertOk()->assertJsonPath('total_users', User::count())
            ->assertJsonPath('registered_stores', 2)->assertJsonPath('active_stores', 2)
            ->assertJsonPath('paid_subscriptions', 0)->assertJsonPath('pending_subscriptions', 0)->assertJsonPath('overdue_subscriptions', 0)
            ->assertJsonPath('incentive_total_funding_centavos', 0)
            ->assertJsonPath('active_orders', 3)->assertJsonPath('low_stock_products', 1)->assertJsonPath('cop_restricted_accounts', 1)
            ->assertJsonPath('todays_sales_centavos', 0)->assertJsonPath('service_charge_pool_centavos', 0)
            ->assertJsonPath('subscription_revenue_centavos', 0);
        DB::table('cop_strikes')->where('order_id', $ids[2])->update(['voided_at' => now()]);
        $this->getJson($this->endpoint)->assertOk()->assertJsonPath('cop_restricted_accounts', 0);
        DB::table('cop_strikes')->where('order_id', $ids[1])->update(['issued_at' => now()]);
        $this->getJson($this->endpoint)->assertOk()->assertJsonPath('cop_restricted_accounts', 1);
    }

    public function test_admin_dashboard_summarizes_stores_subscription_statuses_and_current_incentive_funding(): void
    {
        $mode = app(\App\Services\AccountingContext::class)->mode();
        $otherMode = $mode === 'actual' ? 'test' : 'actual';
        $today = now('Asia/Manila')->format('Y-m-d');
        $this->otherStore->update(['status' => 'inactive']);
        DB::table('subscription_agreements')->insert([
            'store_id' => $this->store->store_id, 'mode' => $mode, 'amount_centavos' => 10000,
            'period' => 'monthly', 'starts_on' => $today, 'status' => 'active', 'version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $agreementId = DB::table('subscription_agreements')->where(['store_id' => $this->store->store_id, 'mode' => $mode])->value('id');
        $makeBill = function (string $dueOn, bool $active = true) use ($agreementId, $mode, $today): int {
            return DB::table('subscription_bills')->insertGetId([
                'agreement_id' => $agreementId, 'store_id' => $this->store->store_id, 'mode' => $mode,
                'amount_centavos' => 10000, 'period' => 'monthly', 'agreement_version' => 1,
                'coverage_from' => $today, 'coverage_until' => $today, 'due_on' => $dueOn,
                'active_period_key' => $active ? hash('sha256', (string) \Illuminate\Support\Str::uuid()) : null,
                'actor_id' => $this->admin->id, 'created_at' => now(),
            ]);
        };
        $paidBill = $makeBill($today);
        $makeBill($today);
        $makeBill(now('Asia/Manila')->subDay()->format('Y-m-d'));
        $makeBill(now('Asia/Manila')->subDay()->format('Y-m-d'), false);
        DB::table('subscription_payments')->insert([
            'bill_id' => $paidBill, 'store_id' => $this->store->store_id, 'mode' => $mode,
            'amount_centavos' => 10000, 'paid_on' => $today, 'method' => 'cash', 'evidence' => 'Fixture receipt',
            'evidence_hash' => hash('sha256', 'Fixture receipt'), 'active_bill_key' => $paidBill,
            'actor_id' => $this->admin->id, 'created_at' => now(),
        ]);
        $paymentId = DB::table('subscription_payments')->where('active_bill_key', $paidBill)->value('id');
        DB::table('subscription_payment_verifications')->insert([
            'payment_id' => $paymentId, 'actor_id' => $this->admin->id,
            'reason' => 'Verified test receipt', 'created_at' => now(),
        ]);
        DB::table('subscription_agreements')->insert([
            'store_id' => $this->otherStore->store_id, 'mode' => $otherMode, 'amount_centavos' => 10000,
            'period' => 'monthly', 'starts_on' => $today, 'status' => 'active', 'version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $otherAgreementId = DB::table('subscription_agreements')->where(['store_id' => $this->otherStore->store_id, 'mode' => $otherMode])->value('id');
        DB::table('subscription_bills')->insert([
            'agreement_id' => $otherAgreementId, 'store_id' => $this->otherStore->store_id, 'mode' => $otherMode,
            'amount_centavos' => 10000, 'period' => 'monthly', 'agreement_version' => 1,
            'coverage_from' => $today, 'coverage_until' => $today, 'due_on' => now('Asia/Manila')->subDay()->format('Y-m-d'),
            'active_period_key' => hash('sha256', (string) \Illuminate\Support\Str::uuid()),
            'actor_id' => $this->admin->id, 'created_at' => now(),
        ]);
        DB::table('incentive_budgets')->insert([
            'store_id' => $this->store->store_id, 'mode' => $mode, 'available_centavos' => 12000,
            'reserved_centavos' => 3400, 'disbursed_centavos' => 600, 'version' => 1,
        ]);

        $this->signIn($this->admin)->getJson($this->endpoint)->assertOk()
            ->assertJsonPath('registered_stores', 2)->assertJsonPath('active_stores', 1)
            ->assertJsonPath('paid_subscriptions', 1)->assertJsonPath('pending_subscriptions', 1)
            ->assertJsonPath('overdue_subscriptions', 1)->assertJsonPath('incentive_available_centavos', 12000)
            ->assertJsonPath('incentive_reserved_centavos', 3400)->assertJsonPath('incentive_disbursed_centavos', 600)
            ->assertJsonPath('incentive_total_funding_centavos', 16000);
    }

    public function test_sales_use_manila_payment_confirmation_day_and_require_exact_evidence(): void
    {
        $this->travelTo(now()->setDate(2026, 10, 20)->setTime(16, 30)); // Oct 21, 00:30 Manila.
        $this->recordProviderPayment();
        $this->signIn($this->admin)->getJson($this->endpoint)->assertOk()->assertJsonPath('todays_sales_centavos', 13400)
            ->assertJsonPath('reporting_period.start', '2026-10-20T16:00:00+00:00');
        DB::table('order_payments')->where('order_id', $this->orderId)->update(['amount_centavos' => 1]);
        $this->getJson($this->endpoint)->assertOk()->assertJsonPath('todays_sales_centavos', 0);
        DB::table('order_payments')->where('order_id', $this->orderId)->update(['amount_centavos' => 13400, 'confirmed_at' => now()->subHour()]);
        $this->getJson($this->endpoint)->assertOk()->assertJsonPath('todays_sales_centavos', 0);
    }

    public function test_no_show_and_released_orders_are_excluded_from_active_counts(): void
    {
        Order::findOrFail($this->orderId)->forceFill(['claim_status' => 'no_show'])->save();
        $this->signIn($this->shopper)->getJson($this->endpoint)->assertOk()->assertJsonPath('active_orders', 0);
        Order::findOrFail($this->orderId)->forceFill(['claim_status' => 'awaiting_preparation', 'reservation_status' => 'released'])->save();
        $this->getJson($this->endpoint)->assertOk()->assertJsonPath('active_orders', 0);
    }

    public function test_unverified_and_unauthenticated_access_is_denied(): void
    {
        $this->app['auth']->forgetGuards();
        auth('web')->logout();
        $this->getJson($this->endpoint)->assertUnauthorized();
        $this->shopper->forceFill(['email_verified_at' => null])->save();
        $this->signIn($this->shopper)->getJson($this->endpoint)->assertForbidden();
    }

    public function test_supervisor_empty_sales_are_zero_and_all_seven_manila_dates_are_present(): void
    {
        $response = $this->signIn($this->supervisor)->getJson($this->endpoint)->assertOk()
            ->assertJsonPath('sales.available', true)->assertJsonPath('sales.completed_today', 0)
            ->assertJsonPath('sales.sales_today_centavos', 0)->assertJsonCount(7, 'sales.days');
        $this->assertSame(['2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18', '2026-10-19'], array_column($response->json('sales.days'), 'date'));
        $this->assertSame(array_fill(0, 7, 0), array_column($response->json('sales.days'), 'sales_centavos'));
    }

    public function test_supervisor_prepaid_pickup_counts_only_on_qualifying_handover_and_matches_daily_sales(): void
    {
        config(['reports.cache_store' => 'array']);
        $this->store->forceFill(['paid_order_holding_hours' => 48])->save();
        $this->recordProviderPayment();
        $credential = $this->ready();
        $this->travelTo(Order::findOrFail($this->orderId)->pickup_window_start_at->copy()->addMinutes(5));
        $this->signIn($this->supervisor)->getJson($this->endpoint)->assertOk()
            ->assertJsonPath('active_orders', 1)->assertJsonPath('ready_orders', 1)
            ->assertJsonPath('sales.completed_today', 0)->assertJsonPath('sales.sales_today_centavos', 0)
            ->assertJsonPath('top_products.available', true)->assertJsonCount(0, 'top_products.rows');
        $this->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
        $response = $this->getJson($this->endpoint)->assertOk()->assertJsonPath('active_orders', 0)
            ->assertJsonPath('sales.completed_today', 1)->assertJsonPath('sales.sales_today_centavos', 13400)
            ->assertJsonPath('sales.days.6.sales_centavos', 13400)->assertJsonPath('sales.days.6.completed_orders', 1)
            ->assertJsonPath('top_products.rows.0.product', 'Rice')->assertJsonPath('top_products.rows.0.quantity', 2);
        $this->assertSupervisorChartMatchesReport($response->json('sales'));
        $this->signIn($this->foreign)->getJson($this->endpoint)->assertOk()
            ->assertJsonPath('sales.completed_today', 0)->assertJsonPath('sales.sales_today_centavos', 0)
            ->assertJsonCount(0, 'top_products.rows');
        $this->getJson($this->endpoint.'?store_id='.$this->store->store_id)->assertUnprocessable();
    }

    public function test_supervisor_sales_use_manila_handover_boundaries_exclude_fees_and_remain_before_refunds(): void
    {
        config(['reports.cache_store' => 'array']);
        $credential = $this->ready();
        $this->travelTo(Order::findOrFail($this->orderId)->pickup_window_start_at->copy()->addMinutes(5));
        $this->cash();
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
        // Isolated report-source fixture: collections/completed_at are deliberately on a different date.
        Order::findOrFail($this->orderId)->forceFill(['service_fee_centavos' => 600, 'total_centavos' => 14000, 'refund_status' => 'completed'])->save();
        DB::table('order_payments')->where('order_id', $this->orderId)->update(['amount_centavos' => 14000]);
        DB::table('order_handovers')->where('order_id', $this->orderId)->update(['handed_over_at' => '2026-10-20 16:00:00']);
        $this->travelTo(\Carbon\CarbonImmutable::parse('2026-10-20T16:30:00Z'));
        $sales = $this->getJson($this->endpoint)->assertOk()->assertJsonPath('sales.completed_today', 1)
            ->assertJsonPath('sales.sales_today_centavos', 13400)->assertJsonPath('sales.days.6.date', '2026-10-21')->json('sales');
        $this->assertSupervisorChartMatchesReport($sales);
        DB::table('order_handovers')->where('order_id', $this->orderId)->update(['handed_over_at' => '2026-10-20 15:59:59']);
        $sales = $this->getJson($this->endpoint)->assertOk()->assertJsonPath('sales.completed_today', 0)
            ->assertJsonPath('sales.sales_today_centavos', 0)->assertJsonPath('sales.days.5.sales_centavos', 13400)->json('sales');
        $this->assertSupervisorChartMatchesReport($sales);
        DB::table('order_handovers')->where('order_id', $this->orderId)->update(['handed_over_at' => '2026-10-14 15:59:59']);
        $sales = $this->getJson($this->endpoint)->assertOk()->assertJsonCount(0, 'top_products.rows')->json('sales');
        $this->assertSame(0, array_sum(array_column($sales['days'], 'sales_centavos')));
        DB::table('order_handovers')->where('order_id', $this->orderId)->update(['handed_over_at' => '2026-10-14 16:00:00']);
        $this->getJson($this->endpoint)->assertOk()->assertJsonPath('sales.days.0.sales_centavos', 13400)
            ->assertJsonPath('top_products.rows.0.quantity', 2);
    }

    private function assertSupervisorChartMatchesReport(array $sales): void
    {
        $report = $this->postJson('/api/reports', ['type' => 'daily_sales',
            'from' => $sales['days'][0]['date'], 'until' => $sales['days'][6]['date'], 'include_profit' => false,
        ])->assertCreated()->json('report');
        $this->assertSame($this->store->store_id, $report['filters']['store_id']);
        $rows = collect($report['sections'][0]['rows'])->keyBy('date');
        foreach ($sales['days'] as $day) {
            $row = $rows->get($day['date']);
            $this->assertSame($day['sales_centavos'], (int) ($row['merchandise'] ?? 0));
            $this->assertSame($day['completed_orders'], (int) ($row['orders'] ?? 0));
        }
        $this->assertSame(array_sum(array_column($sales['days'], 'sales_centavos')), $report['metrics'][1]['value']);
    }

    public function test_supervisor_low_stock_preview_is_physical_store_scoped_bounded_and_zero_first(): void
    {
        $this->inventory->forceFill(['hard_stock_qty' => 10, 'soft_stock_qty' => 9, 'low_stock_threshold' => 10])->save();
        $make = function ($store, string $name, int $physical, ?int $level, string $status = 'active') {
            $product = \Tests\Support\CategoryFixture::product(['store_id' => $store->store_id, 'product_name' => $name,
                'sku' => \Illuminate\Support\Str::uuid(), 'category' => 'Staples', 'selling_unit' => 'bag']);
            return \App\Models\StoreInventory::create(['store_id' => $store->store_id, 'product_id' => $product->product_id,
                'selling_price' => '10.00', 'hard_stock_qty' => $physical, 'status' => $status])
                ->forceFill(['low_stock_threshold' => $level])->save();
        };
        $make($this->store, 'Out of stock', 0, 0);
        $make($this->store, 'Below reorder', 11, 12);
        $make($this->store, 'Fourth low product', 15, 20);
        $make($this->store, 'Inactive product', 0, 10, 'inactive');
        $make($this->store, 'Unconfigured product', 0, null);
        $make($this->store, 'Above reorder', 11, 10);
        $make($this->otherStore, 'Foreign product', 0, 10);
        $response = $this->signIn($this->supervisor)->getJson($this->endpoint)->assertOk()->assertJsonCount(3, 'low_stock_preview')
            ->assertJsonPath('low_stock_preview.0.product_name', 'Out of stock')->assertJsonPath('low_stock_preview.0.physical_quantity', 0)
            ->assertJsonPath('low_stock_preview.1.product_name', 'Rice')->assertJsonPath('low_stock_preview.1.physical_quantity', 10)
            ->assertJsonPath('low_stock_preview.1.reorder_level', 10)->assertJsonPath('low_stock_preview.2.product_name', 'Below reorder');
        foreach (['Foreign product', 'Inactive product', 'Unconfigured product', 'Above reorder', 'Fourth low product'] as $excluded) {
            $this->assertNotContains($excluded, array_column($response->json('low_stock_preview'), 'product_name'));
        }
        $this->signIn($this->foreign)->getJson($this->endpoint)->assertOk()->assertJsonCount(1, 'low_stock_preview')
            ->assertJsonPath('low_stock_preview.0.product_name', 'Foreign product');
    }

    public function test_supervisor_sales_failure_is_unavailable_without_breaking_order_queues(): void
    {
        $this->mock(\App\Services\Reports\DailySales::class, function ($mock) {
            $mock->shouldReceive('fromPurchases')->once()
                ->andThrow(new \RuntimeException('Isolated sales failure'));
        });
        $this->signIn($this->supervisor)->getJson($this->endpoint)->assertOk()->assertJsonPath('active_orders', 1)
            ->assertJsonPath('waiting_orders', 1)->assertJsonPath('sales.available', false)
            ->assertJsonPath('sales.completed_today', null)->assertJsonPath('sales.sales_today_centavos', null)->assertJsonPath('sales.days', null)
            ->assertJsonPath('top_products.available', true);
        $this->getJson('/api/supervisor/order-queue?queue=active')->assertOk()->assertJsonPath('pagination.total', 1);
    }

    public function test_supervisor_ranking_failure_keeps_the_sales_and_order_cards_available(): void
    {
        $this->mock(\App\Services\Reports\TopProducts::class, function ($mock) {
            $mock->shouldReceive('rank')->once()->andThrow(new \RuntimeException('Isolated ranking failure'));
        });
        $this->signIn($this->supervisor)->getJson($this->endpoint)->assertOk()->assertJsonPath('active_orders', 1)
            ->assertJsonPath('sales.available', true)->assertJsonPath('sales.sales_today_centavos', 0)
            ->assertJsonPath('top_products.available', false)->assertJsonPath('top_products.rows', null);
    }

    public function test_dashboard_notification_source_is_personal_store_scoped_newest_first_and_does_not_mark_read(): void
    {
        $this->inventory->forceFill(['low_stock_threshold' => 100])->save();
        $this->artisan('inventory:reconcile-low-stock')->assertExitCode(0);
        $this->signIn($this->supervisor)->getJson($this->endpoint)->assertOk();
        $notice = $this->getJson('/api/staff/low-stock-notifications?page=1')->assertOk()
            ->assertJsonPath('unread_count', 1)->assertJsonPath('notifications.0.read_at', null)->json('notifications.0');
        for ($i = 1; $i <= 3; $i++) {
            $episode = (array) DB::table('low_stock_episodes')->where('id', $notice['episode']['id'])->first();
            unset($episode['id']);
            $episode['active_inventory_id'] = null;
            $episodeId = DB::table('low_stock_episodes')->insertGetId($episode);
            DB::table('staff_low_stock_notifications')->insert(['episode_id' => $episodeId, 'store_id' => $this->store->store_id,
                'user_id' => $this->supervisor->id, 'delivered_at' => now()->addMinutes($i)]);
        }
        $response = $this->getJson('/api/staff/low-stock-notifications?page=1')->assertOk()->assertJsonPath('unread_count', 4);
        $ids = array_column($response->json('notifications'), 'id');
        $sorted = $ids; rsort($sorted); $this->assertSame($sorted, $ids);
        $this->assertSame(4, DB::table('staff_low_stock_notifications')->where('user_id', $this->supervisor->id)->whereNull('read_at')->count());
        $this->signIn($this->foreign)->getJson('/api/staff/low-stock-notifications?page=1')->assertOk()->assertJsonCount(0, 'notifications');
        $this->supervisor->staffStoreAssignment()->update(['store_id' => $this->otherStore->store_id]);
        $this->signIn($this->supervisor)->getJson('/api/staff/low-stock-notifications?page=1')->assertOk()->assertJsonCount(0, 'notifications');
    }
}
