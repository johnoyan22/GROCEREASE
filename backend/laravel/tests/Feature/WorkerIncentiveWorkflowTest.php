<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\PaymentCheckoutAttempt;
use App\Models\Worker;
use App\Services\WorkerIncentives;
use App\Services\XenditMoney;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\Support\TransactionTestCase;

class WorkerIncentiveWorkflowTest extends TransactionTestCase
{
    protected bool $legacyPreparation = true;
    private function base(): string { return '/api/admin/worker-incentives/stores/'.$this->store->store_id; }
    private function action(string $action, array $in, string $mode = 'test', ?string $key = null)
    {
        return $this->postJson($this->base().'/'.$action, $in + (config('demo.enabled') ? [] : ['mode' => $mode]) + ['reason' => 'Isolated workflow approval', 'idempotency_key' => $key ?? (string) Str::uuid()]);
    }
    private function fund(string $mode = 'test', string $rate = '10.01', string $allocation = '100.00'): int
    {
        $this->signIn($this->admin); $base = '/api/admin/financial/'.$this->store->store_id.'/';
        $post = fn ($action, $in) => $this->postJson($base.$action, $in + (config('demo.enabled') ? [] : ['mode' => $mode]) + ['reason' => 'Isolated verified source', 'idempotency_key' => (string) Str::uuid()])->assertOk()->json('result');
        $post('agreement', ['amount' => '100.00', 'period' => 'monthly', 'starts_on' => '2026-10-01', 'status' => 'active', 'expected_version' => 0]);
        $bill = $post('bill', ['coverage_from' => '2026-10-01', 'due_on' => '2026-10-18', 'expected_version' => 1]);
        $p = $post('payment', ['id' => $bill['id'], 'amount' => '100.00', 'method' => 'cash', 'paid_on' => '2026-10-18', 'evidence' => 'Source receipt private '.$mode]);
        $post('verify', ['id' => $p['id'], 'expected_version' => 1]); $post('contribute', ['id' => $p['id'], 'amount' => '100.00']);
        $plan = $this->action('plan', ['name' => 'Funded workflow plan', 'rate' => $rate, 'effective_on' => now('Asia/Manila')->format('Y-m-d')], $mode)->assertOk()->assertJsonPath('result.status', 'inactive')->json('result.id');
        $this->action('allocate', ['id' => $plan, 'expected_version' => 1, 'amount' => $allocation], $mode)->assertOk();
        $this->action('rules', ['id' => $plan, 'expected_version' => 2, 'rate' => $rate, 'effective_on' => now('Asia/Manila')->format('Y-m-d'), 'status' => 'active'], $mode)->assertOk();
        return $plan;
    }

    private function digitalOrder(): int
    {
        Http::swap(new \Illuminate\Http\Client\Factory()); Http::preventStrayRequests();
        config(['payments.provider' => 'xendit', 'payments.mode' => 'test', 'app.frontend_url' => 'https://fixture.example', 'reports.cache_store' => 'array',
            'payments.xendit' => ['store_id' => $this->store->store_id, 'merchant_id' => str_repeat('a',24), 'secret_key' => 'xnd_development_fixture_only', 'webhook_secret' => 'fixture-callback-token-not-real', 'channel_codes' => ['GCASH']]]);
        $this->store->forceFill(['paid_order_holding_hours' => 24])->save();
        $cart = [...$this->cart(), 'payment_method' => 'digital', 'payment_channel' => 'wallet'];
        $token = $this->signIn($this->shopper)->postJson('/api/shopper/checkout/quote', $cart)->assertOk()->json('quote_token');
        $id = $this->postJson('/api/shopper/orders', [...$cart, 'quote_token' => $token, 'idempotency_key' => (string) Str::uuid()])->assertCreated()->json('order.order_id');
        if ($this->legacyPreparation) Order::whereKey($id)->update(['preparation_workflow_version' => 1]);
        $a = PaymentCheckoutAttempt::where('order_id', $id)->firstOrFail(); $paid = false; $pr = 'pr-'.$a->id; $py = 'py-'.$a->id;
        Http::fake(function ($r) use ($a, &$paid, $pr, $py) {
            $path = parse_url($r->url(), PHP_URL_PATH);
            if (str_starts_with($path, '/v3/')) {
                $data = ['business_id' => $a->merchant_id, 'reference_id' => 'generated-'.$a->id, 'payment_request_id' => $pr, 'type' => 'PAY', 'country' => 'PH', 'currency' => 'PHP', 'request_amount' => XenditMoney::decimal($a->amount_centavos), 'capture_method' => 'AUTOMATIC', 'channel_code' => 'GCASH', 'status' => 'SUCCEEDED'];
                if (str_starts_with($path, '/v3/payments/')) $data += ['payment_id' => $py, 'captures' => [['capture_id' => 'cptr-'.$a->id, 'capture_amount' => XenditMoney::decimal($a->amount_centavos)]]];
                else $data += ['latest_payment_id' => $py];
            } else $data = ['payment_session_id' => 'ps-'.substr(hash('sha256',$a->id),0,24), 'business_id' => $a->merchant_id, 'reference_id' => $a->provider_reference,
                'session_type' => 'PAY', 'mode' => 'PAYMENT_LINK', 'country' => 'PH', 'currency' => 'PHP', 'amount' => XenditMoney::decimal($a->amount_centavos),
                'allowed_payment_channels' => ['GCASH'], 'capture_method' => 'AUTOMATIC', 'allow_save_payment_method' => 'DISABLED', 'expires_at' => $a->expires_at->toIso8601String(),
                'payment_link_url' => 'https://dev.xen.to/fixture_7', 'status' => $paid ? 'COMPLETED' : 'ACTIVE', 'payment_request_id' => $paid ? $pr : null, 'payment_id' => $paid ? $py : null];
            return Http::response(XenditMoney::encode($data), 200, ['Content-Type' => 'application/json']);
        });
        $url = '/api/shopper/orders/'.$id.'/payment-session'; $this->postJson($url)->assertOk();
        $paid = true; $this->getJson($url)->assertOk()->assertJsonPath('payment.verified', true);
        return $id;
    }

