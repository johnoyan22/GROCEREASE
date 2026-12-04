<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\Worker;
use App\Models\WorkerAssignment;
use App\Services\OrderData;
use App\Services\OrderShortages;
use App\Services\StoreStaffAccess;
use App\Services\WorkerDelegation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class WorkerAssignmentController extends Controller
{
    public function assign(Request $request, int $order, StoreStaffAccess $access, WorkerDelegation $delegation, OrderData $data): JsonResponse
    {
        $validated = $request->validate(['worker_id' => ['required', 'integer', 'min:1'], 'reason' => ['nullable', 'string', 'max:500'],
            'store_id' => ['prohibited'], 'assigned_by_user_id' => ['prohibited'], 'status' => ['prohibited'],
            'task_type' => ['sometimes', Rule::in(['picking', 'packing', 'picking_packing'])]]);
        return DB::transaction(function () use ($request, $order, $access, $delegation, $data, $validated) {
            $context = $access->resolve($request->user(), ['supervisor']);
            $delegation->requireSchema();
            $record = Order::where('store_id', $context['store']->store_id)->whereKey($order)->lockForUpdate()->firstOrFail();
            abort_if($record->payment_method === 'digital' && $record->payment_status !== 'paid', 409, 'Digital orders require trusted payment confirmation before delegation.');
            if ($record->payment_method === 'digital') abort_unless(app(\App\Services\PaymentEvidence::class)->valid($record,
                DB::table('order_payments')->where('order_id', $record->order_id)->lockForUpdate()->first()), 409, 'Trusted digital payment evidence is required before delegation.');
            abort_unless(in_array($record->status, ['waiting', 'preparing'], true), 409, 'Only an active preparation order can receive a worker.');
            $worker = Worker::where('store_id', $record->store_id)->whereKey($validated['worker_id'])->lockForUpdate()->firstOrFail();
            abort_unless($worker->status === 'active', 409, 'This worker is inactive.');
            $busy = DB::table('active_worker_assignments')->where('worker_id', $worker->worker_id)->lockForUpdate()->first();
            abort_if($busy, 409, 'This worker is Busy with an active order. Refresh the available workers.');
            $compatible = ['picker' => ['picking'], 'packer' => ['packing'], 'picker_packer' => ['picking', 'packing', 'picking_packing']][$worker->work_type];
            $task = $validated['task_type'] ?? ['picker' => 'picking', 'packer' => 'packing', 'picker_packer' => 'picking_packing'][$worker->work_type];
            abort_if($record->usesSinglePreparer() && ($worker->work_type !== 'picker_packer' || $task !== 'picking_packing'),
                422, 'Assign one Picker/Packer to prepare this order.');
            abort_unless(in_array($task, $compatible, true), 422, 'This responsibility is incompatible with the worker role.');
            $roles = WorkerDelegation::roles($task);
            abort_if(DB::table('worker_role_contributions')->where('order_id', $record->order_id)->whereIn('role', $roles)->lockForUpdate()->first(), 409, 'A verified contributor cannot be replaced. Assign only unfinished responsibilities.');
            $previous = DB::table('active_order_worker_roles')->where('order_id', $record->order_id)->whereIn('role', $roles)->orderBy('role')->lockForUpdate()->get();
            abort_if($previous->isNotEmpty() && trim($validated['reason'] ?? '') === '', 422, 'Provide a reason for reassignment.');
            app(\App\Services\WorkerIncentives::class)->commitLocked($record, $context['user']->id);
            $assignment = WorkerAssignment::create([
                'store_id' => $record->store_id, 'order_id' => $record->order_id, 'worker_id' => $worker->worker_id,
                'worker_name' => $worker->full_name, 'task_type' => $task, 'status' => 'assigned',
                'assigned_by_user_id' => $context['user']->id, 'assigned_at' => now(), 'role_schema_version' => 1,
            ]);
            foreach ($previous as $row) {
                DB::table('active_order_worker_roles')->where(['order_id' => $record->order_id, 'role' => $row->role])->delete();
                DB::table('worker_role_transfers')->insert(['order_id' => $record->order_id, 'from_assignment_id' => $row->assignment_id,
                    'to_assignment_id' => $assignment->assignment_id, 'role' => $row->role, 'actor_id' => $context['user']->id, 'reason' => trim($validated['reason']), 'created_at' => now()]);
            }
            foreach ($previous->pluck('assignment_id')->unique() as $id) $delegation->finish($id, $context['user']->id, trim($validated['reason']));
            DB::table('active_worker_assignments')->insert(['worker_id' => $worker->worker_id, 'store_id' => $record->store_id, 'order_id' => $record->order_id, 'assignment_id' => $assignment->assignment_id]);
            foreach ($roles as $role) DB::table('active_order_worker_roles')->insert(['order_id' => $record->order_id, 'role' => $role, 'assignment_id' => $assignment->assignment_id, 'worker_id' => $worker->worker_id]);
            return response()->json(['message' => 'Worker assigned to this order.', 'order' => $data->present($record, true)]);
        }, 3);
    }

    public function complete(Request $request, int $order, StoreStaffAccess $access, WorkerDelegation $delegation, OrderData $data): JsonResponse
    {
        $validated = $request->validate(['role' => ['required', Rule::in(['picking', 'packing', 'preparation'])],
            'packing_confirmed' => ['exclude_if:role,picking', 'required', 'accepted'],
            'completion_note' => ['nullable', 'string', 'max:500'], 'completed_by_user_id' => ['prohibited'], 'store_id' => ['prohibited']]);
        return DB::transaction(function () use ($request, $order, $access, $delegation, $data, $validated) {
            $context = $access->resolve($request->user(), ['supervisor']);
            $delegation->requireSchema();
            $record = Order::where('store_id', $context['store']->store_id)->whereKey($order)->lockForUpdate()->firstOrFail();
            abort_unless($record->status === 'preparing', 409, 'Only a Preparing order can finish its preparation task.');
            $shortages = app(OrderShortages::class);
            $shortages->requireResolved($record);
            $shortageLines = $shortages->lines($record);
            $role = $validated['role'];
            abort_if($role === 'preparation' && !$record->usesSinglePreparer(), 422, 'Review separate responsibilities on this order.');
            $roles = $role === 'preparation' ? ['picking', 'packing'] : [$role];
            abort_if(DB::table('worker_role_contributions')->where('order_id', $record->order_id)->whereIn('role', $roles)->lockForUpdate()->first(), 409, 'This contribution is already verified.');
            $active = DB::table('active_order_worker_roles')->where('order_id', $record->order_id)->whereIn('role', $roles)->lockForUpdate()->get();
            abort_unless($active->count() === count($roles) && $active->pluck('assignment_id')->unique()->count() === 1,
                409, 'Assign the required preparation responsibilities before reviewing them.');
            if ($role === 'packing') abort_unless(DB::table('worker_role_contributions')->where(['order_id' => $record->order_id, 'role' => 'picking'])->lockForUpdate()->first(), 409, 'Verify picking before reviewing packing.');
            foreach ($record->items()->orderBy('order_item_id')->lockForUpdate()->get() as $item) {
                foreach ($shortages->fulfillment($item, $shortageLines->get($item->order_item_id)) as $inventoryId => $quantity) {
                    $inventory = $access->inventory($context['store'], $inventoryId);
                    app(\App\Services\BatchStock::class)->validateItem($inventory, $item, $quantity);
                }
                abort_unless($item->prepared_qty === $item->quantity, 409, 'Complete the digital item checklist before reviewing preparation.');
            }
            $assignment = WorkerAssignment::whereKey($active->first()->assignment_id)->lockForUpdate()->firstOrFail();
            foreach ($roles as $reviewedRole) {
                DB::table('worker_role_contributions')->insert(['order_id' => $record->order_id, 'assignment_id' => $assignment->assignment_id,
                    'worker_id' => $assignment->worker_id, 'worker_name' => $assignment->worker_name, 'role' => $reviewedRole,
                    'verified_by_user_id' => $context['user']->id, 'verified_at' => now(), 'note' => $validated['completion_note'] ?? null]);
            }
            $assignment->completion_note = $validated['completion_note'] ?? null;
            $assignment->save();
            DB::table('active_order_worker_roles')->where('order_id', $record->order_id)->whereIn('role', $roles)->delete();
            $delegation->finish($assignment->assignment_id, $context['user']->id);
            return response()->json(['message' => ucfirst($role).' verified. Earnings require successful paid handover.', 'order' => $data->present($record, true)]);
        }, 3);
    }

    public function prepare(Request $request, int $order, StoreStaffAccess $access, WorkerDelegation $delegation, OrderData $data): JsonResponse
    {
        $validated = $request->validate(['items' => ['required', 'array', 'min:1', 'max:100'], 'items.*' => ['array:order_item_id,prepared_qty,substitution_note'],
            'items.*.order_item_id' => ['required', 'integer', 'distinct'], 'items.*.prepared_qty' => ['required', 'integer', 'min:0', 'max:2147483647'],
            'items.*.substitution_note' => ['nullable', 'string', 'max:500'],
            'store_id' => ['prohibited'], 'prepared_by_user_id' => ['prohibited'], 'status' => ['prohibited']]);
        return DB::transaction(function () use ($request, $order, $access, $delegation, $data, $validated) {
            $context = $access->resolve($request->user(), ['inventory_worker', 'supervisor']);
            $delegation->requireSchema();
            $record = Order::where('store_id', $context['store']->store_id)->whereKey($order)->lockForUpdate()->firstOrFail();
            abort_unless($record->status === 'preparing', 409, 'Only Preparing orders accept checklist changes.');
            abort_if(DB::table('worker_role_contributions')->where(['order_id' => $record->order_id, 'role' => 'picking'])->lockForUpdate()->first(), 409, 'Verified picking is immutable. Review discrepancies with the Supervisor.');
            abort_unless(DB::table('active_order_worker_roles')->where(['order_id' => $record->order_id, 'role' => 'picking'])->lockForUpdate()->first(), 409, 'Assign a picking responsibility first.');
            $shortages = app(OrderShortages::class);
            $shortageLines = $shortages->lines($record);
            foreach ($validated['items'] as $requested) {
                $item = $record->items()->whereKey($requested['order_item_id'])->lockForUpdate()->firstOrFail();
                $quantity = (int) $requested['prepared_qty'];
                $fulfillment = $shortages->fulfillment($item, $shortageLines->get($item->order_item_id));
                abort_if($quantity > array_sum($fulfillment), 422, 'Prepared quantity cannot exceed the units available for this line.');
                foreach ($fulfillment as $inventoryId => $reserved) {
                    $inventory = $access->inventory($context['store'], $inventoryId);
                    app(\App\Services\BatchStock::class)->validateItem($inventory, $item, $reserved);
                }
                $note = trim($requested['substitution_note'] ?? '');
                if ($item->prepared_qty === $quantity) {
                    if ($note === '') continue;
                    $last = DB::table('order_preparation_logs')->where('order_item_id', $item->order_item_id)->orderByDesc('id')->first();
                    if ($last && $last->substitution_note === $note && (int) $last->recorded_by_user_id === $context['user']->id) continue;
                }
                DB::table('order_preparation_logs')->insert(['order_item_id' => $item->order_item_id, 'recorded_by_user_id' => $context['user']->id,
                    'previous_qty' => $item->prepared_qty, 'prepared_qty' => $quantity, 'substitution_note' => $note !== '' ? $note : null,
                    'created_at' => now(), 'updated_at' => now()]);
                $item->prepared_qty = $quantity;
                $item->prepared_by_user_id = $context['user']->id;
                $item->prepared_at = now();
                $item->save();
            }
            return response()->json(['message' => 'Preparation checklist saved.', 'order' => $data->present($record, true)]);
        }, 3);
    }
}
