<?php

namespace App\Services;

use App\Models\Order;
use Illuminate\Support\Facades\DB;

class OrderNotifications
{
    public function notify(Order $order, string $type, string $message): void
    {
        $created = DB::table('order_notifications')->insertOrIgnore([
            'user_id' => $order->shopper_user_id, 'order_id' => $order->order_id,
            'type' => $type, 'message' => $message, 'created_at' => now(), 'updated_at' => now(),
        ]);
        if ($created) {
            app(ShopperPush::class)->enqueue($order->order_id, $order->shopper_user_id, $type);
            $activity = match ($type) {
                'digital_paid' => 'Digital payment verified',
                'paid_unclaimed' => 'Paid order unclaimed',
                default => null,
            };
            if ($activity) app(StaffActivity::class)->order($order, null, $activity);
        }
    }
}
