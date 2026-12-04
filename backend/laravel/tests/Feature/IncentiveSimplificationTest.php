<?php

namespace Tests\Feature;

use App\Models\{Order, Worker};
use App\Services\{DefenseDemo, WorkerIncentives};
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\TransactionTestCase;

class IncentiveSimplificationTest extends TransactionTestCase
{
    public function test_recorded_receipts_and_multi_receipt_funding_track_actual_amounts_and_retry(): void
    {
        $finance = '/api/admin/financial/'.$this->store->store_id;
        $incentives = '/api/admin/worker-incentives/stores/'.$this->store->store_id;
        $this->signIn($this->admin)->postJson($finance.'/agreement', [
            'amount'=>'1000.00', 'period'=>'monthly', 'starts_on'=>'2026-08-01', 'status'=>'active',
            'expected_version'=>0, 'idempotency_key'=>(string) Str::uuid(),
        ])->assertOk();
        $this->getJson($incentives.'?section=allocation_rules')->assertOk()
            ->assertJsonPath('proceeds.verified_receipt_count',0)->assertJsonPath('proceeds.available_centavos',0);
        $postReceipt = fn ($date,$amount,$evidence,$extra = []) => $this->postJson($finance.'/record_subscription', $extra + [
            'coverage_from'=>$date, 'due_on'=>$date, 'expected_version'=>1, 'amount'=>$amount,
            'paid_on'=>$date, 'method'=>'cash', 'evidence'=>$evidence, 'received_and_verified'=>true, 'idempotency_key'=>(string) Str::uuid(),
        ]);
        $postReceipt('2026-08-01','500.00','Fixture partial receipt',['received_and_verified'=>false])->assertUnprocessable();
        $first = $postReceipt('2026-08-01','500.00','Fixture partial receipt')->assertOk()->json('result.id');
        $second = $postReceipt('2026-09-01','1500.00','Fixture excess receipt')->assertOk()->json('result.id');
        $this->getJson($finance.'?section=subscriptions&status=partial')->assertOk()->assertJsonPath('records.total',1)
            ->assertJsonPath('records.data.0.amount_centavos',100000)->assertJsonPath('records.data.0.payment_amount_centavos',50000);
        $this->getJson($finance.'?section=subscriptions&status=paid')->assertOk()
            ->assertJsonPath('records.data.0.amount_centavos',100000)->assertJsonPath('records.data.0.payment_amount_centavos',150000);
        $this->getJson($incentives.'?section=allocation_rules')->assertOk()
            ->assertJsonPath('proceeds.verified_receipt_count',2)->assertJsonPath('proceeds.available_centavos',200000);
        $fund = ['amount'=>'800.00', 'idempotency_key'=>(string) Str::uuid()];
        $this->postJson($incentives.'/add_fund',$fund)->assertOk()->assertJsonPath('result.receipt_count',2);
        $this->postJson($incentives.'/add_fund',$fund)->assertOk()->assertJsonPath('result.allocation_centavos',80000);
        $this->assertDatabaseHas('incentive_movements',['kind'=>'contribution','payment_id'=>$first,'amount_centavos'=>50000]);
        $this->assertDatabaseHas('incentive_movements',['kind'=>'contribution','payment_id'=>$second,'amount_centavos'=>30000]);
        $this->assertDatabaseCount('worker_incentive_allocations',1);
        $this->postJson($incentives.'/add_fund',['amount'=>'1201.00','idempotency_key'=>(string) Str::uuid()])->assertUnprocessable();
        $this->getJson($incentives.'?section=allocation_rules')->assertOk()
            ->assertJsonPath('proceeds.available_centavos',120000);
    }

    protected bool $legacyPreparation = true;
    protected function setUp(): void
    {
        parent::setUp(); config(['demo.enabled' => true]);
    }

    private function finance(string $action, array $in, ?string $key = null, ?int $store = null)
    {
        return $this->signIn($this->admin)->postJson('/api/admin/financial/'.($store ?? $this->store->store_id).'/'.$action,
            $in + ['reason' => 'Approved isolated fixture', 'idempotency_key' => $key ?? (string)Str::uuid()]);
    }

    private function agreement(): void
    {
        $this->finance('agreement', ['amount' => '1000.00', 'period' => 'monthly', 'starts_on' => '2026-10-01', 'status' => 'active', 'expected_version' => 0])->assertOk();
    }

    private function receipt(array $extra = [], ?string $key = null)
    {
        return $this->finance('paid_subscription', $extra + ['amount' => '1000.00', 'coverage_from' => '2026-10-01', 'due_on' => '2026-10-19', 'expected_version' => 1,
            'paid_on' => '2026-10-19', 'method' => 'cash', 'evidence' => 'Unique subscription fixture', 'allocation' => '5.00', 'rate' => '0.50'], $key);
    }

