<?php

namespace Tests\Feature;

use App\Models\Store;
use App\Services\NearbyStores;
use App\Services\StoreCoordinates;
use Tests\Support\TransactionTestCase;

class StoreDiscoveryTest extends TransactionTestCase
{
    private function point(Store $store, float $lat, float $lng): Store
    {
        $store->forceFill(['latitude' => $lat, 'longitude' => $lng, 'location_confirmed_at' => now(), 'is_demo' => true])->save();

        return $store;
    }

    private function lookup(mixed $lat = 0, mixed $lng = 0)
    {
        return $this->postJson('/api/public/stores/nearby', ['latitude' => $lat, 'longitude' => $lng]);
    }

    public function test_confirmed_coordinates_support_zero_and_preserve_legacy_records(): void
    {
        $this->signIn($this->admin)->postJson('/api/admin/stores', ['store_name' => 'DEMO Zero', 'address' => 'Test origin', 'latitude' => 0, 'longitude' => 0, 'location_confirmed' => true])->assertCreated()->assertJsonPath('store.location_ready', true)->assertJsonPath('store.latitude', '0.0000000');
        $this->lookup()->assertOk()->assertJsonCount(1, 'stores')->assertJsonPath('stores.0.distance_m', 0)->assertJsonPath('stores.0.is_demo', true);
        $this->getJson('/api/public/stores')->assertOk()->assertJsonCount(3, 'stores');
        $this->signIn($this->admin)->putJson('/api/admin/stores/'.$this->store->store_id, ['store_name' => 'Legacy renamed', 'address' => 'Legacy location pending'])->assertOk()->assertJsonPath('store.location_ready', false);
        $this->assertDatabaseHas('orders', ['order_id' => $this->orderId, 'store_id' => $this->store->store_id]);
    }

    public function test_invalid_unpaired_nonfinite_and_unconfirmed_locations_are_rejected(): void
    {
        $this->signIn($this->admin);
        foreach ([['latitude' => 0], ['longitude' => 0], ['latitude' => null], ['latitude' => 91, 'longitude' => 0], ['latitude' => 0, 'longitude' => 181], ['latitude' => 'NaN', 'longitude' => 0], ['latitude' => '1e309', 'longitude' => 0], ['latitude' => 0, 'longitude' => 0, 'location_confirmed' => false]] as $bad) {
            $this->postJson('/api/admin/stores', $bad + ['store_name' => 'Invalid', 'address' => 'Test', 'location_confirmed' => true])->assertUnprocessable();
        }
        foreach ([[null, 0], [0, null], ['INF', 0], [-91, 0], [0, -181], ['1e309', 0]] as [$lat,$lng]) {
            $this->lookup($lat, $lng)->assertUnprocessable();
        }
        $this->postJson('/api/public/stores/nearby', ['latitude' => 0, 'longitude' => 0, 'radius' => 5000])->assertUnprocessable();
        $this->signIn($this->shopper)->putJson('/api/admin/stores/'.$this->store->store_id, ['store_name' => 'Forbidden', 'address' => 'Test', 'latitude' => 0, 'longitude' => 0, 'location_confirmed' => true])->assertForbidden();
    }

    public function test_radius_sorting_boundaries_ties_inactive_and_unconfirmed_locations(): void
    {
        $this->point($this->store, 0, 0.0003);
        $this->point($this->otherStore, 0, -0.0003);
        $far = Store::create(['store_name' => 'DEMO 80 metres', 'address' => 'Test']);
        $this->point($far, 0, 0.00072);
        $outside = Store::create(['store_name' => 'DEMO outside', 'address' => 'Test']);
        $this->point($outside, 0, 0.001);
        $inactive = Store::create(['store_name' => 'Inactive', 'address' => 'Test', 'status' => 'inactive']);
        $this->point($inactive, 0, 0);
        Store::create(['store_name' => 'Unconfirmed', 'address' => 'Test', 'latitude' => 0, 'longitude' => 0]);
        $r = $this->lookup()->assertOk()->assertJsonPath('radius_m', 100)->json('stores');
        $this->assertSame([$this->store->store_id, $this->otherStore->store_id, $far->store_id], array_column($r, 'store_id'));
        config(['nearby.radius_m' => 50]);
        $this->lookup()->assertOk()->assertJsonCount(2, 'stores')->assertJsonPath('radius_m', 50);
        config(['nearby.radius_m' => 100]);
        $this->point($this->store, 0, 0);
        $this->otherStore->update(['status' => 'inactive']);
        $far->update(['status' => 'inactive']);
        $atBoundary = rad2deg(100 / NearbyStores::EARTH_RADIUS_M);
        $this->lookup($atBoundary, 0)->assertOk()->assertJsonCount(1, 'stores');
        $this->lookup(rad2deg(100.01 / NearbyStores::EARTH_RADIUS_M), 0)->assertOk()->assertJsonCount(0, 'stores');
        config(['nearby.radius_m' => 500]);
        $this->lookup()->assertStatus(503);
        $this->getJson('/api/public/stores')->assertOk();
    }

