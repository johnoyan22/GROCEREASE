<?php

namespace App\Services;

use App\Models\Order;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class SupervisorOrderQueue
{
    public function filter(Builder $query, string $queue): Builder
    {
        if (in_array($queue, ['active', 'waiting', 'preparing', 'ready', 'schedule_reviews'], true)) $query->active();
        if ($queue === 'waiting') $query->where('status', 'waiting');
        if ($queue === 'preparing') $query->where('status', 'preparing');
        if ($queue === 'ready') $query->where('status', 'ready_for_pickup')->where('pickup_schedule_review_required', false)
            ->where(fn ($q) => $q->where('payment_method', 'cash_on_pickup')->orWhere('payment_status', 'paid'));
        if ($queue === 'schedule_reviews') $query->where('pickup_schedule_review_required', true);
        if ($queue === 'resolutions') $query->where(fn ($q) => $q->whereIn('claim_status', ['no_show', 'unclaimed_pending_resolution'])
            ->orWhereIn('refund_status', ['pending_decision', 'pending', 'completed', 'declined'])
            ->orWhereExists(fn ($d) => $d->selectRaw('1')->from('order_dispositions')->whereColumn('order_dispositions.order_id', 'orders.order_id'))
            ->orWhereExists($this->shortageQuery(...)));
        return $query;
    }

    public function shortageQuery($query)
    {
        return $query->selectRaw('1')->from('order_item_shortages')->whereColumn('order_item_shortages.order_id', 'orders.order_id')
            ->where('status', '<>', 'accepted');
    }

    public function actions(Order $order, array $pickup): array
    {
        $active = in_array($order->status, ['waiting', 'preparing', 'ready_for_pickup'], true)
            && in_array($order->claim_status, ['awaiting_preparation', 'claimable'], true) && $order->reservation_status === 'active';
        $deadline = $order->claim_expires_at ?? ($order->payment_method === 'cash_on_pickup' ? $order->scheduled_store_closes_at : null);
        $reschedule = $active && (!$deadline || $deadline->isFuture()) && !$pickup['verified_at']
            && !DB::table('cop_strikes')->where('order_id', $order->order_id)->exists();
        $pickupAllowed = $active && $order->status === 'ready_for_pickup' && $order->claim_status === 'claimable'
            && !$order->pickup_schedule_review_required && (!$deadline || $deadline->isFuture())
            && ($order->payment_method === 'cash_on_pickup' || ($order->payment_status === 'paid' && $pickup['payment_valid']));
        $shortage = $order->status === 'preparing' && app(OrderShortages::class)->unresolved($order);
        return ['can_reschedule' => $reschedule, 'can_open_pickup' => $pickupAllowed && !$shortage, 'needs_shortage_resolution' => $shortage,
            'can_resell' => $order->claim_status === 'no_show' && $order->payment_status === 'unpaid' && $order->reservation_status === 'active',
            'can_request_refund_review' => $order->payment_status === 'paid' && (
                ($order->claim_status === 'unclaimed_pending_resolution' && $order->refund_status === 'pending_decision')
                || ($shortage && $order->refund_status === 'not_required'))];
    }
}