    private function incentive(string $action, array $in)
    {
        return $this->signIn($this->admin)->postJson('/api/admin/worker-incentives/stores/'.$this->store->store_id.'/'.$action,
            $in + ['reason' => 'Approved isolated rule', 'idempotency_key' => (string)Str::uuid()]);
    }

    private function personnel(string $name = 'Combined', string $type = 'picker_packer'): Worker
    {
        return Worker::create(['store_id' => $this->store->store_id, 'full_name' => $name, 'work_type' => $type, 'created_by_user_id' => $this->supervisor->id]);
    }

    private function finish(int $order, Worker $picker, ?Worker $packer = null, bool $alreadyAssigned = false): void
    {
        $this->orderId = $order; $this->signIn($this->supervisor);
        if (!$alreadyAssigned) {
            $this->putJson($this->path('worker'), ['worker_id' => $picker->worker_id, 'task_type' => $packer ? 'picking' : 'picking_packing'])->assertOk();
            if ($packer) $this->putJson($this->path('worker'), ['worker_id' => $packer->worker_id, 'task_type' => 'packing'])->assertOk();
        }
        $this->putJson($this->path('status'), ['status' => 'preparing'])->assertOk();
        $items = Order::findOrFail($order)->items->map(fn ($i) => ['order_item_id' => $i->order_item_id, 'prepared_qty' => $i->quantity])->all();
        $this->signIn($this->inventoryWorker)->putJson('/api/staff/orders/'.$order.'/preparation', ['items' => $items])->assertOk();
        $this->signIn($this->supervisor)->putJson($this->path('preparation-completion'), ['role' => 'picking'])->assertOk();
        $this->putJson($this->path('preparation-completion'), ['role' => 'packing', 'packing_confirmed' => true])->assertOk();
        $this->putJson($this->path('status'), ['status' => 'ready_for_pickup'])->assertOk();
        $credential = $this->signIn($this->shopper)->getJson('/api/shopper/orders/'.$order.'/pickup')->assertOk()->json('credential');
        $this->travelTo(Order::findOrFail($order)->pickup_window_start_at->copy()->addMinutes(5));
        $this->cash();
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
    }

    private function daily(string $query = '')
    {
        return $this->getJson('/api/supervisor/worker-incentives?section=daily'.$query);
    }

    public function test_three_full_credits_post_immediately_daily_settlements_and_next_day_are_independent(): void
    {
        $this->agreement(); $this->receipt()->assertOk(); $w = $this->personnel();
        $orders = [$this->placeOrder(), $this->placeOrder(), $this->placeOrder()];
        foreach ($orders as $i => $id) {
            $this->finish($id, $w);
            $this->daily()->assertOk()->assertJsonPath('records.total', 1)->assertJsonPath('records.data.0.orders_completed', $i+1)
                ->assertJsonPath('records.data.0.credit_units', ($i+1)*1000)->assertJsonPath('records.data.0.earned_centavos', ($i+1)*50)->assertJsonPath('records.data.0.settlement_status', 'Unpaid');
        }
        foreach (DB::table('worker_incentive_outbox')->pluck('id') as $event) { app(WorkerIncentives::class)->process($event); app(WorkerIncentives::class)->process($event); }
        $this->assertDatabaseCount('worker_incentive_earnings', 6);
        $ids = DB::table('worker_incentive_earnings')->pluck('id')->all();
        $pay = ['worker_id' => $w->worker_id, 'paid_on' => '2026-10-20', 'method' => 'cash', 'already_paid' => true];
        $this->incentive('payment', $pay + ['earning_ids' => [$ids[0]], 'reference' => 'Part payment fixture'])->assertOk();
        $this->signIn($this->supervisor); $this->daily()->assertOk()->assertJsonPath('records.data.0.settlement_status', 'Partially paid')->assertJsonPath('distinct_orders', 3);
        $this->incentive('payment', $pay + ['earning_ids' => array_slice($ids,1), 'reference' => 'Remaining payment fixture'])->assertOk();
        $next = $this->placeOrder(); $this->finish($next, $w);
        $this->daily()->assertOk()->assertJsonPath('records.total', 2)->assertJsonPath('records.data.0.handover_date', '2026-10-21')->assertJsonPath('records.data.0.earned_centavos', 50)
            ->assertJsonPath('records.data.0.settlement_status', 'Unpaid')->assertJsonPath('records.data.1.settlement_status', 'Paid');
        $this->daily('&from=2026-10-20&until=2026-10-20&settlement=paid&q=Combined')->assertOk()->assertJsonPath('records.total', 1)->assertJsonPath('distinct_orders', 3);
        $this->signIn($this->foreign); $this->daily()->assertOk()->assertJsonPath('records.total', 0);
        $this->getJson('/api/supervisor/worker-incentives?section=allocation_rules')->assertForbidden();
        $this->getJson('/api/supervisor/worker-incentives/workers/'.$w->worker_id)->assertNotFound();
    }