    public function test_public_lookup_is_bounded_read_only_and_does_not_select_a_store(): void
    {
        $this->point($this->store, 0, 0);
        for ($n = 0; $n < 23; $n++) {
            $this->point(Store::create(['store_name' => 'DEMO '.sprintf('%02d', $n), 'address' => 'Public fixture']), 0, 0);
        }
        $this->getJson('/api/public/stores')->assertOk()->assertJsonCount(20, 'stores')->assertJsonPath('has_more', true)->assertJsonMissingPath('stores.0.assigned_staff_count');
        $this->getJson('/api/public/stores?page=2')->assertOk()->assertJsonCount(5, 'stores');
        $this->getJson('/api/public/stores?q=DEMO%2007')->assertOk()->assertJsonCount(1, 'stores');
        $this->lookup()->assertOk()->assertJsonCount(20, 'stores')->assertJsonPath('has_more', true)->assertHeader('Cache-Control', 'no-store, private');
        $this->withHeader('Origin', 'http://localhost:5173')->signIn($this->shopper)->getJson('/api/shopper/stores/'.$this->store->store_id.'/ai-recommendations')->assertConflict();
        $this->assertDatabaseCount('orders', 1);
        $this->store->update(['status' => 'inactive']);
        $this->getJson('/api/public/stores/'.$this->store->store_id)->assertNotFound();
    }

    public function test_coordinate_edits_require_confirmation_and_status_edits_cannot_change_locations(): void
    {
        $this->point($this->store, 0, 0);
        $path = '/api/admin/stores/'.$this->store->store_id;
        $this->signIn($this->admin)->putJson($path, ['store_name' => 'Renamed', 'address' => 'Same'])->assertOk()->assertJsonPath('store.location_ready', true);
        $this->putJson($path, ['store_name' => 'Renamed', 'address' => 'Same', 'latitude' => 1, 'longitude' => 1])->assertUnprocessable();
        $this->putJson($path.'/status', ['status' => 'inactive', 'latitude' => 1, 'longitude' => 1])->assertUnprocessable();
        $this->putJson($path, ['store_name' => 'Renamed', 'address' => 'Same', 'latitude' => null, 'longitude' => null, 'location_confirmed' => false])->assertOk()->assertJsonPath('store.location_ready', false);
        $this->assertTrue(StoreCoordinates::valid(-90, -180));
        $this->assertTrue(StoreCoordinates::valid(90, 180));
    }

    public function test_closed_store_discovery_does_not_override_checkout_and_coordinates_are_not_a_geofence(): void
    {
        $this->point($this->store, 0, 0);
        $this->store->forceFill(['operating_hours' => array_fill(1, 7, null)])->save();
        $this->lookup()->assertOk()->assertJsonPath('stores.0.opening_status', 'closed');
        $this->signIn($this->shopper)->postJson('/api/shopper/checkout/quote', $this->cart())->assertUnprocessable();
        $this->store->forceFill(['operating_hours' => array_fill(1, 7, ['opens_at' => '00:00', 'closes_at' => '23:59']), 'latitude' => null, 'longitude' => null, 'location_confirmed_at' => null])->save();
        $this->postJson('/api/shopper/checkout/quote', $this->cart())->assertOk();
    }

    public function test_anonymous_discovery_is_rate_limited_and_crosses_the_antimeridian_safely(): void
    {
        $this->point($this->store, 0, 179.9999);
        $this->point($this->otherStore, 0, -179.9999);
        $this->withHeader('Origin', 'http://localhost:5173')->postJson('/api/logout')->assertOk();
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/user')->assertUnauthorized();
        $r = $this->lookup(0, 180)->assertOk()->assertJsonCount(2, 'stores')->json('stores');
        $this->assertSame([$this->store->store_id, $this->otherStore->store_id], array_column($r, 'store_id'));
        $this->getJson('/api/public/stores/'.$this->store->store_id)->assertOk()->assertJsonPath('store.location_ready', true);
        for ($i = 0; $i < 58; $i++) {
            $this->lookup(0, 180)->assertOk();
        }
        $this->lookup(0, 180)->assertTooManyRequests();
    }
}
