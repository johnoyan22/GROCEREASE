<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Worker;
use App\Models\WorkerAssignment;
use App\Models\Store;
use App\Services\FinancialLedger;
use App\Services\StoreStaffAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;

class WorkerController extends Controller
{
    public function options(Request $request, StoreStaffAccess $access): JsonResponse
    {
        return DB::transaction(function () use ($request, $access) {
            $context = $access->resolve($request->user(), ['supervisor']);
            abort_if(array_diff(array_keys($request->all()), ['q', 'page', 'task_type']), 422, 'Unsupported worker selector field.');
            $f = $request->validate(['q' => ['nullable', 'string', 'max:80'], 'page' => ['sometimes', 'integer', 'between:1,100000'],
                'task_type' => ['sometimes', Rule::in(['picking', 'packing', 'picking_packing'])]]);
            $q = DB::table('workers as w')->leftJoin('active_worker_assignments as a', 'a.worker_id', '=', 'w.worker_id')
                ->where(['w.store_id' => $context['store']->store_id, 'w.status' => 'active'])->select('w.worker_id', 'w.full_name', 'w.work_type', 'a.order_id as busy_order_id')
                ->selectRaw("CASE WHEN a.worker_id IS NULL THEN 'Available' ELSE 'Busy' END as availability");
            if (!empty($f['q'])) $q->where('w.full_name', 'like', '%'.$f['q'].'%');
            if (isset($f['task_type'])) $q->whereIn('w.work_type', match ($f['task_type']) { 'picking' => ['picker','picker_packer'], 'packing' => ['packer','picker_packer'], default => ['picker_packer'] });
            return response()->json(['records' => $q->orderBy('w.full_name')->orderBy('w.worker_id')->paginate(15)])->header('Cache-Control', 'no-store, private');
        });
    }

    public function index(Request $request, StoreStaffAccess $access): JsonResponse
    {
        return DB::transaction(function () use ($request, $access) {
            $context = $access->resolve($request->user(), ['supervisor']);
            $request->validate($this->protectedFields());
            $this->requireSchema();
            $workers = Worker::where('store_id', $context['store']->store_id)
                ->orderBy('full_name')->orderBy('worker_id')->lockForUpdate()->get();
            $rows = [];
            foreach ($workers as $worker) $rows[] = $this->workerData($worker);
            return response()->json(['store' => $context['store']->only(['store_id', 'store_name', 'logo_url', 'address']), 'workers' => $rows]);
        }, 3);
    }

    public function adminIndex(Request $request): JsonResponse
    {
        $filters = $request->validate(['q' => ['nullable', 'string', 'max:80'], 'page' => ['sometimes', 'integer', 'between:1,100000'],
            'store_id' => ['sometimes', 'integer', 'min:1'], 'status' => ['sometimes', Rule::in(['all', 'active', 'inactive'])]]);
        return DB::transaction(function () use ($request, $filters) {
            app(FinancialLedger::class)->admin($request->user()->id);
            $this->requireSchema();
            $rows = DB::table('workers as w')->join('stores as s', 's.store_id', '=', 'w.store_id')
                ->select('w.worker_id', 'w.full_name', 'w.work_type', 'w.status', 'w.store_id', 's.store_name');
            if (isset($filters['store_id'])) $rows->where('w.store_id', $filters['store_id']);
            if (($filters['status'] ?? 'all') !== 'all') $rows->where('w.status', $filters['status']);
            $search = trim($filters['q'] ?? '');
            if ($search !== '') $rows->where(fn ($q) => $q->where('w.full_name', 'like', '%'.$search.'%')->orWhere('s.store_name', 'like', '%'.$search.'%'));
            return response()->json(['records' => $rows->orderBy('w.full_name')->orderBy('w.worker_id')->paginate(15)])
                ->header('Cache-Control', 'no-store, private');
        });
    }

    private function context(Request $request, StoreStaffAccess $access, ?int $store): array
    {
        if ($store === null) return $access->resolve($request->user(), ['supervisor']);
        app(FinancialLedger::class)->admin($request->user()->id);
        return ['user' => $request->user(), 'store' => Store::whereKey($store)->lockForUpdate()->firstOrFail()];
    }

