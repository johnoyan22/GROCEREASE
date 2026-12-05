<?php

namespace Tests\Feature;

use App\Models\{Order, Worker};
use App\Services\{IncentiveMath, WorkerIncentives};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\TransactionTestCase;

class SinglePreparerEarningsTest extends TransactionTestCase
{
    private function write(string $base, string $action, array $fields, ?string $key = null)
    {
        return $this->signIn($this->admin)->postJson($base.'/'.$action, $fields + [
            'idempotency_key' => $key ?? (string) Str::uuid(), 'reason' => 'Isolated incentive test',
        ]);
    }

    private function handover(int $id, Worker $worker): void
    {
        $this->orderId = $id;
        $this->assignWorker($id, $worker);
        $this->putJson($this->path('status'), ['status' => 'preparing'])->assertOk();
        $items = Order::findOrFail($id)->items->map(fn ($item) => ['order_item_id' => $item->order_item_id, 'prepared_qty' => $item->quantity])->all();
        $items[0]['substitution_note'] = 'Checked with shopper and retained the ordered product.';
        $checklist = '/api/staff/orders/'.$id.'/preparation';
        $this->signIn($this->inventoryWorker)->putJson($checklist, ['items' => $items])->assertOk();
        $this->putJson($checklist, ['items' => $items])->assertOk();
        $this->assertSame(1, DB::table('order_preparation_logs')->where('order_item_id', $items[0]['order_item_id'])->whereNotNull('substitution_note')->count());
        $this->signIn($this->supervisor)->putJson($this->path('preparation-completion'), ['role' => 'preparation', 'packing_confirmed' => true])->assertOk();
        $this->putJson($this->path('status'), ['status' => 'ready_for_pickup'])->assertOk();
        $credential = $this->signIn($this->shopper)->getJson('/api/shopper/orders/'.$id.'/pickup')->assertOk()->json('credential');
        $this->travelTo(Order::findOrFail($id)->pickup_window_start_at->copy()->addMinutes(5));
        $this->cash();
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertConflict();
    }

