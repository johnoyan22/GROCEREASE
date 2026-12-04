<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Services\OrderNotifications;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\TransactionTestCase;

class ShopperPushTest extends TransactionTestCase
{
    public function test_opt_in_outbox_is_deduplicated_and_logout_revokes_only_this_device(): void
    {
        config(['webpush.subject' => 'mailto:qa@example.test', 'webpush.publicKey' => 'fixture-public', 'webpush.privateKey' => 'fixture-private']);
        $route = '/api/shopper/push-subscription';
        $device = (string) Str::uuid();
        $otherDevice = (string) Str::uuid();
        $input = ['device' => $device, 'subscription' => [
            'endpoint' => 'https://fcm.googleapis.com/fcm/send/test-fixture',
            'keys' => ['p256dh' => str_repeat('A', 87), 'auth' => str_repeat('A', 22)],
        ]];
        $this->signIn($this->supervisor)->putJson($route, $input)->assertForbidden();
        $this->signIn($this->shopper)->getJson($route.'?device='.$device)->assertOk()->assertJsonPath('enabled', false);
        $this->putJson($route, $input)->assertOk()->assertJsonPath('enabled', true);
        $this->getJson($route.'?device='.$device)->assertOk()->assertJsonPath('enabled', true)->assertDontSee('fixture-private');
        $this->assertStringNotContainsString('test-fixture', DB::table('shopper_push_subscriptions')->value('subscription'));
        $input['subscription']['endpoint'] = 'https://localhost/push';
        $this->putJson($route, $input)->assertUnprocessable();
        $input['device'] = $otherDevice;
        $input['subscription']['endpoint'] = 'https://web.push.apple.com/test';
        $this->putJson($route, $input)->assertOk();
        $notice = app(OrderNotifications::class);
        $order = Order::findOrFail($this->orderId);
        $notice->notify($order, 'substitution_1', 'Decision needed');
        $notice->notify($order, 'substitution_1', 'Retry');
        $notice->notify($order, 'status_ready_for_pickup', 'Ready');
        $notice->notify($order, 'status_canceled', 'Cancelled');
        $notice->notify($order, 'pickup_window_open', 'In-app only');
        $this->assertDatabaseCount('order_notifications', 4);
        $this->assertDatabaseCount('shopper_push_deliveries', 6);
        $this->signIn($this->other)->deleteJson($route, ['device' => $device])->assertOk();
        $this->assertDatabaseCount('shopper_push_subscriptions', 2);
        $this->signIn($this->shopper)->withHeader('Origin', 'http://localhost:5173')->postJson('/api/logout', ['push_device' => $device])->assertOk();
        $this->assertDatabaseCount('shopper_push_subscriptions', 1);
        $this->assertDatabaseCount('shopper_push_deliveries', 3);
        $this->assertDatabaseHas('shopper_push_subscriptions', ['device_hash' => hash('sha256', $otherDevice)]);
    }
}
