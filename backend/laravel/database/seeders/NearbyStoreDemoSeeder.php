<?php

namespace Database\Seeders;

use App\Models\Store;
use Illuminate\Database\Seeder;

class NearbyStoreDemoSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment(['local', 'testing'])) {
            throw new \RuntimeException('Nearby demo fixtures are restricted to local/testing.');
        }
        $data = json_decode(file_get_contents(database_path('data/nearby-store-demo.json')), true, 512, JSON_THROW_ON_ERROR);
        foreach ($data['stores'] as $row) {
            $store = Store::firstOrNew(['store_name' => $row['store_name'], 'is_demo' => true]);
            $store->forceFill($row + ['address' => 'Demonstration fixture, Cebu map starting area', 'status' => 'active', 'is_demo' => true, 'location_confirmed_at' => now()])->save();
        }
    }
}
