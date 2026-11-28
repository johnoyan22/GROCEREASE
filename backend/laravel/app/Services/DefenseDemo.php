<?php

namespace App\Services;

use App\Http\Controllers\Api\{CashierController, CheckoutController, OrderController, PickupController, RoleManagementController, StockReceiptController, WorkerAssignmentController, WorkerController};
use App\Models\{Category, Order, Product, Role, Store, StoreInventory, User};
use Carbon\{Carbon, CarbonImmutable};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{DB, Http, Mail, Schema};
use Illuminate\Support\Str;
use Ramsey\Uuid\Uuid;

/** Synthetic records only. Every stock, money and fulfillment transition uses the application workflow. */
class DefenseDemo
{
    private string $scope;
    private string $label;
    private int $rate = 200;

    private function key(string $operation): string
    {
        return Uuid::uuid5(Uuid::NAMESPACE_URL, 'grocerease/defense/v1/'.$this->scope.'/'.$operation)->toString();
    }

    private function clock(CarbonImmutable $at): void
    {
        Carbon::setTestNow($at->utc()); CarbonImmutable::setTestNow($at->utc());
    }

    private function invoke(string $class, string $method, User $actor, array $input = [], array $route = []): array
    {
        $request = Request::create('/internal/synthetic-demo', 'POST', $input);
        $request->setUserResolver(fn () => User::with('role')->findOrFail($actor->id));
        $parameter = (new \ReflectionMethod($class, $method))->getParameters()[0]->getName();
        return app()->call([app($class), $method], [$parameter => $request] + $route)->getData(true);
    }