    private function personnel(string $type = 'picker_packer', string $name = 'Combined worker'): Worker
    {
        return Worker::create(['store_id' => $this->store->store_id, 'full_name' => $name, 'work_type' => $type, 'created_by_user_id' => $this->supervisor->id]);
    }

    private function finish(int $id, Worker $picker, ?Worker $packer = null): void
    {
        $this->orderId = $id;
        $this->signIn($this->supervisor)->putJson($this->path('worker'), ['worker_id' => $picker->worker_id, 'task_type' => $packer ? 'picking' : 'picking_packing'])->assertOk();
        if ($packer) $this->putJson($this->path('worker'), ['worker_id' => $packer->worker_id, 'task_type' => 'packing'])->assertOk();
        $this->putJson($this->path('status'), ['status' => 'preparing'])->assertOk();
        $items = Order::findOrFail($id)->items->map(fn ($i) => ['order_item_id' => $i->order_item_id, 'prepared_qty' => $i->quantity])->all();
        $this->signIn($this->inventoryWorker)->putJson('/api/staff/orders/'.$id.'/preparation', ['items' => $items])->assertOk();
        $this->signIn($this->supervisor)->putJson($this->path('preparation-completion'), ['role' => 'picking'])->assertOk();
        $this->putJson($this->path('status'), ['status' => 'ready_for_pickup'])->assertConflict();
        $this->putJson($this->path('preparation-completion'), ['role' => 'packing'])->assertUnprocessable();
        $this->putJson($this->path('preparation-completion'), ['role' => 'packing', 'packing_confirmed' => true])->assertOk();
        $this->putJson($this->path('status'), ['status' => 'ready_for_pickup'])->assertOk();
        $this->assertSame(0, DB::table('worker_incentive_earnings')->where('order_id', $id)->count());
        $credential = $this->signIn($this->shopper)->getJson('/api/shopper/orders/'.$id.'/pickup')->assertOk()->json('credential');
        $o = Order::findOrFail($id); $this->travelTo($o->pickup_window_start_at->copy()->addMinutes(5));
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
    }

