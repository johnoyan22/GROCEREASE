<?php

namespace App\Services\AiRecommendation;

/** Small reviewed planning templates, not nutritional advice or guaranteed recipe yields. */
class RecipeBook
{
    public const RECIPES = [
        'tomato_chicken' => ['name' => 'Tomato chicken', 'family' => 'tomato_chicken', 'meals' => ['lunch', 'dinner'], 'protein' => true, 'sweet' => false,
            'ingredients' => ['chicken' => 250, 'tomato_sauce' => 50], 'optional_keys' => ['salt', 'oil'], 'optional' => ['Salt, oil or other seasonings to taste (not included unless listed)'],
            'preparation' => 'Cook the chicken thoroughly in the tomato sauce following safe package/cooking instructions. Season only with ingredients you have confirmed.'],
        'tuna_pasta' => ['name' => 'Tuna tomato pasta', 'family' => 'spaghetti', 'meals' => ['lunch', 'dinner'], 'protein' => true, 'sweet' => false,
            'ingredients' => ['pasta' => 100, 'tuna' => 75, 'tomato_sauce' => 50], 'optional_keys' => ['salt', 'oil'], 'optional' => ['Onion, oil or seasonings (not included unless listed)'],
            'preparation' => 'Cook the pasta according to its package, then combine with the tuna and heated tomato sauce.'],
        'spaghetti' => ['name' => 'Spaghetti with ground pork', 'family' => 'spaghetti', 'meals' => ['lunch', 'dinner'], 'protein' => true, 'sweet' => true,
            'ingredients' => ['pasta' => 100, 'spaghetti_sauce' => 125, 'pork' => 100], 'optional_keys' => ['salt', 'oil'], 'optional' => ['Cheese and seasonings (not included unless listed)'],
            'preparation' => 'Cook the pasta according to its package. Fully cook the ground pork, heat it with the spaghetti sauce, then combine.'],
    ];

    public function matches(string $ingredient, object $p): bool
    {
        $name = mb_strtolower($p->product_name);
        if (preg_match('/\b(flavo[u]?r(?:ed)?|crackers?|chips?|shampoo|soap)\b/u', $name)) {
            return false;
        }

        return match ($ingredient) {
            'chicken' => preg_match('/\bchicken drumsticks?\b/u', $name) === 1,
            'pork' => preg_match('/\bground\s*pork\b/u', $name) === 1,
            'pasta' => preg_match('/\b(spaghetti|macaroni|pasta)\b/u', $name) === 1 && ! preg_match('/\b(sauce|seasoning|flavo[u]?r)\b/u', $name),
            'tuna' => str_contains($name, 'tuna') && preg_match('/\b(oil|flakes|chunk|spicy)\b/u', $name) === 1,
            'tomato_sauce' => str_contains($name, 'tomato') && str_contains($name, 'sauce') && ! str_contains($name, 'spaghetti'),
            'spaghetti_sauce' => str_contains($name, 'spaghetti') && str_contains($name, 'sauce'),
            default => false,
        };
    }

    public function grams(object $p): ?int
    {
        $amount = (string) ($p->size_amount ?? '');
        $unit = mb_strtolower($p->size_unit ?? '');
        if (! preg_match('/^(\d{1,8})(?:\.(\d{1,4}))?$/D', $amount, $m)) {
            return null;
        }
        // MariaDB returns DECIMAL(12,4); SQLite fixtures may return integers.
        $scaled = (int) $m[1] * 10000 + (int) str_pad($m[2] ?? '', 4, '0');
        $divisor = match ($unit) {
            'kg' => 10,'g' => 10000,default => null
        };

        // Exact whole grams only; no invented piece weights or mass/volume conversions.
        return $divisor !== null && $scaled > 0 && $scaled % $divisor === 0 ? intdiv($scaled, $divisor) : null;
    }
}