    public function run(int $id, string $scenario, bool $preview = false): array
    {
        abort_unless(app(AccountingContext::class)->demo(), 403, 'Demo operation is disabled. GROCEREASE_DEMO must be true.');
        abort_unless(preg_match('/^(?:credits-)?(?:practice-\d{4}-\d{2}-\d{2}|defense-2026-12-07)$/D', $scenario), 422, 'Use credits-practice-YYYY-MM-DD or credits-defense-2026-12-07. Legacy scenario names remain supported.');
        abort_unless(Schema::hasTable('demo_scenarios'), 503, 'Apply the additive 2026_11_28_000001_create_demo_scenarios_table migration first.');
        $realNow = CarbonImmutable::now('Asia/Manila');
        $this->rate = str_starts_with($scenario, 'credits-') ? 50 : 200;
        $this->scope = $id.'/'.$scenario; $this->label = 'DEMO '.$scenario;
        $oldCarbon = Carbon::getTestNow(); $oldImmutable = CarbonImmutable::getTestNow();
        try {
            return DB::transaction(function () use ($id, $scenario, $preview, $realNow) {
                $store = Store::whereKey($id)->lockForUpdate()->firstOrFail();
                abort_unless($store->is_demo && $store->status === 'active', 409, 'Select an active, explicitly demo-marked store.');
                $existing = DB::table('demo_scenarios')->where(['store_id' => $id, 'scenario_key' => $scenario])->lockForUpdate()->first();
                if ($existing) {
                    abort_unless($existing->manifest, 409, 'An incomplete scenario requires review; no existing data was rewritten.');
                    return $this->inspect(json_decode($existing->manifest, true, 512, JSON_THROW_ON_ERROR)) + ['already_exists' => true, 'dry_run' => $preview];
                }
                abort_unless(substr($scenario, -10) === $realNow->format('Y-m-d'), 422, 'A new scenario must use today in Asia/Manila. Prepare the December 7 scenario on December 7; existing scenarios remain historical.');
                abort_if(app(FinancialPolicy::class)->current($id)['fee_enabled'], 409, 'Turn optional service fees OFF for this demo through Financial settings, then retry.');
                abort_if(DB::table('worker_incentive_plans')->where(['store_id' => $id, 'mode' => 'test', 'status' => 'active'])->exists(), 409,
                    'An active incentive plan already exists. This command never overwrites or deactivates it. Review it in Admin Worker Incentives or use a separate isolated demo setup.');
                $agreement = DB::table('subscription_agreements')->where(['store_id' => $id, 'mode' => 'test'])->first();
                abort_if($agreement && ($agreement->status !== 'active' || (int) $agreement->amount_centavos !== 100000 || $agreement->period !== 'monthly'), 409,
                    'An existing subscription agreement differs from the illustrative PHP 1000 monthly agreement. Preserve it and use an isolated demo setup.');
                $quoteAt = $realNow->startOfDay();
                $hours = app(PickupScheduling::class)->checkoutAvailability($store, $realNow->format('Y-m-d'), $quoteAt);
                $window = collect($hours['windows'])->first(function ($w) use ($realNow, $quoteAt) {
                    $start = CarbonImmutable::parse($realNow->format('Y-m-d').' '.$w['pickup_start'], 'Asia/Manila');
                    return $start->greaterThan($quoteAt->addMinutes(2)) && $start->addMinutes(9)->lessThanOrEqualTo($realNow);
                });
                abort_unless($window, 409, 'No eligible pickup window has elapsed far enough today for three sequential synthetic handovers. Run after the first valid window starts plus 9 minutes; no future completions were created.');
                $start = CarbonImmutable::parse($realNow->format('Y-m-d').' '.$window['pickup_start'], 'Asia/Manila');
                abort_unless($realNow->startOfDay()->lessThan(CarbonImmutable::parse('2027-01-31', 'Asia/Manila')), 422, 'The requested fixture expiry range has ended.');
                $spec = ['store_id' => $id, 'store_name' => $store->store_name, 'scenario' => $scenario, 'synthetic' => true,
                    'rate_centavos' => $this->rate, 'scenario_date' => $realNow->format('Y-m-d'), 'pickup_window' => $window,
                    'planned_records' => ['login_accounts' => 4, 'cashier_personnel' => 1, 'worker_personnel' => 1, 'products' => 3, 'approved_receipts' => 4, 'completed_orders' => 3],
                    'expected_delta_centavos' => ['verified_subscription' => 100000, 'contribution' => 20000, 'available' => 20000 - 3 * $this->rate, 'reserved' => 3 * $this->rate, 'disbursed' => 0, 'worker_earned_unpaid' => 3 * $this->rate, 'unallocated_receipt' => 80000],
                    'note' => 'Synthetic, same-day historical timeline; no actual payment, email, or worker transfer. Existing records are preserved.'];
                if ($preview) return $spec + ['dry_run' => true];
                Http::preventStrayRequests(); Mail::fake();
                $this->clock($quoteAt);
                $scenarioId = DB::table('demo_scenarios')->insertGetId(['store_id' => $id, 'scenario_key' => $scenario, 'scenario_date' => $spec['scenario_date'], 'created_at' => now(), 'updated_at' => now()]);
                $before = app(WorkerIncentiveQueries::class)->budget($id, 'test');
                $actors = $this->actors($id);
                $products = $this->stock($store, $actors, $realNow);
                $cashier = $this->invoke(CashierController::class, 'store', $actors['admin'], ['store_id' => $id, 'full_name' => $this->label.' Cashier', 'status' => 'active', 'reason' => $spec['note']])['cashier'];
                $worker = $this->invoke(WorkerController::class, 'store', $actors['supervisor'], ['full_name' => $this->label.' Picker Packer', 'work_type' => 'picker_packer'])['worker'];
                $funding = $this->fund($id, $actors['admin'], $agreement, $spec['scenario_date']);
                $orders = $this->orders($store, $actors, $products, $window, $spec['scenario_date']);
                $milestones = [];
                foreach ($orders as $i => $order) {
                    $this->finish($order, $actors, (int) $worker['worker_id'], (int) $cashier['id'], $start->addMinutes($i * 3 + 1));
                    $milestones[] = app(WorkerIncentiveQueries::class)->summary($id, 'test', ['worker_id' => (int) $worker['worker_id']]);
                }
                $after = app(WorkerIncentiveQueries::class)->budget($id, 'test');
                $delta = array_map(fn ($key) => $after[$key] - $before[$key], array_keys($before));
                $delta = array_combine(array_keys($before), $delta);
                abort_unless($delta === ['available_centavos' => 20000 - 3 * $this->rate, 'reserved_centavos' => 3 * $this->rate, 'disbursed_centavos' => 0, 'net_funded_centavos' => 20000], 409, 'Scenario funding did not reconcile. All scenario changes were rolled back.');
                $manifest = $spec + ['id' => $scenarioId, 'actors' => array_map(fn ($u) => $u->id, $actors),
                    'worker_id' => $worker['worker_id'], 'cashier_id' => $cashier['id'], 'inventory_ids' => array_column($products, 'id'),
                    'order_ids' => $orders, 'funding' => $funding, 'milestones' => $milestones, 'scenario_delta_at_creation' => $delta];
                $result = $this->inspect($manifest);
                abort_unless($result['worker_summary']['distinct_orders'] === 3 && $result['worker_summary']['credit_units'] === 3000 && $result['worker_summary']['unpaid_centavos'] === 3 * $this->rate, 409, 'Three-order worker outcome did not reconcile. All scenario changes were rolled back.');
                DB::table('demo_scenarios')->where('id', $scenarioId)->update(['manifest' => json_encode($manifest, JSON_THROW_ON_ERROR), 'updated_at' => now()]);
                return $result + ['already_exists' => false, 'dry_run' => false];
            }, 3);
        } finally { Carbon::setTestNow($oldCarbon); CarbonImmutable::setTestNow($oldImmutable); }
    }

