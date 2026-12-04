<?php

namespace App\Services\Reports;

use App\Models\Store;
use App\Models\User;
use App\Services\StoreStaffAccess;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ReportAccess
{
    private const STORE_FILTER_TYPES = ['financial', 'subscriptions', 'worker_incentives', 'cop'];

    public const TYPES = [
        'current_stock' => ['Current Stock Summary', false, ['inventory_worker', 'supervisor']],
        'batches' => ['Batches and Expiry', false, ['inventory_worker', 'supervisor']],
        'stock_changes' => ['Stock Requests and Changes', true, ['inventory_worker', 'supervisor']],
        'availability' => ['Availability Activity', true, ['inventory_worker', 'supervisor']],
        'payments' => ['Payments and Pickup Summary', true, ['supervisor']],
        'daily_sales' => ['Sales', true, ['supervisor']],
        'tax_sales' => ['Tax Reference Summary', true, ['supervisor']],
        'order_operations' => ['Order Operations Summary', true, ['supervisor']],
        'financial' => ['Platform Financial Report', true, ['admin']],
        'subscriptions' => ['Subscription Report', true, ['admin']],
        'registered_stores' => ['Registered Stores', false, ['admin']],
        'user_accounts' => ['User Accounts', true, ['admin']],
        'worker_incentives' => ['Worker Incentive Summary', true, ['admin', 'supervisor']],
        'cop' => ['COP Summary', true, ['admin']],
    ];

    public static function snapshotRoles(string $type): array
    {
        // Retired report types remain readable until their existing snapshots expire.
        return $type === 'top_products' ? ['supervisor'] : (self::TYPES[$type][2] ?? []);
    }

    // All callers run in a transaction. Re-resolve current account and placement each time.
    public function context(Request $request): array
    {
        $user = User::with(['role', 'profile'])->whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
        $role = $user->role?->slug;
        abort_unless($user->account_status === 'active' && in_array($role, ['admin', 'supervisor', 'inventory_worker'], true), 403);
        $store = $role === 'admin' ? null : app(StoreStaffAccess::class)->resolve($user, [$role])['store'];
        return ['user' => $user, 'role' => $role, 'store_id' => $store?->store_id, 'store' => $store,
            'session' => hash('sha256', app('session')->driver()->getId())];
    }

    public function options(array $context): array
    {
        $today = CarbonImmutable::now('Asia/Manila');
        $types = [];
        foreach (self::TYPES as $id => [$label, $period, $roles]) {
            if (!in_array($context['role'], $roles, true)) continue;
            $type = ['id' => $id, 'label' => $label, 'period' => $period];
            if ($context['role'] === 'admin') {
                $type['store_scope'] = $id === 'worker_incentives' ? 'required' : (in_array($id, self::STORE_FILTER_TYPES, true) ? 'optional' : 'platform');
            }
            $types[] = $type;
        }
        return ['types' => $types, 'from' => $today->startOfMonth()->format('Y-m-d'), 'until' => $today->format('Y-m-d'),
            'accounting_mode' => app(\App\Services\AccountingContext::class)->mode(),
            'accounting_context' => app(\App\Services\AccountingContext::class)->current(),
            'store' => $context['store']?->only(['store_id', 'store_name']),
            'stores' => $context['role'] === 'admin' ? Store::orderBy('store_name')->get(['store_id', 'store_name'])->toArray() : []];
    }

    public function filters(Request $request, array $context): array
    {
        if (app(\App\Services\AccountingContext::class)->demo()) {
            abort_if($request->exists('mode'), 422, 'Accounting context is configured by the deployment.');
        }
        abort_if(array_diff(array_keys($request->all()), ['type', 'from', 'until', 'store_id', 'search', 'status', 'mode', 'worker_id', 'worker_status', 'settlement', 'include_profit', 'account_role']), 422, 'Unexpected report filters.');
        $input = $request->validate([
            'type' => ['required', Rule::in(array_keys(self::TYPES))],
            'store_id' => $context['role'] === 'admin' ? ['nullable', 'integer', 'exists:stores,store_id'] : ['prohibited'],
            'from' => ['sometimes', 'date_format:Y-m-d'], 'until' => ['sometimes', 'date_format:Y-m-d'],
            'search' => ['sometimes', 'nullable', 'string', 'max:100'], 'status' => ['sometimes', 'string', 'max:30'],
            'mode' => ['sometimes', Rule::in(['all', 'actual', 'test', 'legacy'])],
            'worker_id' => ['sometimes', 'integer', 'min:1'],
            'worker_status' => ['sometimes', Rule::in(['all', 'active', 'inactive'])], 'settlement' => ['sometimes', Rule::in(['all', 'unpaid', 'paid'])],
            'include_profit' => ['sometimes', 'boolean'],
            'account_role' => ['sometimes', Rule::in(['all', 'admin', 'supervisor', 'inventory_worker', 'shopper'])],
        ]);
        [$label, $period, $roles] = self::TYPES[$input['type']];
        abort_unless(in_array($context['role'], $roles, true), 403, 'This report is not available to your role.');
        if (!$period) abort_if(isset($input['from']) || isset($input['until']), 422, 'Current snapshots do not accept historical dates.');
        $storeScoped = in_array($input['type'], self::STORE_FILTER_TYPES, true);
        abort_if(isset($input['store_id']) && !$storeScoped, 422, 'Store selection is not applicable to this report.');
        $today = CarbonImmutable::now('Asia/Manila');
        $filters = ['type' => $input['type'], 'store_id' => $context['role'] === 'admin' ? ($input['store_id'] ?? null) : $context['store_id']];
        if ($period) {
            $from = CarbonImmutable::parse($input['from'] ?? $today->startOfMonth()->format('Y-m-d'), 'Asia/Manila')->startOfDay();
            $until = CarbonImmutable::parse($input['until'] ?? $today->format('Y-m-d'), 'Asia/Manila')->startOfDay();
            abort_if($until < $from, 422, 'The end date must be on or after the start date.');
            abort_if($from->diffInDays($until) >= 93, 422, 'Narrow the reporting period to 93 days or less.');
            $filters += ['from' => $from->format('Y-m-d'), 'until' => $until->format('Y-m-d')];
        }
        $inventory = in_array($input['type'], ['current_stock', 'batches', 'stock_changes', 'availability'], true);
        $searchable = [...($inventory ? ['current_stock', 'batches', 'stock_changes', 'availability'] : []),
            'worker_incentives', 'subscriptions', 'registered_stores', 'user_accounts'];
        abort_if(isset($input['search']) && !in_array($input['type'], $searchable, true), 422, 'Search is not applicable to this report.');
        if (in_array($input['type'], $searchable, true)) $filters['search'] = trim($input['search'] ?? '');
        abort_if(isset($input['worker_id']) && $input['type'] !== 'worker_incentives', 422, 'Worker selection applies only to the incentive summary.');
        abort_if((isset($input['worker_status']) || isset($input['settlement'])) && $input['type'] !== 'worker_incentives', 422, 'Worker filters apply only to the incentive summary.');
        if ($input['type'] === 'worker_incentives') {
            abort_unless($filters['store_id'], 422, 'Select a store for the Worker Incentive Summary.');
            $filters['search'] = trim($input['search'] ?? '');
            $filters['worker_status'] = $input['worker_status'] ?? 'all'; $filters['settlement'] = $input['settlement'] ?? 'all';
            if (isset($input['worker_id'])) {
                abort_unless(\App\Models\Worker::where(['worker_id' => $input['worker_id'], 'store_id' => $filters['store_id']])->exists(), 404);
                $filters['worker_id'] = (int) $input['worker_id'];
            }
        }
        abort_if(isset($input['mode']) && !in_array($input['type'], ['payments', 'daily_sales', 'financial', 'subscriptions', 'worker_incentives'], true), 422, 'Mode is not applicable to this report.');
        if ($input['type'] === 'daily_sales') {
            $filters['mode'] = $input['mode'] ?? 'all';
            $filters['include_profit'] = $request->boolean('include_profit');
        }
        abort_if(array_key_exists('include_profit', $input) && $input['type'] !== 'daily_sales', 422, 'Cost/profit view applies only to Daily Sales.');
        if (in_array($input['type'], ['financial', 'subscriptions', 'worker_incentives'], true)) {
            abort_if(isset($input['mode']) && !in_array($input['mode'], ['actual', 'test'], true), 422, 'Select Actual or Test for financial reports.');
            $filters['mode'] = $input['mode'] ?? app(\App\Services\AccountingContext::class)->mode();
        }
        if ($input['type'] === 'payments') $filters['mode'] = $input['mode'] ?? 'all';
        if (app(\App\Services\AccountingContext::class)->demo() && in_array($input['type'], ['financial', 'subscriptions', 'worker_incentives'], true)) $filters['mode'] = app(\App\Services\AccountingContext::class)->mode();
        $statuses = match ($input['type']) {
            'batches' => ['all', 'active', 'expired', 'depleted', 'on_hold', 'inactive', 'expiring_30'],
            'stock_changes' => ['all', 'approved', 'pending', 'rejected'],
            'subscriptions' => ['all', 'paid', 'partial', 'pending', 'overdue', 'voided'],
            'registered_stores' => ['all', 'active', 'inactive'],
            'user_accounts' => ['all', 'active', 'inactive'],
            default => ['all'],
        };
        abort_if(isset($input['status']) && count($statuses) === 1, 422, 'This status filter is not applicable.');
        abort_if(isset($input['status']) && !in_array($input['status'], $statuses, true), 422, 'This status filter is not applicable.');
        if (count($statuses) > 1) $filters['status'] = $input['status'] ?? 'all';
        abort_if(isset($input['account_role']) && $input['type'] !== 'user_accounts', 422, 'Account role applies only to the User Accounts report.');
        if ($input['type'] === 'user_accounts') $filters['account_role'] = $input['account_role'] ?? 'all';
        return $filters;
    }
}
