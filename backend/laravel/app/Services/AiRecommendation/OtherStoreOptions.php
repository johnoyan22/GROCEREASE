<?php

namespace App\Services\AiRecommendation;

use App\Models\StoreInventory;

class OtherStoreOptions
{
    public function find(int $selected, array $missing): array
    {
        $result = [];
        $book = new RecipeBook;
        foreach (array_slice(array_unique($missing), 0, 3) as $ingredient) {
            $words = match ($ingredient) {
                'chicken' => ['chicken'],'pork' => ['pork'],'tuna' => ['tuna'],'pasta' => ['pasta', 'spaghetti', 'macaroni'],'tomato_sauce' => ['tomato'],'spaghetti_sauce' => ['spaghetti'],default => []
            };
            if (! $words) {
                continue;
            }
            $rows = StoreInventory::where('store_id', '!=', $selected)->where('status', 'active')->whereColumn('hard_stock_qty', '>', 'soft_stock_qty')->whereHas('store', fn ($q) => $q->active())
                ->whereHas('product', function ($q) use ($words) {
                    $q->whereColumn('products.store_id', 'store_inventory.store_id')->where(function ($q) use ($words) {
                        foreach ($words as $word) {
                            $q->orWhere('product_name', 'like', '%'.$word.'%');
                        }
                    });
                })
                ->with(['product', 'store'])->orderBy('selling_price')->orderBy('store_inventory_id')->lazy(100);
            foreach ($rows as $row) {
                $p = (object) ['product_name' => $row->product->product_name];
                if (! $book->matches($ingredient, $p) || $row->availableStock() <= 0 || $row->max_per_order === 0) {
                    continue;
                }
                $result[] = ['ingredient' => $ingredient, 'store_id' => $row->store_id, 'store_name' => $row->store->store_name, 'address' => $row->store->address, 'store_inventory_id' => $row->store_inventory_id, 'product_name' => $row->product->product_name, 'size' => $row->product->size, 'selling_unit' => $row->product->selling_unit, 'selling_price' => $row->selling_price, 'available_stock' => $row->availableStock(), 'max_per_order' => $row->max_per_order, 'image_path' => $row->product->image_path];
                break;
            }
        }

        return $result;
    }
}