    private function actors(int $store): array
    {
        $actors = [];
        foreach (['admin', 'supervisor', 'inventory_worker', 'shopper'] as $role) {
            $user = User::forceCreate(['email' => 'demo-'.substr(hash('sha256', $this->scope), 0, 16).'-'.$role.'@example.invalid',
                'password' => Str::random(64), 'role_id' => Role::where('slug', $role === 'admin' ? 'admin' : 'shopper')->firstOrFail()->role_id,
                'account_status' => 'active', 'email_verified_at' => now()]);
            $phone = '09'.str_pad((string) hexdec(substr(hash('sha256', $this->scope.'/'.$role), 0, 7)), 9, '0', STR_PAD_LEFT);
            abort_if(DB::table('profiles')->where('phone_number', $phone)->exists(), 409, 'A synthetic profile identifier is already in use; no account was overwritten.');
            $user->profile()->create(['first_name' => 'DEMO', 'last_name' => substr($this->label, 5).' '.$role,
                'phone_number' => $phone, 'address' => 'Synthetic scenario '.$this->scope]);
            $actors[$role] = $user;
            if (in_array($role, ['supervisor', 'inventory_worker'], true)) {
                $this->invoke(RoleManagementController::class, 'update', $actors['admin'], ['role' => $role, 'reason' => $this->label.' synthetic staff approval', 'expected_version' => 0, 'store_id' => $store, 'approve_staff' => true], ['user' => $user->id]);
            }
        }
        return $actors;
    }