    public function test_split_credit_and_future_rate_preserve_accepted_commitments(): void
    {
        $this->agreement(); $this->receipt()->assertOk();
        $picker = $this->personnel('Picker', 'picker'); $packer = $this->personnel('Packer', 'packer');
        $first = $this->placeOrder(); $second = $this->placeOrder();
        $this->signIn($this->supervisor)->putJson($this->path('worker',$first), ['worker_id' => $picker->worker_id, 'task_type' => 'picking'])->assertOk();
        $this->putJson($this->path('worker',$first), ['worker_id' => $packer->worker_id, 'task_type' => 'packing'])->assertOk();
        $plan = app(WorkerIncentives::class)->selectedPlan($this->store->store_id, 'test');
        $this->incentive('configure', ['rate' => '0.75', 'effective_on' => '2026-10-20', 'expected_plan_id' => (int)$plan->id, 'expected_version' => (int)$plan->version])->assertOk();
        $this->assertDatabaseHas('worker_incentive_commitments', ['order_id' => $first, 'amount_centavos' => 50]);
        $this->finish($first,$picker,$packer,true);
        $this->assertDatabaseHas('worker_incentive_earnings', ['worker_id' => $picker->worker_id, 'credit_units' => 500, 'amount_centavos' => 25]);
        $this->assertDatabaseHas('worker_incentive_earnings', ['worker_id' => $packer->worker_id, 'credit_units' => 500, 'amount_centavos' => 25]);
        $this->daily()->assertOk()->assertJsonPath('records.total',2)->assertJsonPath('distinct_orders',1);
        $combined = $this->personnel(); $this->finish($second,$combined);
        $this->assertDatabaseHas('worker_incentive_commitments', ['order_id' => $second, 'amount_centavos' => 75]);
        $this->daily('&q=Combined')->assertOk()->assertJsonPath('records.data.0.earned_centavos',75);
    }

    public function test_insufficient_funding_does_not_block_fulfillment_or_reduce_prior_promises(): void
    {
        $this->agreement(); $this->receipt(['allocation' => '0.50'])->assertOk();
        $orders = [$this->placeOrder(),$this->placeOrder()]; $w = $this->personnel();
        foreach ($orders as $id) $this->finish($id,$w);
        $this->assertDatabaseHas('worker_incentive_commitments',['order_id'=>$orders[0],'amount_centavos'=>50,'status'=>'earned']);
        $this->assertDatabaseHas('worker_incentive_commitments',['order_id'=>$orders[1],'amount_centavos'=>0,'status'=>'not_included']);
        $this->assertSame('completed',Order::findOrFail($orders[1])->status);
        $this->assertSame(50,(int)DB::table('worker_incentive_earnings')->sum('amount_centavos'));
    }

    public function test_atomic_paid_subscription_zero_immediate_later_allocations_retry_and_rollback(): void
    {
        $this->agreement(); $key = (string)Str::uuid();
        $receipt = $this->receipt(['allocation'=>'0.00'], $key)->assertOk()->json('result.id');
        $this->receipt(['allocation'=>'0.00'], $key)->assertOk()->assertJsonPath('result.id',$receipt);
        $this->assertDatabaseCount('subscription_payments',1); $this->assertDatabaseCount('worker_incentive_plans',0);
        $this->assertDatabaseCount('subscription_payment_verifications',1);
        $laterKey = (string)Str::uuid(); $later=['id'=>$receipt,'allocation'=>'1.50','rate'=>'0.50'];
        $this->finance('allocate_receipt',$later,$laterKey)->assertOk(); $this->finance('allocate_receipt',$later,$laterKey)->assertOk();
        $this->assertDatabaseCount('worker_incentive_allocations',1); $this->assertDatabaseHas('worker_incentive_plans',['status'=>'active']);
        $this->finance('allocate_receipt',['id'=>$receipt,'allocation'=>'999.00'])->assertConflict();
        $this->finance('allocate_receipt',$later,store:$this->otherStore->store_id)->assertNotFound();
        $count=DB::table('financial_operations')->count();
        $this->receipt(['coverage_from'=>'2026-11-01','evidence'=>'Second unique fixture','allocation'=>'1000.01'])->assertConflict();
        $this->assertSame($count,DB::table('financial_operations')->count());
        $this->assertDatabaseCount('subscription_bills',1); $this->assertDatabaseCount('subscription_payments',1);
        $this->receipt(['evidence'=>'Different retry'])->assertConflict(); // overlapping bill cannot duplicate
        $bill=$this->finance('bill',['coverage_from'=>'2026-11-01','due_on'=>'2026-11-01','expected_version'=>1])->assertOk()->json('result.id');
        $this->receipt(['id'=>$bill,'evidence'=>'Existing bill fixture','allocation'=>'0.50'])->assertOk()->assertJsonPath('result.bill_id',$bill);
        $this->assertDatabaseCount('subscription_payment_verifications',2);
        $this->receipt(['id'=>$bill,'evidence'=>'Another same bill','allocation'=>'0.50'])->assertConflict();
        $this->signIn($this->supervisor)->postJson('/api/admin/financial/'.$this->store->store_id.'/allocate_receipt',[])->assertForbidden();
    }

