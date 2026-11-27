<?php

namespace App\Services\AiRecommendation;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

class ConversationContext
{
    private function key(Request $r, int $store): string
    {
        $epoch = $r->session()->get('shopper_selected_store.epoch', 'legacy');

        return 'ai-meal-context:'.hash('sha256', $r->user()->id.':'.$r->session()->get('shopper_ai_nonce', 'missing').':'.$store.':'.$epoch);
    }

    public function get(Request $r, int $store): ?array
    {
        $value = Cache::get($this->key($r, $store));

        return is_array($value) ? $value : null;
    }

    public function save(Request $r, int $store, array $intent, array $result): void
    {
        // Structured constraints only, no transcript, image bytes, names, orders or credentials.
        Cache::put($this->key($r, $store), ['intent' => $intent, 'product_ids' => array_slice(array_column($result['items'] ?? [], 'product_id'), 0, 12), 'total_centavos' => $result['checkout_estimate_centavos'] ?? $result['subtotal_centavos'] ?? null, 'image_pending' => $result['needs_confirmation'] ?? false], now()->addMinutes(30));
    }

    public function begin(Request $r, int $store): string
    {
        $token = (string) Str::uuid();
        Cache::put($this->key($r, $store).':request', $token, now()->addMinutes(30));

        return $token;
    }

    public function requireCurrent(Request $r, int $store, string $token): void
    {
        abort_unless(Cache::get($this->key($r, $store).':request') === $token, 409, 'This meal request was replaced or cleared. Send your latest request again.');
    }

    public function clear(Request $r, int $store): void
    {
        Cache::forget($this->key($r,$store));
        $this->begin($r,$store);
    }
}
