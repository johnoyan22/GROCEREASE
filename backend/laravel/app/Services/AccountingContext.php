<?php

namespace App\Services;

use App\Models\Order;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AccountingContext
{
    public function demo(): bool { return (bool) config('demo.enabled'); }
    public function current(): string { return $this->demo() ? 'demo' : 'operational'; }
    public function mode(): string { return $this->demo() ? 'test' : 'actual'; }

    // Payment provenance remains independent. Nullable legacy orders retain their original partition.
    public function orderMode(Order $order, ?object $payment = null): ?string
    {
        if ($order->accounting_context === 'demo') return 'test';
        if (in_array($order->accounting_context, ['test','actual'], true)) return $order->accounting_context;
        if ($order->payment_method === 'cash_on_pickup') return 'actual';
        return $payment && app(PaymentEvidence::class)->valid($order, $payment) ? app(PaymentEvidence::class)->mode($payment) : null;
    }

    public function financialRequest(Request $request): void
    {
        if (!$this->demo()) return;
        abort_if($request->exists('mode'), 422, 'Accounting context is set by the deployment. Refresh this page.');
        $request->merge(['mode' => $this->mode()]);
    }

    public function legacy(int $store, int $page = 1): array
    {
        // No merge, carry-forward or mutable account selector. Original liabilities remain in their namespace.
        $mode = $this->mode() === 'test' ? 'actual' : 'test';
        return ['label' => 'Earlier accounting records (read only)',
            'budget' => DB::table('incentive_budgets')->where(['store_id'=>$store,'mode'=>$mode])->first(['available_centavos','reserved_centavos','disbursed_centavos']),
            'plans' => DB::table('worker_incentive_plans')->where(['store_id'=>$store,'mode'=>$mode])->orderBy('id')->paginate(20,['id','name','status','version'],'page',$page),
            'earnings_centavos' => (int) DB::table('worker_incentive_earnings')->where(['store_id'=>$store,'mode'=>$mode])->sum('amount_centavos'),
            'worker_records' => app(WorkerIncentiveQueries::class)->recordsQuery($store,$mode,[])->orderByDesc('occurred_at')->orderByDesc('id')->orderBy('type')->paginate(20,['*'],'page',$page),
            'records' => DB::table('financial_audits')->where(['store_id'=>$store,'mode'=>$mode])->orderByDesc('id')->paginate(20,['id','action','entity','reason','created_at'],'page',$page)];
    }
}