    public function test_combined_worker_reaches_both_screens_and_private_offline_payment_can_be_corrected(): void
    {
        $plan = $this->fund(); $id = $this->digitalOrder(); $w = $this->personnel(); $this->finish($id, $w);
        $this->assertDatabaseCount('worker_incentive_earnings', 2);
        $this->assertSame(1001, (int) DB::table('worker_incentive_earnings')->sum('amount_centavos'));
        $this->assertSame(1000, (int) DB::table('worker_incentive_earnings')->sum('credit_units'));
        $this->getJson('/api/supervisor/worker-incentives?mode=test&section=workers')->assertOk()->assertJsonPath('records.data.0.orders_contributed', 1)->assertJsonPath('records.data.0.credit_units', 1000)->assertJsonPath('summary.earned_centavos', 1001);
        $this->getJson('/api/supervisor/worker-incentives?mode=actual&section=records')->assertOk()->assertJsonPath('summary.earned_centavos', 0);
        $this->signIn($this->admin)->getJson($this->base().'?mode=test&section=records')->assertOk()->assertJsonPath('summary.unpaid_centavos', 1001);
        $this->getJson($this->base().'?mode=test&section=plans')->assertOk()->assertJsonPath('records.data.0.capacity_centavos', 8999)->assertJsonPath('records.data.0.earned_centavos', 1001);
        $earnings = DB::table('worker_incentive_earnings')->pluck('id')->all();
        $payload = ['worker_id' => $w->worker_id, 'earning_ids' => $earnings, 'paid_on' => now('Asia/Manila')->format('Y-m-d'), 'method' => 'cash', 'reference' => 'PRIVATE external worker receipt 111', 'already_paid' => true];
        $this->action('payment', $payload + ['amount' => '0.01'])->assertUnprocessable();
        $this->action('payment', $payload, 'actual')->assertUnprocessable();
        $key = (string) Str::uuid(); $payment = $this->action('payment', $payload, key: $key)->assertOk()->assertJsonPath('result.amount_centavos', 1001)->json('result.id');
        $this->action('payment', $payload, key: $key)->assertOk()->assertJsonPath('result.id', $payment);
        $this->action('payment', $payload)->assertConflict();
        $this->getJson('/api/admin/financial/'.$this->store->store_id.'?mode=test&section=funding')->assertOk()->assertJsonPath('budget.disbursed_centavos', 1001)->assertJsonPath('budget.reserved_centavos', 8999)->assertJsonPath('budget.net_funded_centavos', 10000);
        $this->getJson($this->base().'/payments/'.$payment.'/evidence?mode=test')->assertOk()->assertJsonPath('reference', $payload['reference']);
        $this->signIn($this->supervisor)->getJson('/api/supervisor/worker-incentives/records/payment/'.$payment.'?mode=test')->assertOk()->assertDontSee($payload['reference'])->assertDontSee('evidence_key');
        $this->getJson('/api/supervisor/worker-incentives?mode=test&section=workers')->assertOk()->assertJsonPath('summary.paid_centavos', 1001)->assertJsonPath('summary.unpaid_centavos', 0);
        $this->signIn($this->admin); $correction = ['id' => $payment, 'kind' => 'record_error_no_payment', 'confirm_no_payment_made' => true];
        $this->action('correct_payment', [...$correction, 'confirm_no_payment_made' => false])->assertUnprocessable();
        $this->action('correct_payment', $correction)->assertOk();
        $this->action('correct_payment', $correction)->assertConflict();
        $this->getJson($this->base().'?mode=test&section=workers')->assertOk()->assertJsonPath('summary.unpaid_centavos', 1001)->assertJsonPath('summary.paid_centavos', 0);
        $this->assertDatabaseCount('worker_incentive_payments', 1);
        $this->assertSame(8999, app(WorkerIncentives::class)->capacity($plan));
    }

    public function test_demo_cop_and_verified_test_digital_share_one_funded_plan_without_mode_payloads(): void
    {
        config(['demo.enabled'=>true]);$plan=$this->fund();$id=$this->placeOrder();$this->orderId=$id;
        $credential=$this->ready();$this->travelTo(Order::findOrFail($id)->pickup_window_start_at->copy()->addMinutes(5));$this->cash();
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'),$this->identity($credential))->assertOk();$this->putJson($this->path('handover'),['physically_handed_over'=>true])->assertOk();
        $digital=$this->digitalOrder();$worker=$this->personnel();$this->finish($digital,$worker);
        $this->assertSame(4,DB::table('worker_incentive_earnings')->count());$this->assertSame(2002,(int)DB::table('worker_incentive_earnings')->sum('amount_centavos'));
        $this->assertSame(2,DB::table('worker_incentive_commitments')->where(['plan_id'=>$plan,'mode'=>'test','status'=>'earned'])->count());
        $this->assertSame(1,DB::table('order_payments')->where('method','cash_on_pickup')->count());$this->assertSame(1,DB::table('order_payments')->where('provider','xendit_test')->count());
        config(['demo.enabled'=>false]);app(WorkerIncentives::class)->reconcile();$this->assertSame(4,DB::table('worker_incentive_earnings')->count());
        $budget=DB::table('incentive_budgets')->where('mode','test')->first();$this->assertSame(10000,(int)$budget->available_centavos+(int)$budget->reserved_centavos+(int)$budget->disbursed_centavos);
    }

