<?php

namespace App\Services;

use App\Models\{Category, InventoryAvailabilityLog, Product, Store, StoreInventory, User};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class InitialCatalog
{
    public function manifest(): array
    {
        return json_decode(file_get_contents(database_path('data/initial-products.json')), true, flags: JSON_THROW_ON_ERROR);
    }

    public function install(int $storeId, int $actorId, int $stock = 20): array
    {
        abort_unless($stock >= 0 && $stock <= 10000, 422, 'Initial quantity must be between 0 and 10,000 selling units.');
        abort_unless(Schema::hasTable('initial_catalog_setups'), 503, 'Apply the product-image migration before installing the catalog.');
        $manifest = $this->manifest();
        foreach ($manifest['items'] as $item) {
            $file = base_path('../../frontend/public/'.$item['image_path']);
            abort_unless(is_file($file) && hash_equals($item['image_sha256'], hash_file('sha256', $file)), 422, 'A catalog photo is missing or changed: '.$item['key']);
        }
        return DB::transaction(function () use ($storeId, $actorId, $stock, $manifest) {
            $actor = User::with('role')->whereKey($actorId)->lockForUpdate()->firstOrFail();
            abort_unless($actor->account_status === 'active' && $actor->role?->slug === 'admin', 403, 'An active Admin must authorize initial catalog setup.');
            $store = Store::whereKey($storeId)->lockForUpdate()->firstOrFail();
            abort_unless($store->status === Store::STATUS_ACTIVE, 409, 'Select an active store.');
            $existingRun = DB::table('initial_catalog_setups')->where(['store_id' => $storeId, 'version' => $manifest['version']])->lockForUpdate()->first();
            if ($existingRun) return json_decode($existingRun->result, true, flags: JSON_THROW_ON_ERROR) + ['already_installed' => true];

            $removed = [];
            $demoSkus = ['GE-DEMO-RICE-1KG', 'GE-DEMO-WATER-1L'];
            foreach (Product::where('store_id', $storeId)->whereIn('sku', $demoSkus)->orderBy('product_id')->lockForUpdate()->get() as $demo) {
                abort_unless(in_array($demo->product_name, ['Demo Jasmine Rice', 'Demo Drinking Water'], true), 409, 'A demo SKU has been repurposed; review it before removal.');
                $inventory = StoreInventory::where(['store_id' => $storeId, 'product_id' => $demo->product_id])->lockForUpdate()->firstOrFail();
                abort_unless($inventory->hard_stock_qty === 0 && $inventory->soft_stock_qty === 0, 409, 'A demo product still has stock or reservations. No catalog changes were applied.');
                $this->unreferenced($demo, $inventory);
                $removed[] = ['product' => $demo->getAttributes(), 'inventory' => $inventory->getAttributes()];
                $inventory->delete(); $demo->delete();
            }

            $created = $matched = 0; $categories = []; $products = [];
            foreach ($manifest['items'] as $item) {
                if (!isset($categories[$item['category']])) {
                    $category = Category::where(['store_id' => $storeId, 'name_key' => Category::nameKey($item['category'])])->lockForUpdate()->first();
                    if (!$category) {
                        $category = Category::create(['store_id' => $storeId, 'name' => $item['category'], 'status' => 'active', 'created_by_user_id' => $actorId, 'updated_by_user_id' => $actorId]);
                        DB::table('category_changes')->insert(['store_id' => $storeId, 'category_id' => $category->id, 'changed_by_user_id' => $actorId, 'action' => 'created',
                            'before' => null, 'after' => json_encode($category->only(['name', 'status'])), 'created_at' => now()]);
                    }
                    abort_unless($category->status === 'active', 409, 'An initial category is inactive. Review it before adding products.');
                    $categories[$item['category']] = $category;
                }
                $size = $item['size_amount'].' '.$item['size_unit'];
                $product = Product::where('store_id', $storeId)->where(fn ($q) => $q->where('initial_catalog_key', $item['key'])->orWhere(fn ($q) =>
                    $q->where('product_name', $item['name'])->where('size', $size)->where('selling_unit', $item['selling_unit'])))->lockForUpdate()->first();
                if ($product) {
                    // Keep current SKU, price, quantities, category and all existing receipt/order history.
                    $product->update(['image_path' => $item['image_path'], 'initial_catalog_key' => $item['key']]);
                    $matched++;
                } else {
                    $product = Product::create(['store_id' => $storeId, 'product_name' => $item['name'], 'category_id' => $categories[$item['category']]->id,
                        'size_amount' => $item['size_amount'], 'size_unit' => $item['size_unit'], 'size' => $size, 'selling_unit' => $item['selling_unit'],
                        'image_path' => $item['image_path'], 'initial_catalog_key' => $item['key']]);
                    $inventory = StoreInventory::create(['store_id' => $storeId, 'product_id' => $product->product_id, 'selling_price' => $item['price'],
                        'hard_stock_qty' => 0, 'soft_stock_qty' => 0, 'status' => 'active']);
                    if ($stock > 0) app(BatchStock::class)->create($inventory, $stock, [
                        'source' => 'initial_catalog', 'received_date' => now('Asia/Manila')->format('Y-m-d'),
                        'description' => 'Initial catalog testing stock. Purchase cost and expiry are not recorded.',
                        'created_by_user_id' => $actorId,
                    ]);
                    $inventory->forceFill(['hard_stock_qty' => $stock, 'batches_initialized' => true, 'stock_version' => 1])->save();
                    InventoryAvailabilityLog::create(['store_id' => $storeId, 'store_inventory_id' => $inventory->store_inventory_id, 'changed_by_user_id' => $actorId, 'previous_status' => null, 'new_status' => 'active']);
                    $created++;
                }
                $products[$item['key']] = $product->product_id;
            }
            $result = ['store_id' => $storeId, 'store_name' => $store->store_name, 'categories' => count($categories), 'created_products' => $created,
                'matched_products' => $matched, 'removed_demo_products' => count($removed), 'stock_per_new_product' => $stock, 'product_ids' => $products];
            DB::table('initial_catalog_setups')->insert(['store_id' => $storeId, 'actor_id' => $actorId, 'version' => $manifest['version'],
                'initial_quantity' => $stock, 'removed_demo_products' => json_encode($removed), 'result' => json_encode($result), 'created_at' => now()]);
            return $result + ['already_installed' => false];
        }, 3);
    }

    private function unreferenced(Product $product, StoreInventory $inventory): void
    {
        // Check every actual FK, including future history tables, before physically deleting an unused demo.
        $schema = DB::connection()->getDriverName() === 'sqlite' ? null : DB::connection()->getDatabaseName();
        foreach (Schema::getTables($schema) as $table) {
            foreach (Schema::getForeignKeys($table['name']) as $key) {
                $target = $key['foreign_table'];
                if (!in_array($target, ['products', 'store_inventory'], true)) continue;
                $parent = $target === 'products' ? $product : $inventory;
                $query = DB::table($table['name']);
                foreach ($key['columns'] as $index => $column) $query->where($column, $parent->getAttribute($key['foreign_columns'][$index]));
                if ($table['name'] === 'store_inventory' && $target === 'products') $query->where('store_inventory_id', '!=', $inventory->store_inventory_id);
                abort_if($query->exists(), 409, 'A demo product has recorded history in '.$table['name'].'. Nothing was removed; review it first.');
            }
        }
    }
}
