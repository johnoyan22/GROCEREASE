<?php

namespace App\Services;

use App\Models\Store;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;

class NearbyStores
{
    public const EARTH_RADIUS_M = 6371008.8;

    public function requireSchema(): void
    {
        abort_unless(Schema::hasColumn('stores', 'location_confirmed_at'), 503, 'Store locations are awaiting database setup.');
    }

    public function radius(): int
    {
        $radius = (string) config('nearby.radius_m');
        abort_unless(in_array($radius, ['50', '100'], true), 503, 'Nearby discovery is not configured for a supported radius.');

        return (int) $radius;
    }

    public function distance(float $lat1, float $lng1, float $lat2, float $lng2): float
    {
        if (! StoreCoordinates::valid($lat1, $lng1) || ! StoreCoordinates::valid($lat2, $lng2)) {
            throw new InvalidArgumentException('Invalid coordinates.');
        }
        $dLat = deg2rad($lat2 - $lat1);
        $dLng = deg2rad($lng2 - $lng1);
        $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;

        return self::EARTH_RADIUS_M * 2 * asin(sqrt(min(1.0, max(0.0, $a))));
    }

    public function publicData(Store $store): array
    {
        $ready = $store->location_confirmed_at !== null && StoreCoordinates::valid($store->latitude, $store->longitude);
        $hours = $store->operating_hours;
        $now = CarbonImmutable::now(PickupScheduling::TIMEZONE);
        $period = is_array($hours) ? ($hours[$now->isoWeekday()] ?? null) : null;
        $opening = 'unknown';
        if (is_array($hours) && count($hours) === 7) {
            if ($period === null) {
                $opening = 'closed';
            } elseif (is_array($period) && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/D', $period['opens_at'] ?? '') && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/D', $period['closes_at'] ?? '') && $period['opens_at'] < $period['closes_at']) {
                $opening = $now->format('H:i') >= $period['opens_at'] && $now->format('H:i') < $period['closes_at'] ? 'open' : 'closed';
            }
        }

        return ['store_id' => $store->store_id, 'store_name' => $store->store_name, 'address' => $store->address, 'logo_url' => $store->logo_url,
            'is_demo' => $store->is_demo, 'location_ready' => $ready,
            'latitude' => $ready ? (float) $store->latitude : null, 'longitude' => $ready ? (float) $store->longitude : null,
            'opening_status' => app(PickupScheduling::class)->temporarilyClosed($store) ? 'temporarily_closed' : $opening];
    }

    public function find(float $latitude, float $longitude): array
    {
        if (! StoreCoordinates::valid($latitude, $longitude)) {
            throw new InvalidArgumentException('Invalid coordinates.');
        }
        $this->requireSchema();
        $radius = $this->radius();
        $latDelta = rad2deg($radius / self::EARTH_RADIUS_M);
        $minLat = max(-90, $latitude - $latDelta);
        $maxLat = min(90, $latitude + $latDelta);
        // Enclose the spherical cap, including antimeridian/pole crossings.
        $lngDelta = ($minLat <= -90 || $maxLat >= 90) ? 180 : rad2deg(asin(min(1, sin($radius / self::EARTH_RADIUS_M) / cos(deg2rad($latitude)))));
        $query = Store::active()->whereNotNull('location_confirmed_at')->whereBetween('latitude', [$minLat - 1e-10, $maxLat + 1e-10])->whereBetween('longitude', [-180, 180]);
        if ($lngDelta < 180) {
            $low = $longitude - $lngDelta - 1e-10;
            $high = $longitude + $lngDelta + 1e-10;
            if ($low < -180) {
                $query->where(fn ($q) => $q->where('longitude', '>=', $low + 360)->orWhere('longitude', '<=', $high));
            } elseif ($high > 180) {
                $query->where(fn ($q) => $q->where('longitude', '>=', $low)->orWhere('longitude', '<=', $high - 360));
            } else {
                $query->whereBetween('longitude', [$low, $high]);
            }
        }
        $matches = [];
        foreach ($query->orderBy('store_id')->lazy(100) as $store) {
            if (! StoreCoordinates::valid($store->latitude, $store->longitude)) {
                continue;
            }
            $distance = $this->distance($latitude, $longitude, (float) $store->latitude, (float) $store->longitude);
            // One micrometre tolerance for floating-point boundary arithmetic, not a wider search radius.
            if ($distance <= $radius + 1e-6) {
                $matches[] = $this->publicData($store) + ['distance_m' => $distance];
            }
        }
        usort($matches, fn ($a, $b) => [round($a['distance_m'], 6), $a['store_id']] <=> [round($b['distance_m'], 6), $b['store_id']]);
        $limit = min(20, max(1, (int) config('nearby.max_results', 20)));

        return ['radius_m' => $radius, 'stores' => array_slice($matches, 0, $limit), 'has_more' => count($matches) > $limit];
    }
}
