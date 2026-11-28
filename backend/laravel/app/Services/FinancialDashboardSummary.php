<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

/** Read-only ledger figures. Reserved funding already includes earned-unpaid obligations. */
class FinancialDashboardSummary
{
    public function read(): array
    {
        $mode = app(AccountingContext::class)->mode();
        $receipts = DB::table('subscription_payments as p')
            ->where('p.mode', $mode)->whereNotNull('p.active_bill_key')
            ->whereExists(fn ($q) => $q->selectRaw('1')->from('subscription_payment_verifications as v')->whereColumn('v.payment_id', 'p.id'));
        $verified = (int) $receipts->sum('p.amount_centavos');
        $movements = DB::table('incentive_movements as m')->join('incentive_budgets as b', 'b.id', '=', 'm.budget_id')->where('b.mode', $mode);
        $contributed = (int) (clone $movements)->where('m.kind', 'contribution')->sum('m.amount_centavos')
            - (int) (clone $movements)->where('m.kind', 'contribution_return')->sum('m.amount_centavos');
        $budget = DB::table('incentive_budgets')->where('mode', $mode)->selectRaw('COALESCE(SUM(available_centavos),0) as available, COALESCE(SUM(reserved_centavos),0) as reserved, COALESCE(SUM(disbursed_centavos),0) as paid')->first();
        $earned = $unpaid = $paid = $feesEnabled = 0;
        $stores = DB::table('stores')->orderBy('store_id')->pluck('store_id');
        foreach ($stores as $id) {
            $summary = app(WorkerIncentiveQueries::class)->summary((int) $id, $mode, []);
            $earned += $summary['earned_centavos']; $unpaid += $summary['unpaid_centavos']; $paid += $summary['paid_centavos'];
            $feesEnabled += (int) app(FinancialPolicy::class)->current((int) $id)['fee_enabled'];
        }

        return ['accounting_context' => app(AccountingContext::class)->current(),
            'subscription_revenue_centavos' => $verified, 'unallocated_subscription_centavos' => $verified - $contributed,
            'incentive_available_centavos' => (int) $budget->available, 'incentive_reserved_centavos' => (int) $budget->reserved,
            'incentive_disbursed_centavos' => (int) $budget->paid, 'incentive_contributions_centavos' => $contributed,
            'incentive_earned_centavos' => $earned, 'incentive_unpaid_centavos' => $unpaid, 'incentive_recorded_payouts_centavos' => $paid,
            'active_incentive_plans' => DB::table('worker_incentive_plans')->where(['mode' => $mode, 'status' => 'active'])->count(),
            'service_fee_enabled_stores' => $feesEnabled, 'financial_store_count' => $stores->count(),
            'financial_basis' => 'Subscription figures include verified, unreversed receipts across all stores. Incentive figures show current funding; unpaid rewards are already included in reserved funding. Unallocated receipts are not profit. Service charges are shown separately for today.'];
    }
}