    private function stock(Store $store, array $actors, CarbonImmutable $today): array
    {
        $category = Category::create(['store_id' => $store->store_id, 'name' => $this->label.' products', 'status' => 'active']);
        $specs = [
            ['UFC Tomato Sauce', 200, 'g', 'pack', '25.00', '15.00', 'products/initial/ufc-tomato-200g.jpg', true],
            ['Royal Spaghetti', 400, 'g', 'pack', '65.00', '40.00', 'products/initial/royal-spaghetti-400g.jpg', true],
            ['Kitchen Sponge', 1, 'piece', 'piece', '10.00', '5.00', null, false],
        ];
        $min = CarbonImmutable::parse('2026-12-10', 'Asia/Manila')->max($today->startOfDay()->addDay());
        $max = CarbonImmutable::parse('2027-01-31', 'Asia/Manila'); $result = [];
        $span = (int) $min->diffInDays($max);
        abort_unless($span >= 1, 422, 'Two different eligible expiry dates cannot fit the fixed fixture range today.');
        $gap = min(7, $span);
        foreach ($specs as $i => [$name, $amount, $unit, $selling, $price, $cost, $image, $expires]) {
            $product = Product::create(['store_id' => $store->store_id, 'category_id' => $category->id, 'product_name' => $this->label.' '.$name,
                'size' => $amount.' '.$unit, 'size_amount' => $expires ? $amount : null, 'size_unit' => $expires ? $unit : null, 'selling_unit' => $selling, 'image_path' => $image]);
            $inventory = StoreInventory::create(['store_id' => $store->store_id, 'product_id' => $product->product_id, 'selling_price' => $price, 'hard_stock_qty' => 0, 'soft_stock_qty' => 0, 'status' => 'active']);
            for ($delivery = 0; $delivery < ($i === 0 ? 2 : 1); $delivery++) {
                $days = $span - $gap;
                $offset = (int) hexdec(substr(hash('sha256', $this->scope.'/'.$i), 0, 4)) % ($days + 1);
                $expiry = $expires ? $min->addDays($offset + $delivery * $gap)->format('Y-m-d') : null;
                $receipt = $this->invoke(StockReceiptController::class, 'store', $actors['inventory_worker'], [
                    'operation_id' => $this->key('receipt/'.$i.'/'.$delivery), 'quantity' => 20, 'received_date' => $today->format('Y-m-d'),
                    'expiry_date' => $expiry, 'description' => $this->label.' synthetic delivery '.($delivery + 1), 'unit_purchase_cost' => $cost,
                ], ['item' => $inventory->store_inventory_id])['receipt'];
                $this->invoke(StockReceiptController::class, 'decide', $actors['supervisor'], ['decision' => 'approved'], ['receipt' => $receipt['id']]);
            }
            $result[] = ['id' => $inventory->store_inventory_id, 'price' => $price];
        }
        return $result;
    }

    private function fund(int $store, User $admin, ?object $agreement, string $date): array
    {
        $reason = $this->label.' synthetic financial fixture; no actual money received or transferred';
        $ledger = fn ($action, $in) => app(FinancialLedger::class)->execute($admin->id, $store, 'test', $action, $this->key('finance/'.$action), $in + ['reason' => $reason]);
        if (! $agreement) {
            $ledger('agreement', ['amount' => '1000.00', 'period' => 'monthly', 'starts_on' => $date, 'status' => 'active', 'expected_version' => 0]);
            $agreement = DB::table('subscription_agreements')->where(['store_id' => $store, 'mode' => 'test'])->first();
        }
        $last = DB::table('subscription_bills')->where('agreement_id', $agreement->id)->whereNotNull('active_period_key')->max('coverage_until');
        $coverage = $last ? CarbonImmutable::parse($last)->addDay()->format('Y-m-d') : max($date, $agreement->starts_on);
        $bill = $ledger('bill', ['coverage_from' => $coverage, 'due_on' => $date, 'expected_version' => (int) $agreement->version]);
        $receipt = $ledger('payment', ['id' => $bill['id'], 'amount' => '1000.00', 'method' => 'cash', 'paid_on' => $date, 'evidence' => $this->label.' synthetic subscription receipt '.$this->key('subscription-evidence')]);
        $ledger('verify', ['id' => $receipt['id'], 'expected_version' => 1]);
        $contribution = $ledger('contribute', ['id' => $receipt['id'], 'amount' => '200.00']);
        $incentive = fn ($action, $in) => app(WorkerIncentives::class)->execute($admin->id, $store, 'test', $action, $this->key('incentive/'.$action), $in + ['reason' => $reason]);
        $rate = number_format($this->rate / 100, 2, '.', '');
        $plan = $incentive('plan', ['name' => $this->label.' PHP '.$rate.' per credit', 'rate' => $rate, 'effective_on' => $date]);
        $allocation = $incentive('allocate', ['id' => $plan['id'], 'expected_version' => 1, 'amount' => number_format(3 * $this->rate / 100, 2, '.', '')]);
        $incentive('rules', ['id' => $plan['id'], 'expected_version' => 2, 'rate' => $rate, 'effective_on' => $date, 'status' => 'active']);
        return ['bill_id' => $bill['id'], 'receipt_id' => $receipt['id'], 'contribution_id' => $contribution['id'], 'plan_id' => $plan['id'], 'allocation_id' => $allocation['id']];
    }

