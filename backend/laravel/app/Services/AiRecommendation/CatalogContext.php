<?php

namespace App\Services\AiRecommendation;

use App\Services\FinancialMoney;
use Illuminate\Support\Collection;

class CatalogContext
{
    public function retrieve(Collection $catalog, string $text, int $limit = 180): Collection
    {
        $terms = preg_split('/[^\p{L}]+/u', mb_strtolower($text), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $terms = array_values(array_filter(array_unique($terms), fn ($t) => mb_strlen($t) >= 3));
        $book = new RecipeBook;

        // Rank the whole catalog. A late catalog ID can outrank an early one; local validation still uses all rows.
        return $catalog->sortBy(function ($p) use ($terms, $book) {
            $hay = mb_strtolower($p->product_name.' '.$p->category);
            $score = 0;
            foreach ($terms as $term) {
                if (str_contains($hay, $term)) {
                    $score += 10;
                }
            }
            foreach (['pasta', 'chicken', 'pork', 'tuna', 'tomato_sauce', 'spaghetti_sauce'] as $ingredient) {
                if ($book->matches($ingredient, $p)) {
                    $score++;
                }
            }

            return [-$score, FinancialMoney::parse($p->selling_price, 'price', true), $p->store_inventory_id];
        })->take($limit)->values();
    }

    public function lines(Collection $rows): string
    {
        return $rows->map(fn ($p) => json_encode(['id' => $p->product_id, 'name' => mb_substr($p->product_name, 0, 180), 'category' => mb_substr($p->category, 0, 80), 'package' => [$p->size_amount ?? null, $p->size_unit ?? null], 'selling_unit' => $p->selling_unit ?? null, 'price_php' => $p->selling_price, 'available_units' => min($p->available_stock, $p->max_per_order ?? $p->available_stock)], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR))->implode("\n");
    }
}
