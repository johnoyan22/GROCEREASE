<?php

namespace App\Services\AiRecommendation;

use App\Models\Store;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

class SelectedStore
{
    public function select(Request $request, int $storeId): Store
    {
        $store = Store::active()->findOrFail($storeId);
        if (! $request->session()->has('shopper_ai_nonce')) {
            $request->session()->put('shopper_ai_nonce', (string) Str::uuid());
        }
        $key = $this->key($request);
        $current = Cache::get($key);
        if (! is_array($current) || ($current['store_id'] ?? null) !== $storeId) {
            $old = $request->session()->get('shopper_selected_store');
            if (is_array($old) && isset($old['store_id'])) {
                app(ConversationContext::class)->clear($request, (int) $old['store_id']);
            }
            $current = ['user_id' => $request->user()->id, 'store_id' => $storeId, 'epoch' => (string) Str::uuid()];
        }
        Cache::put($key, $current, now()->addHours(2));
        $request->session()->put('shopper_selected_store', $current);

        return $store;
    }

    public function require(Request $request, int $storeId): Store
    {
        $selection = $request->session()->get('shopper_selected_store');
        $latest = Cache::get($this->key($request));
        abort_unless(is_array($latest) && is_array($selection) && ($latest['epoch'] ?? null) === ($selection['epoch'] ?? null) && ($latest['store_id'] ?? null) === $storeId, 409, 'Your selected supermarket changed or expired. Refresh Browse Products.');
        abort_unless(is_array($selection) && ($selection['user_id'] ?? null) === $request->user()->id
            && ($selection['store_id'] ?? null) === $storeId, 409, 'Select this supermarket in Browse Products before requesting recommendations. Your store selection may have changed in another tab.');

        return Store::active()->findOrFail($storeId);
    }

    private function key(Request $r): string
    {
        return 'ai-store-selection:'.hash('sha256', $r->user()->id.':'.$r->session()->get('shopper_ai_nonce', 'missing'));
    }
}
