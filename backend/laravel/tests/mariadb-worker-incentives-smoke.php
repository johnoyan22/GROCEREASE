<?php
// Destructive operations are confined to a random disposable schema. No external payments.
use App\Models\{Order, Role, StaffStoreAssignment, Store, StoreInventory, User, Worker};
use App\Services\{FinancialLedger, WorkerIncentives};
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{Artisan, DB, Http};
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

require __DIR__.'/../vendor/autoload.php';
$app = require __DIR__.'/../bootstrap/app.php'; $app->make(Kernel::class)->bootstrap();
[$action, $suffix] = [$argv[1] ?? '', $argv[2] ?? ''];
if (!preg_match('/^[a-f0-9]{12}$/D', $suffix)) throw new RuntimeException('Invalid isolated worker test suffix.');
$database = 'grocerease_worker_test_'.$suffix;
$runtime = realpath(__DIR__.'/../../..').'/tmp/worker-'.$suffix.'.json';
$connection = config('database.connections.mysql');
$server = new PDO('mysql:host='.$connection['host'].';port='.$connection['port'].';charset=utf8mb4', $connection['username'], $connection['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
if ($action === 'cleanup') {
    $server->exec('DROP DATABASE IF EXISTS `'.$database.'`');
    if (is_file($runtime)) unlink($runtime);
    echo json_encode(['cleaned' => true]); exit;
}
if ($action === 'setup') $server->exec('CREATE DATABASE `'.$database.'` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
config(['demo.enabled' => false, 'database.default' => 'mysql', 'database.connections.mysql.database' => $database, 'cache.default' => 'array', 'session.driver' => 'array', 'mail.default' => 'array']); DB::purge('mysql');
if (DB::connection()->getDatabaseName() !== $database || !preg_match('/^grocerease_worker_test_[a-f0-9]{12}$/D', $database)) throw new RuntimeException('Unsafe disposable schema.');
DB::statement('SET SESSION innodb_lock_wait_timeout = 10');
\Illuminate\Support\Carbon::setTestNow('2032-05-11 01:00:00 UTC'); \Carbon\CarbonImmutable::setTestNow('2032-05-11 01:00:00 UTC');
Http::preventStrayRequests();
function callController(string $controller, string $method, array $input, int $actor, ?int $order = null): array {
    $request = Request::create('/isolated-worker-test', 'POST', $input);
    $request->setUserResolver(fn () => User::findOrFail($actor));
    $args = ['request' => $request]; if ($order !== null) $args['order'] = $order;
    return app()->call([app('App\\Http\\Controllers\\Api\\'.$controller), $method], $args)->getData(true);
}
try {
    $ledger = app(FinancialLedger::class); $incentives = app(WorkerIncentives::class);
    if ($action === 'setup') {
        if (Artisan::call('migrate', ['--database' => 'mysql', '--force' => true]) !== 0) throw new RuntimeException(Artisan::output());
        (new Database\Seeders\RoleSeeder)->run();
        $account = fn ($slug) => User::factory()->create(['role_id' => Role::where('slug', $slug)->value('role_id')])->id;
        $admin = $account('admin'); $supervisor = $account('supervisor'); $shopper = $account('shopper');
        $store = Store::create(['store_name' => 'Disposable worker SQL fixture', 'address' => 'Isolated only'])->store_id;
        Store::findOrFail($store)->forceFill(['operating_hours' => array_fill(1, 7, ['opens_at' => '00:00', 'closes_at' => '23:59'])])->save();
        User::findOrFail($supervisor)->forceFill(['staff_approved_at' => now(), 'staff_approved_by_user_id' => $admin])->save();
        StaffStoreAssignment::create(['user_id' => $supervisor, 'store_id' => $store, 'assigned_by_user_id' => $admin]);
        $financial = fn ($kind, $data) => $ledger->execute($admin, $store, 'actual', $kind, (string) Str::uuid(), $data + ['reason' => 'Disposable SQL test approval']);
        $financial('agreement', ['amount' => '100.00', 'period' => 'monthly', 'starts_on' => '2032-05-01', 'status' => 'active', 'expected_version' => 0]);
        $bill = $financial('bill', ['coverage_from' => '2032-05-01', 'due_on' => '2032-05-10', 'expected_version' => 1])['id'];
        $receipt = $financial('payment', ['id' => $bill, 'amount' => '100.00', 'paid_on' => '2032-05-10', 'method' => 'cash', 'evidence' => 'Disposable fixture only'])['id'];
        $financial('verify', ['id' => $receipt, 'expected_version' => 1]); $financial('contribute', ['id' => $receipt, 'amount' => '100.00']);
        $operation = fn ($kind, $data) => $incentives->execute($admin, $store, 'actual', $kind, (string) Str::uuid(), $data + ['reason' => 'Disposable SQL approval']);
        $plan = $operation('plan', ['name' => 'One-order capacity fixture', 'rate' => '10.01', 'effective_on' => '2032-05-11'])['id'];
        $operation('allocate', ['id' => $plan, 'amount' => '10.01', 'expected_version' => 1]);
        $operation('rules', ['id' => $plan, 'rate' => '10.01', 'effective_on' => '2032-05-11', 'status' => 'active', 'expected_version' => 2]);
        $product = \Tests\Support\CategoryFixture::product(['store_id' => $store, 'product_name' => 'SQL fixture', 'sku' => 'WORKER-SQL', 'category' => 'Test']);
        $inventory = StoreInventory::create(['store_id' => $store, 'product_id' => $product->product_id, 'selling_price' => '45.00', 'hard_stock_qty' => 100, 'soft_stock_qty' => 0, 'status' => 'active'])->store_inventory_id;
        \Tests\Support\TaxFixture::inventory(StoreInventory::findOrFail($inventory));
        $orders = []; $workers = [];
        for ($i = 0; $i < 2; $i++) {
            $cart = ['store_id' => $store, 'items' => [['store_inventory_id' => $inventory, 'quantity' => 1]], 'pickup_date' => '2032-05-12', 'pickup_start' => '10:00', 'pickup_end' => '11:00'];
            $token = callController('CheckoutController', 'quote', $cart, $shopper)['quote_token'];
            $orders[] = callController('CheckoutController', 'store', $cart + ['quote_token' => $token, 'idempotency_key' => (string) Str::uuid()], $shopper)['order']['order_id'];
            $workers[] = Worker::create(['store_id' => $store, 'full_name' => 'Disposable worker '.$i, 'work_type' => 'picker_packer', 'created_by_user_id' => $supervisor])->worker_id;
        }
        file_put_contents($runtime, json_encode(compact('admin', 'supervisor', 'shopper', 'store', 'plan', 'orders', 'workers')));
        echo json_encode(['status' => 200]); exit;
    }
    $state = json_decode(file_get_contents($runtime), true, flags: JSON_THROW_ON_ERROR);
    $args = json_decode($argv[3] ?? '{}', true, flags: JSON_THROW_ON_ERROR);
    if ($action === 'assign') {
        $result = DB::transaction(function () use ($state, $args) {
            DB::table('worker_incentive_commitments')->count(); usleep(350000);
            $i = $args['index'];
            return callController('WorkerAssignmentController', 'assign', ['worker_id' => $state['workers'][$i]], $state['supervisor'], $state['orders'][$i]);
        });
    } elseif ($action === 'finish') {
        $order = DB::table('worker_incentive_commitments')->where('status', 'committed')->value('order_id');
        callController('OrderController', 'updateStatus', ['status' => 'preparing'], $state['supervisor'], $order);
        $items = Order::findOrFail($order)->items->map(fn ($item) => ['order_item_id' => $item->order_item_id, 'prepared_qty' => $item->quantity])->all();
        callController('WorkerAssignmentController', 'prepare', ['items' => $items], $state['supervisor'], $order);
        callController('WorkerAssignmentController', 'complete', ['role' => 'picking'], $state['supervisor'], $order);
        callController('WorkerAssignmentController', 'complete', ['role' => 'packing', 'packing_confirmed' => true], $state['supervisor'], $order);
        callController('OrderController', 'updateStatus', ['status' => 'ready_for_pickup'], $state['supervisor'], $order);
        if (DB::table('worker_incentive_earnings')->count()) throw new RuntimeException('Premature earnings.');
        $pin = callController('PickupController', 'shopperPickup', [], $state['shopper'], $order)['credential']['pin'];
        \Illuminate\Support\Carbon::setTestNow('2032-05-12 02:05:00 UTC'); \Carbon\CarbonImmutable::setTestNow('2032-05-12 02:05:00 UTC');
        callController('PickupController', 'verify', ['method' => 'pin', 'credential' => $pin, 'claimant_name' => 'Fixture shopper', 'identity_checked' => true], $state['supervisor'], $order);
        $person=DB::table('cashier_people')->insertGetId(['code'=>'SQL-CASHIER','full_name'=>'Fixture cashier','created_at'=>now(),'updated_at'=>now()]);
        $cashier=DB::table('store_cashiers')->insertGetId(['person_id'=>$person,'store_id'=>$state['store'],'status'=>'active','active_person_key'=>$person,'created_by_user_id'=>$state['admin'],'updated_by_user_id'=>$state['admin'],'created_at'=>now(),'updated_at'=>now()]);
        callController('PickupController', 'confirmCash', ['store_cashier_id' => $cashier, 'evidence_reference' => 'DISPOSABLE 001', 'cash_collected' => true], $state['supervisor'], $order);
        app()->instance(WorkerIncentives::class, new class extends WorkerIncentives { public function process(int $id): void { throw new RuntimeException('Isolated interruption'); } });
        $result = callController('PickupController', 'handover', ['physically_handed_over' => true], $state['supervisor'], $order);
    } elseif ($action === 'process') {
        $incentives->process((int) DB::table('worker_incentive_outbox')->value('id')); $result = ['processed' => true];
    } elseif ($action === 'payment') {
        $result = $incentives->execute($state['admin'], $state['store'], 'actual', 'payment', $args['key'], ['worker_id' => DB::table('worker_incentive_earnings')->value('worker_id'), 'earning_ids' => DB::table('worker_incentive_earnings')->pluck('id')->all(), 'method' => 'cash', 'paid_on' => '2032-05-11', 'reference' => 'Disposable recorded payment '.$args['key'], 'already_paid' => true, 'reason' => 'Isolated concurrent payment']);
    } elseif ($action === 'inspect') {
        $budget = DB::table('incentive_budgets')->where('mode', 'actual')->first();
        $result = ['available' => (int) $budget->available_centavos, 'reserved' => (int) $budget->reserved_centavos, 'disbursed' => (int) $budget->disbursed_centavos,
            'commitments' => DB::table('worker_incentive_commitments')->where('status', 'committed')->count(), 'not_included' => DB::table('worker_incentive_commitments')->where('status', 'not_included')->count(),
            'earnings' => DB::table('worker_incentive_earnings')->count(), 'credits' => (int) DB::table('worker_incentive_earnings')->sum('credit_units'), 'amount' => (int) DB::table('worker_incentive_earnings')->sum('amount_centavos'),
            'payments' => DB::table('worker_incentive_payments')->count(), 'awards' => DB::table('worker_incentive_commitment_events')->where('event', 'earned')->count(), 'pending' => DB::table('worker_incentive_outbox')->where('status', 'pending')->count(), 'test_budgets' => DB::table('incentive_budgets')->where('mode', 'test')->count()];
    } else throw new RuntimeException('Unknown isolated action.');
    echo json_encode(['status' => 200, 'result' => $result]);
} catch (HttpExceptionInterface $error) { echo json_encode(['status' => $error->getStatusCode(), 'message' => $error->getMessage()]); }
catch (Throwable $error) { fwrite(STDERR, get_class($error).': '.$error->getMessage()); exit(1); }