    public function test_three_unfunded_credits_settlement_and_future_assignment_rules(): void
    {
        config(['demo.enabled' => true]);
        $store = $this->store->store_id;
        $admin = '/api/admin/worker-incentives/stores/'.$store;
        $finance = '/api/admin/financial/'.$store;
        $supervisor = '/api/supervisor/worker-incentives';
        $worker = Worker::create(['store_id' => $store, 'full_name' => 'Fixture Picker/Packer', 'work_type' => 'picker_packer', 'created_by_user_id' => $this->supervisor->id]);
        $rule = $this->write($admin, 'configure', ['rate' => '1.50', 'credits' => 3, 'effective_on' => '2026-10-19',
            'expected_plan_id' => null, 'expected_version' => 0])->assertOk()->json('result');
        $orders = [$this->placeOrder(), $this->placeOrder(), $this->placeOrder()];
        $this->signIn($this->supervisor)->putJson($this->path('worker', $orders[0]), ['worker_id' => $worker->worker_id, 'task_type' => 'picking'])->assertUnprocessable();
        foreach ($orders as $id) $this->handover($id, $worker);
        $this->assertDatabaseCount('worker_incentive_allocations', 0);
        app(WorkerIncentives::class)->reconcile();
        foreach (DB::table('worker_incentive_outbox')->pluck('id') as $event) app(WorkerIncentives::class)->process($event);
        $this->assertDatabaseCount('worker_incentive_earnings', 3);
        $query = '?from=2026-10-20&until=2026-10-20';
        foreach ([[$this->supervisor, $supervisor], [$this->admin, $admin]] as [$user, $url]) {
            $this->signIn($user)->getJson($url.$query)->assertOk()->assertJsonPath('records.total', 1)
                ->assertJsonPath('records.data.0.orders_completed', 3)->assertJsonPath('records.data.0.credit_units', 3000)
                ->assertJsonPath('records.data.0.earned_centavos', 150)->assertJsonPath('records.data.0.settlement_status', 'Unpaid');
        }
        $this->signIn($this->foreign)->getJson($supervisor.$query)->assertOk()->assertJsonPath('records.total', 0);
        $this->getJson($supervisor.'?section=proceeds')->assertForbidden();
        $payment = ['worker_id' => $worker->worker_id, 'earning_ids' => DB::table('worker_incentive_earnings')->pluck('id')->all(),
            'paid_on' => '2026-10-20', 'method' => 'cash', 'reference' => 'Isolated external fixture', 'already_paid' => true];
        $this->write($admin, 'payment', $payment)->assertConflict();
        $this->assertDatabaseCount('worker_incentive_payments', 0);

        $this->write($finance, 'agreement', ['amount' => '10.00', 'period' => 'monthly', 'starts_on' => '2026-10-01', 'status' => 'active', 'expected_version' => 0])->assertOk();
        $receipt = $this->write($finance, 'paid_subscription', ['amount' => '10.00', 'coverage_from' => '2026-10-01', 'due_on' => '2026-10-20', 'expected_version' => 1,
            'paid_on' => '2026-10-20', 'method' => 'cash', 'evidence' => 'Verified isolated proceeds', 'allocation' => '0.00'])->assertOk()->json('result.id');
        $this->getJson($admin.'?section=proceeds')->assertOk()->assertJsonPath('records.data.0.id', $receipt);
        $key = (string) Str::uuid();
        $this->postJson($admin.'/add_fund', ['amount'=>'1.50', 'idempotency_key'=>$key])->assertOk();
        $this->postJson($admin.'/add_fund', ['amount'=>'1.50', 'idempotency_key'=>$key])->assertOk();
        $this->assertDatabaseCount('worker_incentive_allocations', 1);
        $this->write($admin, 'allocate_receipt', ['id' => $receipt, 'allocation' => '8.51'])->assertConflict();
        $this->getJson($admin.$query)->assertOk()->assertJsonPath('records.data.0.earned_centavos', 150)->assertJsonPath('records.data.0.settlement_status', 'Unpaid');
        $settlement = $this->write($admin, 'payment', $payment)->assertOk()->assertJsonPath('result.amount_centavos', 150)->json('result.id');
        $this->write($admin, 'payment', $payment)->assertConflict();
        $this->signIn($this->supervisor)->getJson($supervisor.'/workers/'.$worker->worker_id.$query)->assertOk()
            ->assertJsonPath('settlements.data.0.id', $settlement)->assertJsonPath('settlements.data.0.amount_centavos', 150)
            ->assertDontSee($payment['reference']);

        $plan = DB::table('worker_incentive_plans')->find($rule['id']);
        $this->write($admin, 'configure', ['rate' => '1.00', 'credits' => 3, 'effective_on' => '2026-10-21',
            'expected_plan_id' => $plan->id, 'expected_version' => $plan->version])->assertOk();
        $this->handover($this->placeOrder(), $worker); // Assigned on Oct 20 for an Oct 21 pickup.
        $this->handover($this->placeOrder(), $worker); // Assigned after the new rule begins.
        $this->getJson($supervisor.'?from=2026-10-20&until=2026-10-22')->assertOk()->assertJsonPath('records.total', 3)
            ->assertJsonPath('records.data.0.earned_centavos', 33)->assertJsonPath('records.data.1.earned_centavos', 50)
            ->assertJsonPath('records.data.2.earned_centavos', 150)->assertJsonPath('records.data.2.settlement_status', 'Paid');
        $this->write($admin, 'correct_payment', ['id' => $settlement, 'kind' => 'record_error_no_payment', 'confirm_no_payment_made' => true])->assertOk();
        $this->getJson($admin.'/workers/'.$worker->worker_id.$query)->assertOk()
            ->assertJsonPath('settlements.data.0.correction', 'record_error_no_payment');
    }

    public function test_non_divisible_equivalent_carries_the_remainder_to_later_credits(): void
    {
        $shares = array_map(fn ($posted) => IncentiveMath::nextCredit(100, 3, $posted), range(0, 5));
        $this->assertSame([33, 33, 34, 33, 33, 34], $shares);
    }

