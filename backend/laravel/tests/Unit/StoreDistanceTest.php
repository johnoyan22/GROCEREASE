<?php

namespace Tests\Unit;

use App\Services\NearbyStores;
use App\Services\StoreCoordinates;
use PHPUnit\Framework\TestCase;

class StoreDistanceTest extends TestCase
{
    public function test_haversine_handles_zero_poles_antimeridian_and_symmetry(): void
    {
        $service = new NearbyStores;
        $this->assertSame(0.0, $service->distance(0, 0, 0, 0));
        $this->assertEqualsWithDelta(111195.08, $service->distance(0, 0, 1, 0), 0.01);
        $this->assertEqualsWithDelta(22.239, $service->distance(0, 179.9999, 0, -179.9999), 0.001);
        $this->assertEqualsWithDelta(0, $service->distance(90, 0, 90, 180), 0.000001);
        $this->assertEqualsWithDelta($service->distance(10, 123, -20, -179), $service->distance(-20, -179, 10, 123), 0.000001);
        foreach ([[NAN, 0], [INF, 0], [0, -INF], [null, 0], [91, 0], [0, 181], [true, 0]] as [$lat,$lng]) {
            $this->assertFalse(StoreCoordinates::valid($lat,$lng));
        }
    }
}