    private function orders(Store $store, array $actors, array $products, array $window, string $date): array
    {
        $ids = [];
        foreach ([[1, 1, 0], [2, 1, 1], [0, 1, 2]] as $i => $quantities) {
            $items = [];
            foreach ($quantities as $p => $quantity) if ($quantity) $items[] = ['store_inventory_id' => $products[$p]['id'], 'quantity' => $quantity];
            $cart = ['store_id' => $store->store_id, 'payment_method' => 'cash_on_pickup', 'pickup_date' => $date, 'items' => $items] + $window;
            $quote = $this->invoke(CheckoutController::class, 'quote', $actors['shopper'], $cart);
            $order = $this->invoke(CheckoutController::class, 'store', $actors['shopper'], $cart + ['quote_token' => $quote['quote_token'], 'idempotency_key' => $this->key('order/'.$i)]);
            $ids[] = $order['order']['order_id'];
        }
        return $ids;
    }

    private function finish(int $order, array $actors, int $worker, int $cashier, CarbonImmutable $at): void
    {
        $route = ['order' => $order]; $this->clock($at);
        $this->invoke(WorkerAssignmentController::class, 'assign', $actors['supervisor'], ['worker_id' => $worker, 'task_type' => 'picking_packing'], $route);
        $this->invoke(OrderController::class, 'updateStatus', $actors['supervisor'], ['status' => 'preparing'], $route);
        $items = Order::findOrFail($order)->items->map(fn ($i) => ['order_item_id' => $i->order_item_id, 'prepared_qty' => $i->quantity])->all();
        $this->invoke(WorkerAssignmentController::class, 'prepare', $actors['inventory_worker'], ['items' => $items], $route);
        $this->invoke(WorkerAssignmentController::class, 'complete', $actors['supervisor'], ['role' => 'picking'], $route);
        $this->invoke(WorkerAssignmentController::class, 'complete', $actors['supervisor'], ['role' => 'packing', 'packing_confirmed' => true], $route);
        $this->invoke(OrderController::class, 'updateStatus', $actors['supervisor'], ['status' => 'ready_for_pickup'], $route);
        $this->clock($at->addMinute());
        $this->invoke(PickupController::class, 'confirmCash', $actors['supervisor'], ['store_cashier_id' => $cashier, 'evidence_reference' => $this->label.' synthetic COP order '.$order, 'cash_collected' => true], $route);
        $credential = $this->invoke(PickupController::class, 'shopperPickup', $actors['shopper'], [], $route)['credential'];
        $this->invoke(PickupController::class, 'verify', $actors['supervisor'], ['method' => 'pin', 'credential' => $credential['pin'], 'claimant_name' => $this->label.' Shopper', 'identity_checked' => true, 'claimant_check_note' => 'Synthetic demonstration, not an observed physical payment or pickup'], $route);
        $this->clock($at->addMinutes(2));
        $this->invoke(PickupController::class, 'handover', $actors['supervisor'], ['physically_handed_over' => true], $route);
        $event = DB::table('worker_incentive_outbox as e')->join('worker_incentive_commitments as c', 'c.id', '=', 'e.commitment_id')->where('c.order_id', $order)->value('e.id');
        abort_unless($event, 409, 'The order did not produce a funded incentive event.');
        app(WorkerIncentives::class)->process((int) $event); // Targeted reconciliation, never another store's pending work.
    }

    private function inspect(array $manifest): array
    {
        $worker = app(WorkerIncentiveQueries::class)->summary($manifest['store_id'], 'test', ['worker_id' => $manifest['worker_id']]);
        $receipt = DB::table('subscription_payments')->find($manifest['funding']['receipt_id']);
        return $manifest + ['worker_summary' => $worker, 'order_equivalent_credits' => $worker['credit_units'] / 1000,
            'current_store_budget' => app(WorkerIncentiveQueries::class)->budget($manifest['store_id'], 'test'),
            'receipt_unallocated_centavos' => $receipt ? app(FinancialLedger::class)->unallocated($receipt) : null,
            'order_references' => array_map(fn ($id) => OrderReference::format($id), $manifest['order_ids']),
            'batch_references' => \App\Models\InventoryBatch::whereIn('store_inventory_id', $manifest['inventory_ids'])->orderBy('id')->get()->map(fn ($batch) => $batch->publicData())];
    }
}
