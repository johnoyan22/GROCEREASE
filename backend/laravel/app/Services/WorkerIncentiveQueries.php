<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class WorkerIncentiveQueries
{
    /** UTC timestamps, explicit Manila date; independent of the database/session timezone. */
    private function daySql(): string
    {
        return DB::getDriverName() === 'sqlite' ? "date(e.earned_at, '+8 hours')" : 'DATE(DATE_ADD(e.earned_at, INTERVAL 8 HOUR))';
    }

    public function daily(int $store, string $mode, array $f): array
    {
        $q = $this->period($this->earnings($store, $mode), 'e.earned_at', $f)
            ->join('workers as w', 'w.worker_id', '=', 'e.worker_id')->where('w.store_id', $store);
        if (!empty($f['q'])) $q->where('w.full_name', 'like', '%'.$f['q'].'%');
        if (!empty($f['worker_id'])) $q->where('e.worker_id', $f['worker_id']);
        $day = $this->daySql();
        $grouped = (clone $q)->select('e.store_id', 'e.worker_id', 'w.full_name')->selectRaw($day.' as handover_date')
            ->selectRaw('COUNT(DISTINCT e.order_id) as orders_completed, SUM(e.credit_units) as credit_units, SUM(e.amount_centavos) as earned_centavos, SUM(CASE WHEN i.id IS NULL THEN e.amount_centavos ELSE 0 END) as unpaid_centavos, SUM(CASE WHEN i.id IS NOT NULL THEN e.amount_centavos ELSE 0 END) as paid_centavos, COUNT(*) - COUNT(i.id) as unpaid_entries, COUNT(i.id) as paid_entries')
            ->groupBy('e.store_id', 'e.worker_id', 'w.full_name')->groupByRaw($day);
        $rows = DB::query()->fromSub($grouped, 'days')->select('days.*')->selectRaw("CASE WHEN unpaid_entries = 0 THEN 'Paid' WHEN paid_entries = 0 THEN 'Unpaid' ELSE 'Partially paid' END as settlement_status");
        if (($f['settlement'] ?? 'all') !== 'all') $rows->whereRaw(match ($f['settlement']) {
            'paid' => 'unpaid_entries = 0', 'partial' => 'unpaid_entries > 0 AND paid_entries > 0', default => 'paid_entries = 0',
        });
        // A split order is counted once across the store, even if two daily worker rows participate.
        $orders = (clone $q)->whereIn('e.worker_id', (clone $rows)->select('worker_id')->whereColumn('days.handover_date', DB::raw($day)))->distinct()->count('e.order_id');
        return ['records' => $rows->orderByDesc('handover_date')->orderBy('full_name')->orderBy('worker_id')->paginate(20), 'distinct_orders' => $orders];
    }

    public function allocationRule(int $store, string $mode): array
    {
        $plan = app(WorkerIncentives::class)->selectedPlan($store, $mode);
        $latest = $plan ? DB::table('worker_incentive_rules')->where('plan_id', $plan->id)->orderByDesc('id')->first() : null;
        $effective = $plan ? DB::table('worker_incentive_rules')->where('plan_id', $plan->id)->where('effective_on', '<=', now('Asia/Manila')->format('Y-m-d'))->orderByDesc('effective_on')->orderByDesc('id')->first() : null;
        $capacity = $plan ? app(WorkerIncentives::class)->capacity($plan->id) : 0;
        return ['plan' => $plan, 'latest' => $latest, 'effective' => $effective,
            'available_for_new_orders_centavos' => $plan?->status === 'active' && $effective ? $capacity : 0,
            'available_for_settlement_centavos' => $capacity];
    }

    private function receiptBalances(int $store, string $mode): Builder
    {
        return app(SubscriptionFunding::class)->eligibleReceipts($store, $mode)
            ->join('subscription_bills as b', 'b.id', '=', 'p.bill_id')
            ->select('p.id', 'p.paid_on', 'b.coverage_from', 'b.coverage_until')
            ->selectRaw("CAST(p.amount_centavos AS DECIMAL(20,0)) - COALESCE((SELECT SUM(CASE WHEN m.kind = 'contribution' THEN CAST(m.amount_centavos AS DECIMAL(20,0)) ELSE -CAST(m.amount_centavos AS DECIMAL(20,0)) END) FROM incentive_movements m WHERE m.payment_id = p.id AND m.kind IN ('contribution','contribution_return')), 0) AS available_centavos");

    }

    public function proceedsSummary(int $store, string $mode): array
    {
        $summary = DB::query()->fromSub($this->receiptBalances($store, $mode), 'receipts')
            ->selectRaw('COUNT(*) AS verified_receipt_count, SUM(CASE WHEN available_centavos > 0 THEN available_centavos ELSE 0 END) AS available_centavos')->first();
        return ['verified_receipt_count'=>(int) $summary->verified_receipt_count, 'available_centavos'=>(int) $summary->available_centavos];
    }

    public function subscriptionProceeds(int $store, string $mode): array
    {
        return ['records' => DB::query()->fromSub($this->receiptBalances($store, $mode), 'receipts')->where('available_centavos', '>', 0)
            ->orderByDesc('paid_on')->orderByDesc('id')->paginate(15)];
    }

    public function period(Builder $query, string $column, array $filters): Builder
    {
        if (!empty($filters['from'])) $query->where($column, '>=', CarbonImmutable::parse($filters['from'], 'Asia/Manila')->startOfDay()->utc()->format('Y-m-d H:i:s'));
        if (!empty($filters['until'])) $query->where($column, '<', CarbonImmutable::parse($filters['until'], 'Asia/Manila')->addDay()->startOfDay()->utc()->format('Y-m-d H:i:s'));
        return $query;
    }

    public function earnings(int $store, string $mode): Builder
    {
        return DB::table('worker_incentive_earnings as e')->leftJoin('worker_incentive_payment_items as i', 'i.active_earning_id', '=', 'e.id')
            ->where(['e.store_id' => $store, 'e.mode' => $mode]);
    }

    public function workersQuery(int $store, string $mode, array $f): Builder
    {
        $period = $this->period($this->earnings($store, $mode), 'e.earned_at', $f)->select('e.worker_id')
            ->selectRaw('COUNT(DISTINCT e.order_id) as orders_contributed, SUM(e.credit_units) as credit_units, SUM(e.amount_centavos) as earned_centavos')->groupBy('e.worker_id');
        $balances = $this->earnings($store, $mode)->select('e.worker_id')
            ->selectRaw('SUM(CASE WHEN i.id IS NULL THEN e.amount_centavos ELSE 0 END) as unpaid_centavos, SUM(CASE WHEN i.id IS NOT NULL THEN e.amount_centavos ELSE 0 END) as paid_centavos')->groupBy('e.worker_id');
        $q = DB::table('workers as w')->leftJoinSub($period, 'activity', 'activity.worker_id', '=', 'w.worker_id')
            ->leftJoinSub($balances, 'balance', 'balance.worker_id', '=', 'w.worker_id')->where('w.store_id', $store)
            ->select('w.worker_id', 'w.full_name', 'w.work_type', 'w.status')
            ->selectRaw('COALESCE(activity.orders_contributed,0) as orders_contributed, COALESCE(activity.credit_units,0) as credit_units, COALESCE(activity.earned_centavos,0) as earned_centavos, COALESCE(balance.unpaid_centavos,0) as unpaid_centavos, COALESCE(balance.paid_centavos,0) as paid_centavos');
        if (!empty($f['q'])) $q->where('w.full_name', 'like', '%'.$f['q'].'%');
        if (!empty($f['worker_id'])) $q->where('w.worker_id', $f['worker_id']);
        if (($f['worker_status'] ?? 'all') !== 'all') $q->where('w.status', $f['worker_status']);
        if (($f['settlement'] ?? 'all') === 'unpaid') $q->whereRaw('COALESCE(balance.unpaid_centavos,0) > 0');
        if (($f['settlement'] ?? 'all') === 'paid') $q->whereRaw('COALESCE(balance.paid_centavos,0) > 0');
        return $q;
    }

    public function summary(int $store, string $mode, array $f): array
    {
        $workers = $this->workersQuery($store, $mode, $f);
        $totals = DB::query()->fromSub(clone $workers, 'scope')->selectRaw('COALESCE(SUM(earned_centavos),0) as earned_centavos, COALESCE(SUM(unpaid_centavos),0) as unpaid_centavos, COALESCE(SUM(paid_centavos),0) as paid_centavos, COALESCE(SUM(credit_units),0) as credit_units')->first();
        $ids = (clone $workers)->select('w.worker_id');
        $orders = $this->period($this->earnings($store, $mode), 'e.earned_at', $f)->whereIn('e.worker_id', $ids)->distinct()->count('e.order_id');
        return ['earned_centavos' => (int) $totals->earned_centavos, 'unpaid_centavos' => (int) $totals->unpaid_centavos,
            'paid_centavos' => (int) $totals->paid_centavos, 'credit_units' => (int) $totals->credit_units, 'distinct_orders' => $orders,
            'labels' => ['earned' => 'Earned in selected period', 'unpaid' => 'Current unpaid balance', 'paid' => 'Current net recorded paid']];
    }

    public function workers(int $store, string $mode, array $f): array
    {
        return ['records' => $this->workersQuery($store, $mode, $f)->orderBy('w.full_name')->orderBy('w.worker_id')->paginate(20), 'summary' => $this->summary($store, $mode, $f)];
    }

    public function worker(int $store, string $mode, int $worker, array $f): array
    {
        $row = $this->workersQuery($store, $mode, ['worker_id' => $worker] + $f)->first() ?? abort(404);
        $q = $this->period($this->earnings($store, $mode), 'e.earned_at', $f)->where('e.worker_id', $worker)
            ->join('worker_incentive_commitments as c', 'c.id', '=', 'e.commitment_id')->join('worker_incentive_rules as r', 'r.id', '=', 'c.rule_id')
            ->select('e.id', 'e.order_id', 'e.role', 'e.credit_units', 'e.amount_centavos', 'e.earned_at', 'i.payment_id', 'r.version as rule_version');
        if (($f['settlement'] ?? 'all') === 'unpaid') $q->whereNull('i.id');
        if (($f['settlement'] ?? 'all') === 'paid') $q->whereNotNull('i.id');
        $records = $q->orderByDesc('e.id')->paginate(15);
        $records->getCollection()->transform(function ($e) { $e->order_reference = OrderReference::format($e->order_id); return $e; });
        $settlements = DB::table('worker_incentive_payments as p')
            ->leftJoin('worker_incentive_payment_corrections as c', 'c.payment_id', '=', 'p.id')
            ->where(['p.store_id' => $store, 'p.mode' => $mode, 'p.worker_id' => $worker])
            ->whereExists(function ($query) use ($f) {
                $query->selectRaw('1')->from('worker_incentive_payment_items as i')
                    ->join('worker_incentive_earnings as e', 'e.id', '=', 'i.earning_id')->whereColumn('i.payment_id', 'p.id');
                $this->period($query, 'e.earned_at', $f);
            })->select('p.id', 'p.paid_on', 'p.method', 'p.amount_centavos', 'c.kind as correction')
            ->orderByDesc('p.paid_on')->orderByDesc('p.id')->paginate(15, ['*'], 'payment_page');
        return ['worker' => $row, 'records' => $records, 'settlements' => $settlements];
    }

    public function budget(int $store, string $mode): array
    {
        $b = DB::table('incentive_budgets')->where(['store_id' => $store, 'mode' => $mode])->first();
        $available = (int) ($b?->available_centavos ?? 0); $reserved = (int) ($b?->reserved_centavos ?? 0); $paid = (int) ($b?->disbursed_centavos ?? 0);
        return ['available_centavos' => $available, 'reserved_centavos' => $reserved, 'disbursed_centavos' => $paid, 'net_funded_centavos' => $available + $reserved + $paid];
    }

    public function plans(int $store, string $mode, array $f): array
    {
        $q = DB::table('worker_incentive_plans as p')->where(['p.store_id' => $store, 'p.mode' => $mode])->select('p.*');
        if (!empty($f['q'])) $q->where('p.name', 'like', '%'.$f['q'].'%');
        if (in_array($f['status'] ?? '', ['active', 'inactive', 'closed'], true)) $q->where('p.status', $f['status']);
        foreach (['rate_centavos', 'effective_on', 'version', 'equivalent_credits'] as $column) $q->selectSub(DB::table('worker_incentive_rules as r')->whereColumn('r.plan_id', 'p.id')->orderByDesc('r.id')->select($column)->limit(1), 'latest_'.$column);
        $q->selectSub(DB::table('worker_incentive_rules as r')->whereColumn('r.plan_id', 'p.id')->where('r.effective_on', '<=', now('Asia/Manila')->format('Y-m-d'))->orderByDesc('effective_on')->orderByDesc('id')->select('rate_centavos')->limit(1), 'current_rate_centavos');
        $records = $q->orderByDesc('p.id')->paginate(15);
        $ids = $records->getCollection()->pluck('id');
        $allocations = DB::table('worker_incentive_allocations')->whereIn('plan_id', $ids)->select('plan_id')->selectRaw('SUM(amount_centavos) as total')->groupBy('plan_id')->pluck('total', 'plan_id');
        $returns = DB::table('incentive_reservation_entries as e')->join('worker_incentive_allocations as a', 'a.reservation_id', '=', 'e.reservation_id')->whereIn('a.plan_id', $ids)->where('e.kind', 'plan_release')->select('a.plan_id')->selectRaw('SUM(e.amount_centavos) as total')->groupBy('a.plan_id')->pluck('total', 'plan_id');
        $commitments = DB::table('worker_incentive_commitments')->whereIn('plan_id', $ids)->where('requires_funding', true)->whereIn('status', ['committed', 'earned'])->select('plan_id', 'status')->selectRaw('SUM(amount_centavos) as total')->groupBy('plan_id', 'status')->get()->groupBy('plan_id');
        $earnings = $this->earnings($store, $mode)->join('worker_incentive_commitments as c', 'c.id', '=', 'e.commitment_id')->whereIn('c.plan_id', $ids)->select('c.plan_id')
            ->selectRaw('SUM(e.amount_centavos) as earned, SUM(CASE WHEN i.id IS NULL THEN e.amount_centavos ELSE 0 END) as unpaid')->groupBy('c.plan_id')->get()->keyBy('plan_id');
        foreach ($records as $p) {
            $groups = $commitments[$p->id] ?? collect();
            $p->allocated_centavos = (int) ($allocations[$p->id] ?? 0) - (int) ($returns[$p->id] ?? 0);
            $p->committed_centavos = (int) ($groups->firstWhere('status', 'committed')->total ?? 0);
            $p->earned_centavos = (int) ($earnings[$p->id]->earned ?? 0); $p->unpaid_centavos = (int) ($earnings[$p->id]->unpaid ?? 0);
            $p->capacity_centavos = app(WorkerIncentives::class)->capacity($p->id);
        }
        return ['records' => $records, 'budget' => $this->budget($store, $mode)];
    }

    public function recordsQuery(int $store, string $mode, array $f): Builder
    {
        $c = DB::table('worker_incentive_commitments as c')->join('orders as o', 'o.order_id', '=', 'c.order_id')->leftJoin('worker_incentive_outbox as b', 'b.commitment_id', '=', 'c.id')
            ->where(['c.store_id' => $store, 'c.mode' => $mode])->selectRaw("'commitment' as type, c.id, c.order_id, NULL as worker_id, NULL as worker_name, NULL as role, 0 as credit_units, c.amount_centavos, CASE WHEN (b.last_error IS NOT NULL AND b.status = 'pending') OR (c.status = 'earned' AND o.refund_status NOT IN ('none','not_required')) THEN 'requires_review' ELSE c.status END as status, c.created_at as occurred_at");
        if (!empty($f['worker_id'])) $c->whereExists(fn ($q) => $q->selectRaw('1')->from('worker_assignments as a')->whereColumn('a.order_id', 'c.order_id')->where('a.worker_id', $f['worker_id']));
        $e = $this->earnings($store, $mode)->join('workers as w', 'w.worker_id', '=', 'e.worker_id')->join('orders as o', 'o.order_id', '=', 'e.order_id')
            ->selectRaw("'earning' as type, e.id, e.order_id, e.worker_id, w.full_name as worker_name, e.role, e.credit_units, e.amount_centavos, CASE WHEN o.refund_status NOT IN ('none','not_required') THEN 'requires_review' WHEN i.id IS NULL THEN 'earned_unpaid' ELSE 'earned_paid' END as status, e.earned_at as occurred_at");
        $p = DB::table('worker_incentive_payments as p')->join('workers as w', 'w.worker_id', '=', 'p.worker_id')->leftJoin('worker_incentive_payment_corrections as c', 'c.payment_id', '=', 'p.id')
            ->where(['p.store_id' => $store, 'p.mode' => $mode])->selectRaw("'payment' as type, p.id, NULL as order_id, p.worker_id, w.full_name as worker_name, NULL as role, 0 as credit_units, p.amount_centavos, CASE WHEN c.kind = 'record_error_no_payment' THEN 'corrected' WHEN c.id IS NOT NULL THEN 'requires_review' ELSE 'payment_recorded' END as status, p.created_at as occurred_at");
        if (!empty($f['worker_id'])) { $e->where('e.worker_id', $f['worker_id']); $p->where('p.worker_id', $f['worker_id']); }
        $type = $f['type'] ?? 'all';
        $parts = $type === 'all' ? [$c, $e, $p] : [match ($type) { 'commitment' => $c, 'earning' => $e, 'payment' => $p }];
        $union = array_shift($parts); foreach ($parts as $part) $union->unionAll($part);
        $q = DB::query()->fromSub($union, 'records'); $this->period($q, 'occurred_at', $f);
        if (($f['status'] ?? 'all') !== 'all') $q->where('status', $f['status']);
        if (!empty($f['q'])) {
            $q->where(function ($q) use ($f) { $q->where('worker_name', 'like', '%'.$f['q'].'%');
                if (preg_match('/(?:GE-ORD-)?0*([1-9][0-9]*)$/i', $f['q'], $m)) $q->orWhere('order_id', (int) $m[1]);
            });
        }
        return $q;
    }

    public function records(int $store, string $mode, array $f): array
    {
        $records = $this->recordsQuery($store, $mode, $f)->orderByDesc('occurred_at')->orderByDesc('id')->orderBy('type')->paginate(20);
        $records->getCollection()->transform(function ($r) { $r->reference = $r->type === 'payment' ? 'WIP-'.str_pad((string) $r->id, 8, '0', STR_PAD_LEFT) : OrderReference::format($r->order_id); return $r; });
        return ['records' => $records, 'summary' => $this->summary($store, $mode, array_diff_key($f, array_flip(['q', 'status', 'type'])))];
    }
}