    public function test_fresh_credit_demo_is_150_and_old_scenario_remains_600(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-29 16:00','Asia/Manila')); $this->store->forceFill(['is_demo'=>true])->save();
        $demo=app(DefenseDemo::class); $legacy=$demo->run($this->store->store_id,'practice-2026-11-29');
        $this->assertSame(600,$legacy['worker_summary']['earned_centavos']);
        $plan=app(WorkerIncentives::class)->selectedPlan($this->store->store_id,'test');
        app(WorkerIncentives::class)->execute($this->admin->id,$this->store->store_id,'test','rules',(string)Str::uuid(),['id'=>$plan->id,'expected_version'=>(int)$plan->version,'rate'=>'2.00','effective_on'=>'2026-11-29','status'=>'inactive','reason'=>'Explicit separate scenario']);
        $new=$demo->run($this->store->store_id,'credits-practice-2026-11-29');
        $this->assertSame([50,100,150],array_column($new['milestones'],'earned_centavos')); $this->assertSame(150,$new['worker_summary']['unpaid_centavos']);
        $repeat=$demo->run($this->store->store_id,'practice-2026-11-29');
        $this->assertSame(600,$repeat['worker_summary']['earned_centavos']); $this->assertSame($legacy['order_ids'],$repeat['order_ids']);
        $this->assertSame($new['order_ids'],$demo->run($this->store->store_id,'credits-practice-2026-11-29')['order_ids']);
    }

    public function test_manila_midnight_boundary_and_daily_server_pagination(): void
    {
        $this->agreement(); $this->receipt(['allocation'=>'20.00'])->assertOk(); $w=$this->personnel();
        $orders=[];
        for ($i=0;$i<21;$i++) { $id=$this->placeOrder(); $this->finish($id,$w); $orders[]=$id; }
        $this->daily()->assertOk()->assertJsonPath('records.total',21)->assertJsonPath('records.per_page',20)->assertJsonCount(20,'records.data')->assertJsonPath('distinct_orders',21);
        $this->daily('&page=2')->assertOk()->assertJsonPath('records.current_page',2)->assertJsonCount(1,'records.data');
        // Isolated query fixtures at the exact UTC/Manila calendar boundary.
        DB::table('worker_incentive_earnings')->where('order_id',$orders[0])->update(['earned_at'=>'2026-11-15 15:59:59']);
        DB::table('worker_incentive_earnings')->where('order_id',$orders[1])->update(['earned_at'=>'2026-11-15 16:00:00']);
        $this->daily('&from=2026-11-15&until=2026-11-15')->assertOk()->assertJsonPath('records.total',1)->assertJsonPath('records.data.0.handover_date','2026-11-15')->assertJsonPath('records.data.0.orders_completed',1);
        $this->daily('&from=2026-11-16&until=2026-11-16')->assertOk()->assertJsonPath('records.data.0.handover_date','2026-11-16')->assertJsonPath('records.data.0.orders_completed',1);
    }

    public function test_initial_future_rule_activates_on_its_date_and_stale_rule_edits_fail(): void
    {
        $this->agreement();
        $id=$this->incentive('configure',['rate'=>'0.50','effective_on'=>'2026-10-20','expected_version'=>0,'expected_plan_id'=>null])->assertOk()->json('result.id');
        $this->receipt()->assertOk();
        $this->assertDatabaseHas('worker_incentive_plans',['id'=>$id,'status'=>'active']);
        $this->incentive('configure',['rate'=>'9.00','effective_on'=>'2026-10-20','expected_version'=>1,'expected_plan_id'=>$id])->assertConflict();
        $this->getJson('/api/admin/worker-incentives/stores/'.$this->store->store_id.'?section=allocation_rules')->assertOk()->assertJsonPath('rule.effective',null)->assertJsonPath('rule.available_for_new_orders_centavos',0);
        $order=$this->placeOrder(); $this->travelTo(CarbonImmutable::parse('2026-10-20 09:00','Asia/Manila'));
        $this->finish($order,$this->personnel());
        $this->assertDatabaseHas('worker_incentive_commitments',['order_id'=>$order,'amount_centavos'=>50,'status'=>'earned']);
    }
}
