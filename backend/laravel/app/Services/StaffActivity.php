<?php

namespace App\Services;

use App\Models\Order;
use App\Models\StoreInventory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class StaffActivity
{
    public function product(StoreInventory $inventory, int $actorId, string $title): void
    {
        $this->record($inventory->store_id, $actorId, 'products', $title, $inventory->product->product_name);
    }

    public function order(Order $order, ?int $actorId, string $title): void
    {
        $this->record($order->store_id, $actorId, 'orders', $title, OrderReference::format($order->order_id));
    }

    private function record(int $storeId, ?int $actorId, string $area, string $title, string $subject): void
    {
        // During rollout, the activity migration can follow the code without blocking store operations.
        if (!Schema::hasTable('staff_activity_events')) return;

        DB::table('staff_activity_events')->insert([
            'store_id' => $storeId, 'actor_id' => $actorId, 'area' => $area,
            'title' => $title, 'subject' => $subject, 'created_at' => now(),
        ]);
    }
}
