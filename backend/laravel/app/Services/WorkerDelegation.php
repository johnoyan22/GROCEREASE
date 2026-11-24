<?php

namespace App\Services;

use App\Models\Order;
use App\Models\WorkerAssignment;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class WorkerDelegation
{
    public function requireSchema(): void
    {
        abort_unless(Schema::hasTable('active_order_worker_roles'), 503, 'Apply the worker incentive/role migration before preparing orders.');
    }

    public function requireCompleted(Order $order): void
    {
        $this->requireSchema();
        $roles = DB::table('worker_role_contributions')->where('order_id', $order->order_id)->lockForUpdate()->pluck('role')->all();
        abort_unless(in_array('picking', $roles, true) && in_array('packing', $roles, true), 409,
            'Verify both picking and packing before marking Ready. Legacy task completion alone cannot establish both roles; assign and review the missing responsibilities.');
        foreach ($order->items()->orderBy('order_item_id')->lockForUpdate()->get() as $item) {
            abort_unless($item->prepared_qty === $item->quantity, 409, 'Every order item must be fully prepared before marking Ready.');
        }
    }

    public function cancelActive(Order $order, int $actorId, string $reason): void
    {
        $this->requireSchema();
        $active = DB::table('active_worker_assignments')->where('order_id', $order->order_id)->orderBy('assignment_id')->lockForUpdate()->get();
        foreach ($active as $row) {
            DB::table('active_order_worker_roles')->where('assignment_id', $row->assignment_id)->delete();
            $this->finish($row->assignment_id, $actorId, $reason);
        }
    }

    public static function roles(string $task): array
    {
        return $task === 'picking_packing' ? ['picking', 'packing'] : [$task];
    }

    public function finish(int $assignmentId, int $actor, ?string $reason = null): void
    {
        if (DB::table('active_order_worker_roles')->where('assignment_id', $assignmentId)->lockForUpdate()->first()) return;
        $assignment = WorkerAssignment::whereKey($assignmentId)->lockForUpdate()->firstOrFail();
        $verified = DB::table('worker_role_contributions')->where('assignment_id', $assignmentId)->lockForUpdate()->first();
        $assignment->status = $verified ? 'completed' : 'canceled';
        if ($verified) {
            $assignment->completed_by_user_id = $actor; $assignment->completed_at = now();
        } else {
            $assignment->canceled_by_user_id = $actor; $assignment->canceled_at = now(); $assignment->cancellation_reason = $reason;
        }
        $assignment->save();
        DB::table('active_worker_assignments')->where('assignment_id', $assignmentId)->delete();
    }
}
