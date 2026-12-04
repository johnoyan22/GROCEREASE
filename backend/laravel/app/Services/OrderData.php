<?php

namespace App\Services;

use App\Models\Order;
use App\Models\PickupCredential;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class OrderData
{
    public function requireSchema(): void
    {
        if (! Schema::hasTable('orders') || ! Schema::hasTable('order_items') || ! Schema::hasTable('order_status_history')) {
            abort(503, 'Ordering is awaiting database setup. Please contact your administrator.');
        }
    }

    public function present(Order $order, bool $includeOperations = false): array
    {
        if ($includeOperations) {
            $order->setRelation('items', $order->items()->orderBy('order_item_id')->lockForUpdate()->get());
            $order->setRelation('history', $order->history()->lockForUpdate()->get());
        } else $order->loadMissing(['items', 'history']);
        $shortages = app(OrderShortages::class);
        $shortageLines = $shortages->lines($order);
        $items = [];
        foreach ($order->items as $item) {
            $items[] = [...$item->only([
                'order_item_id', 'store_inventory_id', 'product_name', 'sku', 'size', 'selling_unit',
                'quantity', 'unit_price_centavos', 'line_total_centavos',
                'prepared_qty', 'prepared_by_user_id', 'prepared_at',
            ]), 'shortage' => $shortages->present($shortageLines->get($item->order_item_id)),
                'picking_batches' => $includeOperations ? app(BatchStock::class)->pickingData($item) : []];
        }
        $history = [];
        foreach ($order->history as $entry) {
            $history[] = [
                'id' => $entry->id, 'changed_by_user_id' => $entry->changed_by_user_id,
                'previous_status' => $entry->previous_status, 'new_status' => $entry->new_status,
                'note' => $entry->note, 'created_at' => $entry->created_at->toIso8601String(),
            ];
        }
        return [
            'order_id' => $order->order_id, 'order_reference' => OrderReference::format($order->order_id), 'store_id' => $order->store_id,
            'store_name' => $order->store_name, 'store_address' => $order->store_address,
            'store_logo_url' => \App\Models\Store::find($order->store_id)?->logo_url,
            'shopper_name' => $order->shopper_name, 'status' => $order->status,
            'payment_method' => $order->payment_method, 'payment_status' => $order->payment_status,
            'reservation_status' => $order->reservation_status,
            'subtotal_centavos' => $order->subtotal_centavos, 'service_fee_centavos' => $order->service_fee_centavos,
            'total_centavos' => $order->total_centavos, 'currency' => $order->currency,
            'tax_snapshot' => $order->tax_snapshot, 'accounting_context' => $order->accounting_context,
            'service_fee_policy' => $order->service_fee_policy,
            'created_at' => $order->created_at->toIso8601String(),
            'updated_at' => $order->updated_at->toIso8601String(),
            'canceled_at' => $order->canceled_at?->toIso8601String(),
            'completed_at' => $order->completed_at?->toIso8601String(),
            'pickup_window_start_at' => $order->pickup_window_start_at?->toIso8601String(),
            'pickup_window_end_at' => $order->pickup_window_end_at?->toIso8601String(),
            'claim_expires_at' => $order->claim_expires_at?->toIso8601String(),
            'claim_status' => $order->claim_status, 'refund_status' => $order->refund_status,
            'needs_shortage_resolution' => $shortageLines->contains(fn ($line) => $line->status !== 'accepted'),
            'pickup_schedule_review_required' => (bool) $order->pickup_schedule_review_required,
            'unclaimed_reason' => $order->unclaimed_reason, 'ready_at' => $order->ready_at?->toIso8601String(),
            'items' => $items, 'history' => $history,
            'single_preparer' => $includeOperations && $order->usesSinglePreparer(),
            'substitution_log' => $includeOperations && Schema::hasColumn('order_preparation_logs', 'substitution_note')
                ? DB::table('order_preparation_logs as l')->join('order_items as i', 'i.order_item_id', '=', 'l.order_item_id')
                    ->where('i.order_id', $order->order_id)->whereNotNull('l.substitution_note')->orderByDesc('l.id')
                    ->limit(100)->get(['l.id', 'i.product_name', 'l.substitution_note', 'l.created_at']) : [],
            'preparation_roles' => $includeOperations && Schema::hasTable('active_order_worker_roles') ? [
                'active' => DB::table('active_order_worker_roles as r')->join('worker_assignments as a', 'a.assignment_id', '=', 'r.assignment_id')
                    ->where('r.order_id', $order->order_id)->orderBy('r.role')->get(['r.role', 'r.assignment_id', 'r.worker_id', 'a.worker_name'])->toArray(),
                'verified' => DB::table('worker_role_contributions')->where('order_id', $order->order_id)->orderBy('role')->get(['role', 'worker_id', 'worker_name', 'verified_at'])->toArray(),
            ] : null,
            'incentive_enrollment' => $includeOperations && Schema::hasTable('worker_incentive_commitments')
                ? DB::table('worker_incentive_commitments')->where('order_id', $order->order_id)->first(['status', 'reason', 'requires_funding']) : null,
            'pickup' => $this->pickupSummary($order, $includeOperations),
            'payment_checkout' => $order->payment_method === 'digital' && Schema::hasTable('payment_checkout_attempts')
                && ($attempt = \App\Models\PaymentCheckoutAttempt::where('order_id', $order->order_id)->first())
                ? app(PaymentCheckout::class)->publicAttempt($attempt) : null,
            'assignments' => $includeOperations && Schema::hasTable('worker_assignments') ? \App\Models\WorkerAssignment::where('order_id', $order->order_id)->orderBy('assignment_id')->lockForUpdate()->get([
                'assignment_id', 'worker_id', 'worker_name', 'task_type', 'status', 'assigned_by_user_id', 'assigned_at',
                'completed_by_user_id', 'completed_at', 'canceled_by_user_id', 'canceled_at', 'completion_note', 'cancellation_reason', 'role_schema_version',
            ])->toArray() : [],
        ];
    }

    public function pickupSummary(Order $order, bool $staff = false): array
    {
        $summary = [
            'enabled' => $order->pickup_window_start_at !== null,
            'verified_at' => null, 'claimant_name' => null,
            'payment_valid' => false, 'payment_confirmed_at' => null, 'handed_over_at' => null, 'expires_at' => null,
        ];
        if (!Schema::hasTable('pickup_verifications')) return $summary;
        $verified = DB::table('pickup_verifications')->where('order_id', $order->order_id)->first();
        $payment = DB::table('order_payments')->where('order_id', $order->order_id)->first();
        $handover = DB::table('order_handovers')->where('order_id', $order->order_id)->first();
        $credential = PickupCredential::where('order_id', $order->order_id)->whereNull('revoked_at')->latest('id')->first();
        $summary['payment_valid'] = app(PaymentEvidence::class)->valid($order, $payment);
        $summary['verified_at'] = $verified?->verified_at;
        $summary['claimant_name'] = $verified?->claimant_name;
        $summary['payment_confirmed_at'] = $payment?->confirmed_at;
        if ($staff) { $summary['cashier_name'] = $payment?->cashier_name; $summary['cashier_code'] = $payment?->cashier_code; }
        $summary['handed_over_at'] = $handover?->handed_over_at;
        $summary['expires_at'] = $credential?->expires_at->toIso8601String();
        return $summary;
    }
}