    public function test_separate_roles_preserve_completed_contributor_during_reassignment_and_split_odd_centavo(): void
    {
        $this->fund(); $id = $this->digitalOrder(); $this->orderId = $id;
        $picker = $this->personnel('picker', 'Picker one'); $packer = $this->personnel('packer', 'Packer one'); $replacement = $this->personnel('packer', 'Packer two');
        $this->signIn($this->supervisor)->putJson($this->path('worker'), ['worker_id' => $picker->worker_id, 'task_type' => 'packing'])->assertUnprocessable();
        $this->putJson($this->path('worker'), ['worker_id' => $picker->worker_id])->assertOk();
        $this->putJson($this->path('worker'), ['worker_id' => $packer->worker_id])->assertOk();
        $this->putJson($this->path('status'), ['status' => 'preparing'])->assertOk();
        $items = Order::findOrFail($id)->items->map(fn ($i) => ['order_item_id' => $i->order_item_id, 'prepared_qty' => $i->quantity])->all();
        $this->putJson('/api/staff/orders/'.$id.'/preparation', ['items' => $items])->assertOk();
        $this->putJson($this->path('preparation-completion'), ['role' => 'picking'])->assertOk();
        $this->putJson($this->path('worker'), ['worker_id' => $picker->worker_id, 'task_type' => 'picking', 'reason' => 'Cannot overwrite verified picking'])->assertConflict();
        $this->putJson($this->path('worker'), ['worker_id' => $replacement->worker_id, 'reason' => 'Packer shift change'])->assertOk();
        $this->putJson($this->path('preparation-completion'), ['role' => 'packing', 'packing_confirmed' => true])->assertOk();
        $this->putJson($this->path('status'), ['status' => 'ready_for_pickup'])->assertOk();
        $credential = $this->signIn($this->shopper)->getJson('/api/shopper/orders/'.$id.'/pickup')->assertOk()->json('credential');
        $this->travelTo(Order::findOrFail($id)->pickup_window_start_at->copy()->addMinutes(5));
        $this->signIn($this->supervisor)->postJson($this->path('pickup-verification'), $this->identity($credential))->assertOk();
        $this->putJson($this->path('handover'), ['physically_handed_over' => true])->assertOk();
        $this->assertDatabaseHas('worker_incentive_earnings', ['worker_id' => $picker->worker_id, 'role' => 'picking', 'credit_units' => 500, 'amount_centavos' => 501]);
        $this->assertDatabaseHas('worker_incentive_earnings', ['worker_id' => $replacement->worker_id, 'role' => 'packing', 'credit_units' => 500, 'amount_centavos' => 500]);
        $this->assertSame(0, DB::table('worker_incentive_earnings')->where('worker_id', $packer->worker_id)->count());
        $this->assertDatabaseCount('worker_role_transfers', 1);
        app(WorkerIncentives::class)->reconcile(); app(WorkerIncentives::class)->reconcile();
        $this->assertDatabaseCount('worker_incentive_earnings', 2);
    }

    public function test_interrupted_award_never_rolls_back_handover_and_bounded_command_repairs_only_commitments(): void
    {
        $this->fund(); $id = $this->digitalOrder();
        app()->instance(WorkerIncentives::class, new class extends WorkerIncentives { public function process(int $id): void { throw new \RuntimeException('Isolated interruption'); } });
        $this->finish($id, $this->personnel());
        $this->assertSame('completed', Order::findOrFail($id)->status); $this->assertDatabaseCount('order_handovers', 1);
        $this->assertDatabaseCount('worker_incentive_earnings', 0); $this->assertDatabaseHas('worker_incentive_outbox', ['status' => 'pending']);
        app()->instance(WorkerIncentives::class, new WorkerIncentives());
        $this->artisan('worker-incentives:reconcile', ['--limit' => 1])->assertSuccessful();
        $this->artisan('worker-incentives:reconcile', ['--limit' => 1])->assertSuccessful();
        $this->assertDatabaseCount('worker_incentive_earnings', 2); $this->assertDatabaseCount('worker_incentive_commitments', 1);
        $this->artisan('worker-incentives:reconcile', ['--limit' => 101])->assertFailed();
    }