    public function store(Request $request, StoreStaffAccess $access, ?int $store = null): JsonResponse
    {
        return DB::transaction(function () use ($request, $access, $store) {
            $context = $this->context($request, $access, $store);
            abort_unless($context['store']->status === 'active', 409, 'Select an active store.');
            $this->requireSchema();
            $validated = $request->validate(array_merge($this->rules(), ['work_type' => ['required', Rule::in(['picker_packer'])], 'status' => ['prohibited']]));
            $worker = Worker::create([
                'store_id' => $context['store']->store_id, 'full_name' => $validated['full_name'],
                'work_type' => $validated['work_type'], 'status' => 'active',
                'created_by_user_id' => $context['user']->id,
            ]);
            return response()->json(['message' => 'Store worker registered. No login account was created.', 'worker' => $this->workerData($worker)], 201);
        }, 3);
    }

    public function update(Request $request, int $worker, StoreStaffAccess $access): JsonResponse
    {
        return $this->save($request, $worker, $access);
    }

    public function adminUpdate(Request $request, int $store, int $worker, StoreStaffAccess $access): JsonResponse
    {
        return $this->save($request, $worker, $access, $store);
    }

    private function save(Request $request, int $worker, StoreStaffAccess $access, ?int $store = null): JsonResponse
    {
        return DB::transaction(function () use ($request, $worker, $access, $store) {
            $context = $this->context($request, $access, $store);
            $this->requireSchema();
            $record = Worker::where('store_id', $context['store']->store_id)->whereKey($worker)->lockForUpdate()->firstOrFail();
            $validated = $request->validate(array_merge($this->rules(), ['status' => ['required', Rule::in(['active', 'inactive'])]]));
            if ($validated['status'] === 'inactive' && WorkerAssignment::where('worker_id', $record->worker_id)
                ->where('status', 'assigned')->lockForUpdate()->first()) {
                abort(409, 'Finish or reassign this worker’s active task before deactivation.');
            }
            $record->full_name = $validated['full_name'];
            $record->work_type = $validated['work_type'];
            $record->status = $validated['status'];
            if ($record->isDirty()) {
                $record->updated_by_user_id = $context['user']->id;
                $record->save();
            }
            return response()->json(['message' => 'Store worker saved.', 'worker' => $this->workerData($record)]);
        }, 3);
    }

    private function rules(): array
    {
        return array_merge($this->protectedFields(), [
            'full_name' => ['required', 'string', 'max:150', 'regex:/\S/u'],
            'work_type' => ['required', Rule::in(['picker', 'packer', 'picker_packer'])],
        ]);
    }

    private function protectedFields(): array
    {
        return array_fill_keys([
            'store_id', 'worker_id', 'user_id', 'profile_id', 'role', 'role_id',
            'password', 'password_confirmation', 'email', 'created_by_user_id', 'updated_by_user_id',
            'worker_incentives', 'order_handled', 'created_at', 'updated_at',
        ], ['prohibited']);
    }

    private function workerData(Worker $worker): array
    {
        $active = WorkerAssignment::where('worker_id', $worker->worker_id)->where('status', 'assigned')->lockForUpdate()->first();
        return [
            'worker_id' => $worker->worker_id, 'store_id' => $worker->store_id,
            'full_name' => $worker->full_name, 'work_type' => $worker->work_type, 'status' => $worker->status,
            'active_task_count' => $active ? 1 : 0, 'busy_order_id' => $active?->order_id,
            'availability' => $worker->status === 'inactive' ? 'Inactive' : ($active ? 'Busy' : 'Available'),
            'created_by_user_id' => $worker->created_by_user_id,
            'updated_by_user_id' => $worker->updated_by_user_id,
        ];
    }

    private function requireSchema(): void
    {
        if (! Schema::hasTable('workers') || ! Schema::hasTable('worker_assignments')) {
            abort(503, 'Store worker management is awaiting database setup.');
        }
    }
}
