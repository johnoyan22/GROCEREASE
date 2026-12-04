<?php

namespace App\Services;

use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

class ShopperPush
{
    public function available(): bool
    {
        return (bool) config('webpush.subject') && (bool) config('webpush.publicKey') && (bool) config('webpush.privateKey')
            && Schema::hasTable('shopper_push_deliveries');
    }

    public function validEndpoint(string $endpoint): bool
    {
        $url = parse_url($endpoint);
        return ($url['scheme'] ?? null) === 'https' && isset($url['path']) && !isset($url['user']) && !isset($url['pass'])
            && !isset($url['port']) && !isset($url['fragment'])
            && in_array($url['host'] ?? '', ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'], true);
    }

    public function revoke(int $user, ?string $device): void
    {
        if ($device && Schema::hasTable('shopper_push_subscriptions')) {
            DB::table('shopper_push_subscriptions')->where('user_id', $user)->where('device_hash', hash('sha256', $device))->delete();
        }
    }

    public function enqueue(int $order, int $user, string $type): void
    {
        if (!$this->title($type) || !$this->available()) return;
        $notification = DB::table('order_notifications')->where(['order_id' => $order, 'user_id' => $user, 'type' => $type])->value('id');
        foreach (DB::table('shopper_push_subscriptions')->where('user_id', $user)->lockForUpdate()->pluck('id') as $subscription) {
            DB::table('shopper_push_deliveries')->insertOrIgnore([
                'subscription_id' => $subscription, 'notification_id' => $notification, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    public function deliver(): array
    {
        $counts = ['sent' => 0, 'expired' => 0, 'failed' => 0, 'skipped' => 0];
        if (!$this->available()) return $counts;
        $client = new WebPush(['VAPID' => config('webpush')], ['TTL' => 300], 8, ['allow_redirects' => false]);
        foreach (DB::table('shopper_push_deliveries')->where('status', 'pending')->orderBy('id')->limit(50)->pluck('id') as $id) {
            // Claim once before network I/O. An ambiguous provider response must not send a duplicate.
            if (!DB::table('shopper_push_deliveries')->where(['id' => $id, 'status' => 'pending'])->update(['status' => 'claimed', 'updated_at' => now()])) continue;
            $status = 'skipped';
            $row = DB::table('shopper_push_deliveries as d')
                ->join('shopper_push_subscriptions as s', 's.id', '=', 'd.subscription_id')
                ->join('order_notifications as n', 'n.id', '=', 'd.notification_id')
                ->join('users as u', 'u.id', '=', 's.user_id')->join('roles as r', 'r.role_id', '=', 'u.role_id')->whereColumn('s.user_id', 'n.user_id')
                ->where('u.account_status', 'active')->where('r.slug', 'shopper')->where('d.id', $id)
                ->first(['s.subscription', 's.id as subscription_id', 'n.order_id', 'n.type', 'n.created_at']);
            if ($row && now()->subMinutes(10)->lte($row->created_at)) {
                try {
                    $data = json_decode(Crypt::decryptString($row->subscription), true, flags: JSON_THROW_ON_ERROR);
                    if ($this->validEndpoint($data['endpoint'])) {
                        $response = $client->sendOneNotification(Subscription::create($data), json_encode([
                            'title' => 'GrocerEase', 'body' => $this->title($row->type),
                            'order' => (string) $row->order_id, 'tag' => 'order-event-'.$id,
                        ], JSON_THROW_ON_ERROR));
                        $status = $response->isSuccess() ? 'sent' : ($response->isSubscriptionExpired() ? 'expired' : 'failed');
                        if ($status === 'expired') DB::table('shopper_push_subscriptions')->where('id', $row->subscription_id)
                            ->where('subscription', $row->subscription)->delete();
                    }
                } catch (\Throwable) {
                    $status = 'failed';
                }
            }
            $counts[$status]++;
            DB::table('shopper_push_deliveries')->where('id', $id)->update(['status' => $status, 'updated_at' => now()]);
        }
        return $counts;
    }

    private function title(string $type): ?string
    {
        if (str_starts_with($type, 'substitution_')) return 'A substitute needs your decision.';
        return match ($type) {
            'status_ready_for_pickup' => 'Your order is ready for pickup.',
            'status_canceled', 'digital_canceled', 'digital_expired' => 'Your order was cancelled.',
            default => null,
        };
    }
}
