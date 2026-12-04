<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\StoreInventory;
use App\Models\User;
use App\Services\PaymentEvidence;
use App\Services\LowStockMonitor;
use App\Services\Reports\CompletedPurchases;
use App\Services\Reports\DailySales;
use App\Services\Reports\TopProducts;
use App\Services\StoreStaffAccess;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class DashboardController extends Controller
{
    public function summary(Request $request, StoreStaffAccess $access): JsonResponse
    {
        $request->validate(['store_id' => ['prohibited'], 'shopper_user_id' => ['prohibited'], 'user_id' => ['prohibited']]);
        return DB::transaction(function () use ($request, $access) {
            $role = $request->user()->role?->slug;
            $start = CarbonImmutable::now('Asia/Manila')->startOfDay()->utc();
            $end = $start->addDay();
            $base = ['role' => $role, 'server_time' => now()->toIso8601String(), 'timezone' => 'Asia/Manila',
                'reporting_period' => ['start' => $start->toIso8601String(), 'end_exclusive' => $end->toIso8601String()]];
            foreach (['orders', 'order_items', 'order_notifications', 'store_inventory', 'stock_adjustments', 'stock_receipts', 'cop_strikes', 'order_payments'] as $table) {
                abort_unless(Schema::hasTable($table), 503, 'Dashboard data is awaiting database setup.');
            }
            if ($role === 'shopper') {
                abort_unless($request->user()->hasVerifiedEmail(), 403, 'Verify your email first.');
                $active = Order::active()->where('shopper_user_id', $request->user()->id);
                $recent = (clone $active)->orderByDesc('order_id')->limit(5)->get();
                return response()->json([...$base, 'active_orders' => $active->count(),
                    'recent_active_orders' => $recent->map(fn ($order) => [
                        ...$order->only(['order_id', 'store_id', 'store_name', 'status', 'payment_status', 'payment_method', 'total_centavos', 'pickup_window_start_at', 'pickup_window_end_at', 'claim_status', 'reservation_status', 'pickup_schedule_review_required']),
                        'order_reference' => \App\Services\OrderReference::format($order->order_id),
                        'store_logo_url' => \App\Models\Store::find($order->store_id)?->logo_url,
                        'item_quantity' => (int) $order->items()->sum('quantity'),
                    ]),
                    'unread_notifications' => DB::table('order_notifications')->where('user_id', $request->user()->id)->whereNull('read_at')->count()]);
            }
            if ($role === 'admin') return response()->json([...$base, ...$this->admin($start, $end)]);

            $context = $access->resolve($request->user(), ['inventory_worker', 'supervisor']);
            $storeId = $context['store']->store_id;
            $inventory = StoreInventory::forStore($storeId)->with('product')->get();
            $active = $inventory->where('status', 'active');
            $orders = Order::active()->where('store_id', $storeId);
            $busy = DB::table('workers')->where('workers.store_id', $storeId)->where('workers.status', 'active')
                ->whereExists(fn ($q) => $q->selectRaw('1')->from('active_worker_assignments')->whereColumn('active_worker_assignments.worker_id', 'workers.worker_id'));
            $adjustments = DB::table('stock_adjustments')->where('store_id', $storeId);
            $pendingCorrections = (clone $adjustments)->where('status', 'pending')->count();
            $pendingReceipts = DB::table('stock_receipts')->where('store_id', $storeId)->where('status', 'pending')->count();
            $queues = app(\App\Services\SupervisorOrderQueue::class);
            return response()->json([...$base,
                'store' => $context['store']->only(['store_id', 'store_name', 'logo_url', 'address']),
                'active_orders' => (clone $orders)->count(), 'waiting_orders' => (clone $orders)->where('status', 'waiting')->count(),
                'preparing_orders' => (clone $orders)->where('status', 'preparing')->count(),
                'ready_orders' => $role === 'supervisor' ? $queues->filter(Order::where('store_id',$storeId),'ready')->count() : (clone $orders)->where('status','ready_for_pickup')->count(),
                'schedule_reviews' => $queues->filter(Order::where('store_id',$storeId),'schedule_reviews')->count(),
                'busy_workers' => (clone $busy)->count(),
                'available_workers' => DB::table('workers')->where('store_id', $storeId)->where('status', 'active')->count() - (clone $busy)->count(),
                'products_managed' => $active->count(), 'inventory_records' => $inventory->count(),
                'physical_units' => (int) $inventory->sum('hard_stock_qty'), 'reserved_units' => (int) $inventory->sum('soft_stock_qty'),
                'available_units' => (int) $inventory->sum(fn ($row) => $row->availableStock()),
                'low_stock_products' => $active->filter(fn ($row) => $row->isLowStock())->count(),
                'stock_statuses' => [
                    'in_stock' => $active->filter(fn ($row) => $row->availableStock() > 0 && !$row->isLowStock())->count(),
                    'low_stock' => $active->filter(fn ($row) => $row->isLowStock())->count(),
                    'out_of_stock' => $active->filter(fn ($row) => $row->availableStock() === 0 && !$row->isLowStock())->count(),
                    'inactive' => $inventory->where('status', 'inactive')->count(),
                ],
                'pending_stock_approvals' => $pendingCorrections + $pendingReceipts,
                'pending_stock_additions' => $pendingReceipts, 'pending_stock_corrections' => $pendingCorrections,
                'stock_updates_today' => (clone $adjustments)->where('status', 'approved')->where('decided_at', '>=', $start)->where('decided_at', '<', $end)->count(),
                'recent_adjustments' => (clone $adjustments)->orderByDesc('updated_at')->orderByDesc('id')->limit(5)->get(['id', 'store_inventory_id', 'status', 'reason', 'updated_at']),
                'recent_reports' => DB::table('low_stock_reports')->where('store_id', $storeId)->orderByDesc('id')->limit(5)->get(['id', 'store_inventory_id', 'note', 'created_at']),
                'recent_activity' => DB::table('inventory_availability_logs')->where('store_id', $storeId)->orderByDesc('id')->limit(5)->get(['id', 'store_inventory_id', 'previous_status', 'new_status', 'created_at']),
                ...($role === 'supervisor' ? $this->supervisor($storeId, $start) : []),
            ]);
        }, 3)->header('Cache-Control', 'no-store');
    }

    private function supervisor(int $storeId, CarbonImmutable $start): array
    {
        $lowStock = LowStockMonitor::lowQuery(StoreInventory::forStore($storeId)
            ->whereHas('product', fn ($query) => $query->forStore($storeId)))
            ->with('product')->orderBy('hard_stock_qty')->orderBy('store_inventory_id')->limit(3)->get();

        $sales = ['available' => false, 'completed_today' => null, 'sales_today_centavos' => null, 'days' => null];
        $topProducts = ['available' => false, 'rows' => null];
        $today = $start->setTimezone('Asia/Manila');
        $from = $today->subDays(6);
        $source = null;
        try {
            $source = app(CompletedPurchases::class)->load([
                'from' => $from->format('Y-m-d'), 'until' => $today->format('Y-m-d'),
                'store_id' => $storeId, 'mode' => 'all',
            ]);
        } catch (\Throwable $error) {
            report($error);
        }

        if ($source !== null) {
            $sales = $this->supervisorSales($source, $from, $today, $sales);
            try {
                $topProducts = ['available' => true, 'rows' => app(TopProducts::class)->rank($source['rows'])];
            } catch (\Throwable $error) {
                report($error);
            }
        }

        return ['sales' => $sales, 'top_products' => $topProducts, 'low_stock_preview' => $lowStock->map(fn ($item) => [
            'store_inventory_id' => $item->store_inventory_id, 'product_name' => $item->product->product_name,
            'physical_quantity' => $item->hard_stock_qty, 'reorder_level' => $item->low_stock_threshold,
            'selling_unit' => $item->product->selling_unit,
        ])];
    }

    private function supervisorSales(array $source, CarbonImmutable $from, CarbonImmutable $today, array $unavailable): array
    {
        try {
            $report = app(DailySales::class)->fromPurchases($source);
            $rows = collect($report['sections'][0]['rows'])->keyBy('date');
            $days = [];
            for ($date = $from; $date->lte($today); $date = $date->addDay()) {
                $day = $date->format('Y-m-d');
                $row = $rows->get($day);
                $days[] = ['date' => $day, 'completed_orders' => (int) ($row['orders'] ?? 0),
                    'sales_centavos' => (int) ($row['merchandise'] ?? 0)];
            }
            $last = $days[6];
            return ['available' => true, 'completed_today' => $last['completed_orders'],
                'sales_today_centavos' => $last['sales_centavos'], 'days' => $days];
        } catch (\Throwable $error) {
            // A failed sales read must never turn into zero sales or hide the order queues.
            report($error);
            return $unavailable;
        }
    }

    private function admin(CarbonImmutable $start, CarbonImmutable $end): array
    {
        $ids = DB::table('users')->join('roles', 'roles.role_id', '=', 'users.role_id')->where('roles.slug', 'shopper')->pluck('users.id')->all();
        $restricted = collect(app(\App\Services\CopRestrictions::class)->statuses($ids, CarbonImmutable::now('UTC')))
            ->filter(fn ($status) => $status['individual_restricted']);
        // Gross verified supermarket payments confirmed in this Manila day; subscription revenue is separate.
        $payments = DB::table('order_payments')->where('confirmed_at', '>=', $start)->where('confirmed_at', '<', $end)->get();
        $orders = Order::whereIn('order_id', $payments->pluck('order_id'))->get()->keyBy('order_id');
        $sales = 0; $fees = 0;
        foreach ($payments as $payment) {
            $order = $orders->get($payment->order_id);
            if ($order && $order->refund_status !== 'completed' && app(PaymentEvidence::class)->valid($order, $payment)) {
                $sales += (int) $payment->amount_centavos; $fees += (int) $order->service_fee_centavos;
            }
        }
        $low = StoreInventory::where('status', 'active')->whereNotNull('low_stock_threshold')->with(['store', 'product'])
            ->orderBy('store_id')->orderBy('store_inventory_id')->get()->filter(fn ($row) => $row->isLowStock());
        $today = $start->setTimezone('Asia/Manila')->format('Y-m-d');
        $completed = app(\App\Services\Reports\DailySales::class)->build(['from' => $today, 'until' => $today, 'store_id' => null, 'mode' => 'all', 'include_profit' => false]);
        $mode = app(\App\Services\AccountingContext::class)->mode();
        $activeBills = DB::table('subscription_bills as b')->where('b.mode', $mode)->whereNotNull('b.active_period_key');
        $verifiedPaymentForBill = function ($query) use ($mode): void {
            $query->selectRaw('1')->from('subscription_payments as p')
                ->join('subscription_payment_verifications as v', 'v.payment_id', '=', 'p.id')
                ->where('p.mode', $mode)->whereColumn('p.active_bill_key', 'b.id')->whereColumn('p.amount_centavos', '>=', 'b.amount_centavos');
        };
        $paidSubscriptions = (clone $activeBills)->whereExists($verifiedPaymentForBill)->count();
        $overdueSubscriptions = (clone $activeBills)->where('b.due_on', '<', $today)
            ->whereNotExists($verifiedPaymentForBill)->count();
        $pendingSubscriptions = (clone $activeBills)->where('b.due_on', '>=', $today)
            ->whereNotExists($verifiedPaymentForBill)->count();
        $financial = app(\App\Services\FinancialDashboardSummary::class)->read();
        $totalIncentiveFunding = $financial['incentive_available_centavos']
            + $financial['incentive_reserved_centavos'] + $financial['incentive_disbursed_centavos'];

        return ['total_users' => User::count(), 'active_orders' => Order::active()->count(),
            'registered_stores' => DB::table('stores')->count(),
            'active_stores' => DB::table('stores')->where('status', 'active')->count(),
            'paid_subscriptions' => $paidSubscriptions, 'pending_subscriptions' => $pendingSubscriptions,
            'overdue_subscriptions' => $overdueSubscriptions,
            'incentive_total_funding_centavos' => $totalIncentiveFunding,
            'low_stock_products' => $low->count(), 'cop_restricted_accounts' => $restricted->count(),
            'todays_sales_centavos' => $sales, 'service_charge_pool_centavos' => $fees,
            'todays_completed_sales_centavos' => (int) $completed['metrics'][1]['value'],
            'todays_completed_orders' => (int) $completed['metrics'][0]['value'],
            ...$financial,
            'roles' => DB::table('roles')->leftJoin('users', 'users.role_id', '=', 'roles.role_id')
                ->groupBy('roles.role_id', 'roles.name', 'roles.slug')->selectRaw('roles.name, roles.slug, COUNT(users.id) as user_count')->get(),
            'low_stock_records' => $low->take(5)->values()->map(fn ($row) => [
                'store_inventory_id' => $row->store_inventory_id, 'store_name' => $row->store->store_name,
                'product_name' => $row->product->product_name, 'physical_stock' => $row->hard_stock_qty, 'available_stock' => $row->availableStock(), 'low_stock_threshold' => $row->low_stock_threshold,
            ]),
            'restricted_accounts' => $restricted->take(5)->map(fn ($status, $id) => ['user_id' => $id, 'strike_count' => $status['strike_count'], 'restriction' => $status['individual_access'], 'disabled_until' => $status['disabled_until']])->values(),
        ];
    }
}
