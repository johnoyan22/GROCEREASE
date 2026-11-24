<?php

namespace Tests\Feature;

use App\Models\{Category, InventoryBatch, Product, Store, StoreInventory};
use App\Services\InitialCatalog;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Tests\Support\TransactionTestCase;

class InitialCatalogTest extends TransactionTestCase
{
    private function emptyStore(): Store
    {
        return Store::create(['store_name' => 'Initial catalog fixture', 'address' => 'Isolated test only']);
    }

    private function demo(Store $store, string $name = 'Demo Jasmine Rice', string $sku = 'GE-DEMO-RICE-1KG'): StoreInventory
    {
        $category = Category::firstOrCreate(['store_id' => $store->store_id, 'name_key' => 'staples'], ['name' => 'Staples', 'status' => 'active']);
        $product = Product::create(['store_id' => $store->store_id, 'product_name' => $name, 'sku' => $sku, 'category_id' => $category->id, 'size' => '1 kg']);
        return StoreInventory::create(['store_id' => $store->store_id, 'product_id' => $product->product_id, 'selling_price' => '65.00', 'status' => 'inactive']);
    }

    public function test_install_has_two_pictured_products_per_category_and_retries_do_not_reset_prices_or_stock(): void
    {
        $target = $this->emptyStore(); $demo = $this->demo($target);
        $water = $this->demo($target, 'Demo Drinking Water', 'GE-DEMO-WATER-1L');
        $untouched = DB::table('orders')->get()->toJson();
        $service = app(InitialCatalog::class);
        $result = $service->install($target->store_id, $this->admin->id, 20);
        $this->assertSame(18, $result['created_products']); $this->assertSame(2, $result['removed_demo_products']); $this->assertFalse($result['already_installed']);
        $this->assertDatabaseMissing('products', ['product_id' => $demo->product_id]); $this->assertDatabaseMissing('store_inventory', ['store_inventory_id' => $water->store_inventory_id]);
        $groups = Product::where('store_id', $target->store_id)->selectRaw('category, COUNT(*) as total')->groupBy('category')->pluck('total', 'category');
        $this->assertCount(9, $groups); foreach ($groups as $count) $this->assertSame(2, (int) $count);
        $this->assertSame(18, StoreInventory::where('store_id', $target->store_id)->where('hard_stock_qty', 20)->count());
        $this->assertSame(18, InventoryBatch::whereIn('store_inventory_id', StoreInventory::where('store_id', $target->store_id)->select('store_inventory_id'))->where('source', 'initial_catalog')->whereNull('unit_purchase_cost_centavos')->count());
        foreach (Product::where('store_id', $target->store_id)->get() as $product) {
            $this->assertFileExists(base_path('../../frontend/public/'.$product->image_path));
            $this->assertNotEmpty($product->initial_catalog_key);
        }
        $pork = Product::where(['store_id' => $target->store_id, 'initial_catalog_key' => 'ground-pork-1kg'])->firstOrFail();
        $this->assertSame('1 kg', $pork->size); $this->assertSame('bag', $pork->selling_unit);
        $inventory = StoreInventory::where('product_id', $pork->product_id)->firstOrFail();
        $inventory->update(['selling_price' => '345.00']);
        $again = $service->install($target->store_id, $this->admin->id, 20);
        $this->assertTrue($again['already_installed']); $this->assertSame('345.00', $inventory->fresh()->selling_price);
        $this->assertDatabaseCount('initial_catalog_setups', 1); $this->assertSame($untouched, DB::table('orders')->get()->toJson());
        $this->signIn($this->shopper)->getJson('/api/shopper/stores/'.$target->store_id.'/products')->assertOk()->assertJsonCount(18, 'products')
            ->assertJsonFragment(['image_path' => $pork->image_path])->assertDontSee('initial_catalog_key')->assertDontSee('unit_purchase_cost_centavos');
    }

    public function test_existing_coke_keeps_sku_price_quantities_and_receiving_history(): void
    {
        $target = $this->emptyStore();
        $category = Category::create(['store_id' => $target->store_id, 'name' => 'Beverages', 'status' => 'active']);
        $coke = Product::create(['store_id' => $target->store_id, 'product_name' => 'Coke', 'size' => '350 mL', 'selling_unit' => 'can', 'category_id' => $category->id]);
        $inventory = StoreInventory::create(['store_id' => $target->store_id, 'product_id' => $coke->product_id, 'selling_price' => '49.00', 'hard_stock_qty' => 23, 'soft_stock_qty' => 0, 'status' => 'active']);
        $batch = app(\App\Services\BatchStock::class)->create($inventory, 23, ['description' => 'Existing stock']);
        $before = $batch->fresh()->toJson(); $sku = $coke->sku;
        $result = app(InitialCatalog::class)->install($target->store_id, $this->admin->id);
        $this->assertSame(17, $result['created_products']); $this->assertSame(1, $result['matched_products']);
        $this->assertSame($sku, $coke->fresh()->sku); $this->assertNotNull($coke->fresh()->image_path);
        $this->assertSame('49.00', $inventory->fresh()->selling_price); $this->assertSame(23, $inventory->fresh()->hard_stock_qty);
        $this->assertSame($before, $batch->fresh()->toJson());
    }

    public function test_any_demo_history_blocks_the_whole_setup_without_deleting_or_seeding(): void
    {
        $target = $this->emptyStore(); $demo = $this->demo($target);
        DB::table('inventory_availability_logs')->insert(['store_id' => $target->store_id, 'store_inventory_id' => $demo->store_inventory_id,
            'changed_by_user_id' => $this->admin->id, 'previous_status' => null, 'new_status' => 'inactive', 'created_at' => now(), 'updated_at' => now()]);
        try { app(InitialCatalog::class)->install($target->store_id, $this->admin->id); $this->fail('Referenced demo must be preserved.'); }
        catch (HttpExceptionInterface $error) { $this->assertSame(409, $error->getStatusCode()); }
        $this->assertDatabaseHas('products', ['product_id' => $demo->product_id]); $this->assertSame(1, Product::where('store_id', $target->store_id)->count());
        $this->assertDatabaseCount('initial_catalog_setups', 0);
    }

    public function test_only_active_admin_can_install_and_invalid_quantity_does_not_change_data(): void
    {
        $target = $this->emptyStore();
        foreach ([[$this->supervisor->id, 20, 403], [$this->admin->id, -1, 422]] as [$actor, $stock, $status]) {
            try { app(InitialCatalog::class)->install($target->store_id, $actor, $stock); $this->fail('Expected rejected setup.'); }
            catch (HttpExceptionInterface $error) { $this->assertSame($status, $error->getStatusCode()); }
        }
        $this->assertSame(0, Product::where('store_id', $target->store_id)->count());
        $this->artisan('catalog:initial', ['--store' => $target->store_id, '--actor' => $this->admin->id, '--stock' => 0])->assertSuccessful();
        $this->assertSame(18, StoreInventory::where('store_id', $target->store_id)->where('hard_stock_qty', 0)->count());
    }
}
