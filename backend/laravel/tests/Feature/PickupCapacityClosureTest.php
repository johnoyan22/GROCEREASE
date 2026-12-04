<?php

namespace Tests\Feature;

use Illuminate\Support\Str;
use Tests\Support\TransactionTestCase;

class PickupCapacityClosureTest extends TransactionTestCase
{
    public function test_last_pickup_place_is_reserved_at_submission_and_released_on_cancellation(): void
    {
        $this->store->forceFill(['pickup_window_capacity' => 2])->save();
        $cart = $this->cart();
        $shopperQuote = $this->signIn($this->shopper)->postJson('/api/shopper/checkout/quote', $cart)->assertOk()->json('quote_token');
        $otherQuote = $this->signIn($this->other)->postJson('/api/shopper/checkout/quote', $cart)->assertOk()->json('quote_token');
        $shopperOrder = $this->signIn($this->shopper)->postJson('/api/shopper/orders', [
            ...$cart, 'quote_token' => $shopperQuote, 'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->json('order.order_id');
        $otherOrder = [...$cart, 'quote_token' => $otherQuote, 'idempotency_key' => (string) Str::uuid()];
        $this->signIn($this->other)->postJson('/api/shopper/orders', $otherOrder)->assertUnprocessable()->assertJsonValidationErrors('pickup_start');
        $this->signIn($this->shopper)->putJson('/api/shopper/orders/'.$shopperOrder.'/cancellation', ['reason' => 'Schedule changed'])->assertOk();
        $this->signIn($this->other)->postJson('/api/shopper/orders', $otherOrder)->assertCreated();
        $this->assertDatabaseCount('orders', 3);
    }

    public function test_today_and_future_closures_are_store_scoped_and_removable(): void
    {
        $store = $this->store->store_id;
        $today = now('Asia/Manila')->toDateString();
        $tomorrow = $this->cart()['pickup_date'];
        $path = '/api/supervisor/pickup-closures';
        $this->signIn($this->supervisor)->postJson($path, ['whole_store_closed' => true, 'date' => $tomorrow])->assertOk()
            ->assertJsonPath('newly_affected_order_ids.0', $this->orderId);
        $catalog = '/api/shopper/stores/'.$store.'/products';
        $this->signIn($this->shopper)->getJson($catalog)->assertOk()->assertJsonPath('store.temporarily_closed', false);
        $this->postJson('/api/shopper/checkout/quote', $this->cart())->assertUnprocessable()->assertJsonValidationErrors('pickup_date');
        $this->signIn($this->supervisor)->postJson($path, ['whole_store_closed' => true, 'date' => $today])->assertOk();
        $this->signIn($this->shopper)->getJson($catalog)->assertOk()->assertJsonPath('store.temporarily_closed', true)->assertJsonCount(1, 'products');
        $this->getJson('/api/shopper/stores/'.$this->otherStore->store_id.'/products')->assertOk()->assertJsonPath('store.temporarily_closed', false);
        $this->signIn($this->foreign)->deleteJson($path, ['date' => $today])->assertNotFound();
        $this->signIn($this->supervisor)->deleteJson($path, ['date' => $today])->assertOk();
        $this->deleteJson($path, ['date' => $tomorrow])->assertOk();
        $this->signIn($this->shopper)->getJson($catalog)->assertOk()->assertJsonPath('store.temporarily_closed', false);
        $this->postJson('/api/shopper/checkout/quote', $this->cart())->assertOk();
        $this->signIn($this->supervisor)->postJson($path, ['date' => $today, 'reason' => 'Existing pickup-only flow'])->assertOk();
        $this->deleteJson($path, ['date' => $today])->assertNotFound();
        $this->signIn($this->shopper)->getJson($catalog)->assertOk()->assertJsonPath('store.temporarily_closed', false);
    }

    public function test_payment_preference_is_persisted_for_only_the_signed_in_shopper(): void
    {
        $route = '/api/shopper/payment-preference';
        $this->signIn($this->shopper)->putJson($route, ['preferred_payment_method' => 'card'])->assertOk();
        $this->signIn($this->shopper->fresh())->getJson('/api/user')->assertOk()->assertJsonPath('preferred_payment_method', 'card');
        $this->putJson($route, ['preferred_payment_method' => 'unknown'])->assertUnprocessable();
        $this->signIn($this->other->fresh())->getJson('/api/user')->assertOk()->assertJsonPath('preferred_payment_method', 'cash_on_pickup');
        $this->signIn($this->supervisor)->putJson($route, ['preferred_payment_method' => 'wallet'])->assertForbidden();
    }
}
