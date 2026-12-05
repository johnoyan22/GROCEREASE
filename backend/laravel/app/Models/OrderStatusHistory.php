<?php

namespace App\Models;

use App\Services\StaffActivity;
use Illuminate\Database\Eloquent\Model;

class OrderStatusHistory extends Model
{
    protected $table = 'order_status_history';
    protected $fillable = ['order_id', 'changed_by_user_id', 'previous_status', 'new_status', 'note'];

    protected static function booted(): void
    {
        static::created(function (self $history) {
            $order = Order::findOrFail($history->order_id, ['order_id', 'store_id']);
            $title = match (true) {
                $history->previous_status === null => 'New order',
                $history->previous_status === $history->new_status => 'Order updated',
                default => 'Order '.str_replace('_', ' ', $history->new_status),
            };
            app(StaffActivity::class)->order($order, $history->changed_by_user_id, $title);
        });
    }
}