    public function test_read_and_write_roles_private_scope_pagination_and_strict_payloads(): void
    {
        foreach ([$this->shopper, $this->inventoryWorker] as $u) {
            $this->signIn($u)->getJson('/api/supervisor/worker-incentives?mode=test')->assertForbidden();
            $this->getJson('/api/admin/worker-incentives/options')->assertForbidden();
        }
        $this->signIn($this->supervisor)->getJson($this->base().'?mode=test')->assertForbidden();
        $this->action('plan', ['name' => 'Denied', 'rate' => '1.00', 'effective_on' => '2026-10-19'])->assertForbidden();
        $this->getJson('/api/supervisor/worker-incentives?mode=test&store_id='.$this->otherStore->store_id)->assertUnprocessable();
        $this->getJson('/api/supervisor/worker-incentives?mode=test&section=plans')->assertForbidden();
        for ($i = 0; $i < 31; $i++) $this->personnel(name: 'Search worker '.str_pad((string) $i, 2, '0', STR_PAD_LEFT));
        $this->getJson('/api/supervisor/worker-incentives?mode=test&section=workers')->assertOk()->assertJsonCount(20, 'records.data')->assertJsonPath('records.total', 31);
        $this->getJson('/api/supervisor/worker-incentives?mode=test&section=workers&q=worker%2030')->assertOk()->assertJsonPath('records.total', 1);
        $worker = Worker::firstOrFail();
        $this->signIn($this->foreign)->getJson('/api/supervisor/worker-incentives/workers/'.$worker->worker_id.'?mode=test')->assertNotFound();
        $this->signIn($this->admin)->getJson('/api/admin/worker-incentives/options')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $this->action('plan', ['name' => 'Bad fields', 'rate' => '1.00', 'effective_on' => '2026-10-19', 'actor_id' => $this->admin->id])->assertUnprocessable();
        $this->action('plan', ['name' => 'Bad money', 'rate' => 1.5, 'effective_on' => '2026-10-19'])->assertUnprocessable();
        $this->action('correct_payment', ['id' => 1, 'kind' => 'recover_real_money'])->assertUnprocessable();
    }

    public function test_effective_rates_stale_edits_exhausted_capacity_and_no_cop_test_conversion(): void
    {
        $plan = $this->fund(allocation: '10.01'); $id = $this->digitalOrder(); $w = $this->personnel();
        $this->signIn($this->supervisor)->putJson('/api/supervisor/orders/'.$id.'/worker', ['worker_id' => $w->worker_id])->assertOk();
        $c = DB::table('worker_incentive_commitments')->where('order_id', $id)->firstOrFail();
        $this->signIn($this->admin); $rule = ['id' => $plan, 'expected_version' => 3, 'rate' => '20.00', 'effective_on' => now('Asia/Manila')->addDay()->format('Y-m-d'), 'status' => 'active'];
        $this->action('rules', $rule)->assertOk(); $this->action('rules', $rule)->assertConflict();
        $this->assertSame($c->rule_snapshot, DB::table('worker_incentive_commitments')->where('order_id', $id)->value('rule_snapshot'));
        $other = $this->digitalOrder();
        $this->signIn($this->supervisor)->putJson('/api/supervisor/orders/'.$other.'/worker', ['worker_id' => $this->personnel(name: 'Second worker')->worker_id])->assertOk();
        $this->assertDatabaseHas('worker_incentive_commitments', ['order_id' => $other, 'status' => 'not_included']);
        $this->putJson('/api/supervisor/orders/'.$this->orderId.'/worker', ['worker_id' => $this->personnel(name: 'COP worker')->worker_id])->assertOk();
        $this->assertDatabaseHas('worker_incentive_commitments', ['order_id' => $this->orderId, 'mode' => 'actual', 'status' => 'not_included']);
    }

