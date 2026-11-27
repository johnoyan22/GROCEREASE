<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreInventory;
use Tests\Support\CategoryFixture;
use Tests\Support\TransactionTestCase;

class PublicCatalogTest extends TransactionTestCase
{
    private function pictured(Store $store, string $category, string $name): Product
    {
        $product = CategoryFixture::product(['store_id' => $store->store_id, 'product_name' => $name, 'category' => $category, 'image_path' => 'products/initial/ufc-tomato-200g.jpg']);
        StoreInventory::create(['store_id' => $store->store_id, 'product_id' => $product->product_id, 'selling_price' => '25.00', 'hard_stock_qty' => 20, 'status' => 'active']);

        return $product;
    }

    public function test_anonymous_categories_use_real_catalog_photos_deduplicate_names_and_expose_only_display_fields(): void
    {
        $this->pictured($this->store, 'Sauces', 'UFC Tomato Sauce');
        $this->pictured($this->store, 'Sauces', 'UFC Spaghetti Sauce');
        $this->pictured($this->otherStore, 'sauces', 'Other store sauce');
        $this->withHeader('Origin', 'http://localhost:5173')->postJson('/api/logout')->assertOk();
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/user')->assertUnauthorized();
        $response = $this->getJson('/api/public/categories')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertJsonCount(1, 'categories');
        $this->assertSame(['name', 'product_name', 'size', 'image_path'], array_keys($response->json('categories.0')));
        $response->assertJsonPath('categories.0.name', 'Sauces')->assertJsonPath('categories.0.product_name', 'UFC Tomato Sauce')->assertJsonPath('categories.0.image_path', 'products/initial/ufc-tomato-200g.jpg');
        $this->assertDatabaseCount('orders', 1);
    }

    public function test_inactive_store_category_inventory_unpictured_products_and_unsafe_image_paths_are_excluded(): void
    {
        $this->pictured($this->store, 'Visible', 'Visible product');
        $inactive = $this->pictured($this->store, 'Hidden inventory', 'Hidden product');
        StoreInventory::where('product_id', $inactive->product_id)->update(['status' => 'inactive']);
        $this->pictured($this->store, 'Hidden category', 'Hidden category product');
        Category::where('name', 'Hidden category')->update(['status' => 'inactive']);
        $this->pictured($this->otherStore, 'Hidden store', 'Hidden store product');
        $this->otherStore->update(['status' => 'inactive']);
        $this->pictured($this->store, 'Unsafe image', 'Unsafe image product')->update(['image_path' => 'https://example.com/track.png']);
        $this->getJson('/api/public/categories')->assertOk()->assertJsonCount(1, 'categories')->assertJsonPath('categories.0.name', 'Visible');
    }

    public function test_showcase_is_bounded_even_when_many_categories_are_registered(): void
    {
        for ($i = 0; $i < 26; $i++) $this->pictured($this->store, sprintf('Category %02d', $i), 'Pictured product '.$i);
        $this->getJson('/api/public/categories')->assertOk()->assertJsonCount(24, 'categories')->assertJsonPath('categories.0.name', 'Category 00')->assertJsonPath('categories.23.name', 'Category 23');
    }
}
