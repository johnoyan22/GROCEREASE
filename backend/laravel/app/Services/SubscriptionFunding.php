<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Ramsey\Uuid\Uuid;

/** Called inside FinancialLedger's actor/store lock and idempotent transaction. */
class SubscriptionFunding
{
    public function save(int $actor, int $store, string $mode, string $action, string $key, array $in): array
    {
        $ledger = app(FinancialLedger::class); $incentives = app(WorkerIncentives::class);
        $childKey = fn ($step) => Uuid::uuid5($key, $step)->toString();
        $post = fn ($kind, $fields) => $ledger->execute($actor, $store, $mode, $kind, $childKey($kind), $fields + ['reason' => $in['reason']]);
        if ($action === 'paid_subscription') {
            $bill = isset($in['id']) ? DB::table('subscription_bills')->where(['id' => $in['id'], 'store_id' => $store, 'mode' => $mode])->lockForUpdate()->first() : null;
            if (isset($in['id'])) abort_unless($bill, 404);
            if (!$bill) {
                $result = $post('bill', ['expected_version' => $in['expected_version'], 'coverage_from' => $in['coverage_from'], 'due_on' => $in['due_on']]);
                $bill = DB::table('subscription_bills')->find($result['id']);
            }
            $receipt = $post('payment', ['id' => $bill->id, 'amount' => $in['amount'], 'paid_on' => $in['paid_on'], 'method' => $in['method'], 'evidence' => $in['evidence']]);
            $post('verify', ['id' => $receipt['id'], 'expected_version' => 1]);
            $paymentId = $receipt['id'];
        } else $paymentId = $in['id'];

        $amount = FinancialMoney::parse($in['allocation'], 'allocation', true);
        abort_if($action === 'allocate_receipt' && $amount === 0, 422, 'Enter a positive allocation.');
        $plan = $incentives->selectedPlan($store, $mode);
        // Zero allocations need no rule and never change an existing rule implicitly.
        if ($amount && !$plan) {
            if ($in['funding_only_plan'] ?? false) {
                DB::table('worker_incentive_plans')->insert(['store_id' => $store, 'mode' => $mode,
                    'name' => 'Store worker incentives', 'status' => 'inactive', 'created_by_user_id' => $actor,
                    'created_at' => now(), 'updated_at' => now()]);
            } else {
                abort_unless(!empty($in['rate']), 422, 'Set the initial amount per credit before allocating funds.');
                $incentives->execute($actor, $store, $mode, 'configure', $childKey('initial_rule'), [
                    'rate' => $in['rate'], 'effective_on' => now('Asia/Manila')->format('Y-m-d'), 'expected_version' => 0, 'reason' => $in['reason'],
                ]);
            }
            $plan = $incentives->selectedPlan($store, $mode);
        }
        if ($amount) {
            $post('contribute', ['id' => $paymentId, 'amount' => $in['allocation']]);
            $incentives->execute($actor, $store, $mode, 'allocate', $childKey('plan_allocation'), [
                'id' => $plan->id, 'expected_version' => (int)$plan->version, 'amount' => $in['allocation'], 'reason' => $in['reason'],
            ]);
            $plan = $incentives->selectedPlan($store, $mode);
            $rule = DB::table('worker_incentive_rules')->where('plan_id', $plan->id)->where('effective_on', '<=', now('Asia/Manila')->format('Y-m-d'))->orderByDesc('effective_on')->orderByDesc('id')->first();
            // A funded rule scheduled for a future day becomes usable on that day without another Admin save.
            $rule ??= DB::table('worker_incentive_rules')->where('plan_id', $plan->id)->where('effective_on', '>', now('Asia/Manila')->format('Y-m-d'))->orderBy('effective_on')->orderByDesc('id')->first();
            if ($plan->status !== 'active' && $rule && $rule->equivalent_credits === null && $incentives->capacity($plan->id) >= (int)$rule->rate_centavos) {
                $incentives->execute($actor, $store, $mode, 'rules', $childKey('activate'), ['id' => $plan->id, 'expected_version' => (int)$plan->version,
                    'rate' => number_format($rule->rate_centavos / 100, 2, '.', ''), 'effective_on' => $rule->effective_on, 'status' => 'active', 'reason' => $in['reason']]);
            }
        }
        return ['id' => $paymentId, 'bill_id' => $bill->id ?? null, 'allocation_centavos' => $amount, 'plan_id' => $plan?->id, 'status' => 'verified'];
    }
}