    public function test_admin_personnel_searches_beyond_the_first_page_and_writes_only_to_its_target_store(): void
    {
        $store = $this->store->store_id;
        $base = '/api/admin/stores/'.$store.'/preparation-personnel';
        $count = DB::table('users')->count();
        foreach (range(1, 16) as $number) {
            Worker::create(['store_id' => $store, 'full_name' => sprintf('Worker %02d', $number), 'work_type' => 'picker_packer', 'created_by_user_id' => $this->supervisor->id]);
        }
        $payload = ['full_name' => 'Zeta Long-Name Picker/Packer', 'work_type' => 'picker_packer'];
        $this->signIn($this->admin)->postJson($base, $payload)->assertNotFound();
        $this->postJson('/api/supervisor/workers', $payload)->assertForbidden();
        $new = $this->signIn($this->supervisor)->postJson('/api/supervisor/workers', $payload)->assertCreated()->json('worker.worker_id');
        $this->assertSame($count, DB::table('users')->count());
        $list = '/api/admin/preparation-personnel';
        $this->signIn($this->admin)->getJson($list.'?page=2')->assertOk()->assertJsonPath('records.total', 17)->assertJsonCount(2, 'records.data');
        $this->getJson($list.'?q=Zeta&store_id='.$store)->assertOk()->assertJsonPath('records.total', 1)->assertJsonPath('records.data.0.worker_id', $new);
        $update = ['full_name' => 'Zeta Long-Name Picker/Packer', 'work_type' => 'picker_packer', 'status' => 'inactive'];
        $this->putJson('/api/admin/stores/'.$this->otherStore->store_id.'/preparation-personnel/'.$new, $update)->assertNotFound();
        $this->putJson($base.'/'.$new, $update)->assertOk();
        $this->getJson($list.'?q=Zeta&status=active')->assertOk()->assertJsonPath('records.total', 0);
        $this->signIn($this->foreign)->getJson($list)->assertForbidden();
    }

    public function test_subscription_search_covers_all_pages_with_store_and_status_filters(): void
    {
        config(['demo.enabled' => true]);
        $store = $this->store->store_id;
        $endpoint = '/api/admin/financial/'.$store;
        $agreement = $this->write($endpoint, 'agreement', ['amount' => '10.00', 'period' => 'monthly', 'starts_on' => '2026-10-01', 'status' => 'active', 'expected_version' => 0])->assertOk()->json('result.id');
        $bills = [];
        foreach (range(0, 23) as $index) {
            $date = now()->startOfMonth()->addMonths($index)->toDateString();
            $bills[] = DB::table('subscription_bills')->insertGetId(['agreement_id' => $agreement, 'store_id' => $store, 'mode' => 'test',
                'amount_centavos' => 1000, 'period' => 'monthly', 'agreement_version' => 1, 'coverage_from' => $date, 'coverage_until' => $date,
                'due_on' => $date, 'active_period_key' => hash('sha256', $date), 'actor_id' => $this->admin->id, 'created_at' => now()]);
        }
        $this->getJson($endpoint.'?section=subscriptions&page=2')->assertOk()->assertJsonPath('records.total', 24)->assertJsonCount(4, 'records.data');
        $query = '?section=subscriptions&q=%23'.$bills[0];
        $this->getJson($endpoint.$query.'&status=overdue')->assertOk()->assertJsonPath('records.total', 1)->assertJsonPath('records.data.0.id', $bills[0]);
        $this->getJson($endpoint.$query.'&status=paid')->assertOk()->assertJsonPath('records.total', 0);
        $this->getJson('/api/admin/financial/'.$this->otherStore->store_id.$query)->assertOk()->assertJsonPath('records.total', 0);
    }

    public function test_admin_can_allocate_proceeds_before_defining_an_earning_rule(): void
    {
        config(['demo.enabled' => true]);
        $store = $this->store->store_id;
        $finance = '/api/admin/financial/'.$store;
        $incentives = '/api/admin/worker-incentives/stores/'.$store;
        $this->write($finance, 'agreement', ['amount' => '10.00', 'period' => 'monthly', 'starts_on' => '2026-10-01', 'status' => 'active', 'expected_version' => 0])->assertOk();
        $receipt = $this->write($finance, 'paid_subscription', ['amount' => '10.00', 'coverage_from' => '2026-10-01', 'due_on' => '2026-10-19', 'expected_version' => 1,
            'paid_on' => '2026-10-19', 'method' => 'cash', 'evidence' => 'Isolated receipt before rule', 'allocation' => '0.00'])->assertOk()->json('result.id');
        $this->write($incentives, 'allocate_receipt', ['id' => $receipt, 'allocation' => '1.50'])->assertOk();
        $this->assertDatabaseCount('worker_incentive_rules', 0);
        $this->assertDatabaseCount('worker_incentive_earnings', 0);
        $this->getJson($incentives.'?section=allocation_rules')->assertOk()
            ->assertJsonPath('rule.effective', null)->assertJsonPath('rule.available_for_settlement_centavos', 150);
    }
}
