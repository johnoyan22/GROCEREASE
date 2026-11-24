<?php
// Extends the disposable worker harness's real preparation/PIN/cash/handover flow.
// This script neither creates nor drops databases; the orchestrator owns that guarded lifecycle.
use App\Models\User;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

require __DIR__.'/../vendor/autoload.php';
$app = require __DIR__.'/../bootstrap/app.php'; $app->make(Kernel::class)->bootstrap();
[$action, $suffix] = [$argv[1] ?? '', $argv[2] ?? ''];
if (!preg_match('/^[a-f0-9]{12}$/D', $suffix)) throw new RuntimeException('Invalid isolated cost identifier.');
$database = 'grocerease_worker_test_'.$suffix;
config(['database.default' => 'mysql', 'database.connections.mysql.database' => $database, 'cache.default' => 'array', 'session.driver' => 'array', 'mail.default' => 'array']);
DB::purge('mysql');
if (DB::connection()->getDatabaseName() !== $database) throw new RuntimeException('Unsafe disposable cost schema.');
DB::statement('SET SESSION innodb_lock_wait_timeout = 10');
$state = json_decode(file_get_contents(realpath(__DIR__.'/../../..').'/tmp/worker-'.$suffix.'.json'), true, flags: JSON_THROW_ON_ERROR);
$args = json_decode($argv[3] ?? '{}', true, flags: JSON_THROW_ON_ERROR);
\Illuminate\Support\Carbon::setTestNow('2032-05-12 02:05:00 UTC'); \Carbon\CarbonImmutable::setTestNow('2032-05-12 02:05:00 UTC');
try {
    if ($action === 'correct') {
        $batch = (int) DB::table('inventory_batches')->orderBy('id')->value('id');
        $r = Request::create('/isolated-batch-cost', 'PUT', ['unit_purchase_cost' => $args['cost'], 'expected_cost_version' => $args['version'], 'reason' => 'Isolated MariaDB cost review', 'operation_id' => $args['key']]);
        $r->setUserResolver(fn () => User::findOrFail($state['supervisor']));
        $data = DB::transaction(function () use ($r, $batch) {
            DB::table('batch_cost_changes')->count(); usleep(300000);
            return app()->call([app(\App\Http\Controllers\Api\BatchCostController::class), 'update'], ['request' => $r, 'batch' => $batch])->getData(true);
        });
    } elseif ($action === 'inspect') {
        $batch = DB::table('inventory_batches')->orderBy('id')->first();
        $data = ['version' => (int) $batch->cost_version, 'cost' => (int) $batch->unit_purchase_cost_centavos, 'audit' => DB::table('batch_cost_changes')->count(),
            'allocations' => DB::table('order_batch_allocations')->where('status', 'fulfilled')->get(['fulfilled_quantity', 'fulfilled_unit_cost_centavos', 'fulfilled_cost_centavos', 'fulfilled_cost_version', 'fulfilled_cost_change_id', 'cost_captured_at'])->all()];
    } elseif ($action === 'report') {
        $data = app(\App\Services\Reports\DailySales::class)->build(['from' => '2032-05-12', 'until' => '2032-05-12', 'mode' => 'actual', 'include_profit' => true, 'store_id' => $state['store']]);
    } else throw new RuntimeException('Unknown isolated cost action.');
    echo json_encode(['status' => 200, 'result' => $data]);
} catch (HttpExceptionInterface $error) { echo json_encode(['status' => $error->getStatusCode(), 'message' => $error->getMessage()]); }
catch (Throwable $error) { fwrite(STDERR, get_class($error).': '.$error->getMessage()); exit(1); }