    public function test_reports_pdf_and_financial_totals_match_scope_and_do_not_leak_private_references(): void
    {
        $this->fund(); $id = $this->digitalOrder(); $w = $this->personnel(); $this->finish($id, $w);
        $filters = ['type' => 'worker_incentives', 'mode' => 'test', 'from' => now('Asia/Manila')->startOfMonth()->format('Y-m-d'), 'until' => now('Asia/Manila')->format('Y-m-d')];
        $report = $this->postJson('/api/reports', $filters)->assertCreated()->assertJsonPath('report.metrics.0.value', 1001)->json('report');
        $pdf = $this->get('/api/reports/'.$report['id'].'/pdf')->assertOk()->assertHeader('Content-Type', 'application/pdf')->assertDontSee('Source receipt private');
        if (getenv('WORKER_INCENTIVE_PDF_QA')) {
            $directory = base_path('../../tmp/worker-incentive-pdf');
            if (!is_dir($directory)) mkdir($directory, 0777, true);
            file_put_contents($directory.'/summary.pdf', $pdf->getContent());
        }
        $this->postJson('/api/reports', $filters + ['store_id' => $this->otherStore->store_id])->assertUnprocessable();
        $this->signIn($this->foreign)->get('/api/reports/'.$report['id'].'/pdf')->assertForbidden();
        $this->signIn($this->admin)->postJson('/api/reports', $filters + ['store_id' => $this->store->store_id])->assertCreated()->assertJsonPath('report.metrics.0.value', 1001);
        $this->postJson('/api/reports', [...$filters, 'store_id' => $this->store->store_id, 'mode' => 'actual'])->assertCreated()->assertJsonPath('report.metrics.0.value', 0);
    }

    public function test_real_cop_cancellation_releases_only_unearned_capacity_once(): void
    {
        $plan = $this->fund('actual'); $id = $this->orderId;
        $this->signIn($this->supervisor)->putJson($this->path('worker'), ['worker_id' => $this->personnel()->worker_id])->assertOk();
        $this->assertSame(8999, app(WorkerIncentives::class)->capacity($plan));
        $this->signIn($this->shopper)->putJson($this->shopperPath('cancellation'), ['reason' => 'Cancel before preparation'])->assertOk();
        $this->putJson($this->shopperPath('cancellation'), ['reason' => 'Repeat'])->assertConflict();
        $this->artisan('worker-incentives:reconcile')->assertSuccessful();
        $this->assertSame(10000, app(WorkerIncentives::class)->capacity($plan));
        $this->assertDatabaseHas('worker_incentive_commitments', ['order_id' => $id, 'status' => 'released']);
        $this->assertSame(1, DB::table('worker_incentive_commitment_events')->where('event', 'released')->count());
        $this->assertDatabaseCount('worker_incentive_earnings', 0);
        $this->assertSame(10000, (int) DB::table('incentive_budgets')->where('mode', 'actual')->value('reserved_centavos'));
    }

    public function test_future_rate_and_inactive_history_multi_order_payment_external_review_conserve_money(): void
    {
        $plan = $this->fund(); $worker = $this->personnel();
        $this->action('rules', ['id' => $plan, 'expected_version' => 3, 'rate' => '20.00', 'effective_on' => now('Asia/Manila')->addDays(7)->format('Y-m-d'), 'status' => 'active'])->assertOk();
        $one = $this->digitalOrder(); $this->finish($one, $worker);
        $two = $this->digitalOrder(); $this->finish($two, $worker);
        $this->assertSame([1001, 1001], DB::table('worker_incentive_commitments')->orderBy('id')->pluck('amount_centavos')->map(fn ($v) => (int) $v)->all());
        $worker->update(['status' => 'inactive']);
        $this->signIn($this->supervisor)->getJson('/api/supervisor/worker-incentives?mode=test&section=workers&worker_status=inactive')->assertOk()->assertJsonPath('records.data.0.orders_contributed', 2)->assertJsonPath('records.data.0.credit_units', 2000);
        $this->signIn($this->admin);
        $payment = $this->action('payment', ['worker_id' => $worker->worker_id, 'earning_ids' => DB::table('worker_incentive_earnings')->pluck('id')->all(), 'paid_on' => now('Asia/Manila')->format('Y-m-d'), 'method' => 'cash', 'reference' => 'TEST two-order external payment', 'already_paid' => true])->assertOk()->assertJsonPath('result.amount_centavos', 2002)->json('result.id');
        $this->assertDatabaseCount('worker_incentive_payment_allocations', 1);
        $this->action('correct_payment', ['id' => $payment, 'kind' => 'review_external_payment'])->assertOk();
        $this->getJson('/api/admin/financial/'.$this->store->store_id.'?mode=test&section=funding')->assertOk()->assertJsonPath('budget.disbursed_centavos', 2002)->assertJsonPath('budget.reserved_centavos', 7998)->assertJsonPath('budget.available_centavos', 0)->assertJsonPath('budget.net_funded_centavos', 10000);
        $this->assertSame(4, DB::table('worker_incentive_payment_items')->whereNotNull('active_earning_id')->count());
        $this->assertSame(7998, app(WorkerIncentives::class)->capacity($plan));
    }
}
