<?php

namespace Tests\Unit;

use App\Services\AiRecommendation\IngredientCatalog;
use App\Services\AiRecommendation\RecipeBook;
use Tests\TestCase;

class IngredientCatalogTest extends TestCase
{
    public function test_reviewed_forms_do_not_depend_on_seed_names_or_store_category_names(): void
    {
        foreach ([['chicken', 'Brand A Fresh Chicken Breast Fillet'], ['chicken', 'Frozen Chicken Thighs'], ['chicken', 'Manok Drumsticks'],
            ['pork', 'Brand B Minced Pork'], ['pork', 'Giniling na Baboy'], ['pasta', 'Plain Macaroni'], ['pasta', 'Brand C Spaghetti'],
            ['tuna', 'Brand D Tuna Chunks in Brine'], ['tuna', 'Canned Tuna in Water'], ['tomato_sauce', 'Brand E Tomato Sauce'], ['spaghetti_sauce', 'Brand F Spaghetti Sauce']] as [$ingredient, $name]) {
            $this->assertTrue((new RecipeBook)->matches($ingredient, (object) ['product_name' => $name, 'category' => 'Custom store category']), $name);
        }
        $match = app(IngredientCatalog::class)->match('chicken', (object) ['product_name' => 'Chicken Breast Fillet']);
        $this->assertSame('breast', $match['variant']);
        $this->assertStringContainsString('instead of drumsticks', $match['note']);
        $this->assertTrue((new RecipeBook)->matches('rice', (object) ['product_name' => 'Rice']));
        $this->assertFalse((new RecipeBook)->matches('rice', (object) ['product_name' => 'Rice Flour']));
    }

    public function test_incompatible_and_unrelated_name_collisions_are_not_recipe_ingredients(): void
    {
        foreach ([['chicken', 'Chicken Breast Shampoo'], ['chicken', 'Chicken Breast Flavored Chips'], ['chicken', 'Chicken Breast Dog Food'],
            ['chicken', 'Breaded Chicken Breast Fillet'], ['chicken', 'Cooked Chicken Thighs'], ['chicken', 'Chicken Breast Soup'],
            ['chicken', 'Marinated Chicken Breast'], ['chicken', 'Smoked Chicken Thighs'], ['pork', 'Minced Pork Burger Patties'],
            ['chicken', 'Chicken Breast with Pork'], ['chicken', 'Whole Chicken'], ['pork', 'Minced Pork Sausage'], ['pork', 'Ground Pork and Beef'],
            ['pasta', 'Spaghetti Sauce'], ['pasta', 'Stuffed Pasta'], ['pasta', 'Instant Spaghetti'], ['pasta', 'Pasta Shampoo'],
            ['tuna', 'Tuna Flavored Crackers'], ['tuna', 'Tuna Spread'], ['tuna', 'Tuna Flakes Pet Treats'],
            ['tomato_sauce', 'Tomato Sauce Powder'], ['spaghetti_sauce', 'Spaghetti Sauce Mix']] as [$ingredient, $name]) {
            $this->assertFalse((new RecipeBook)->matches($ingredient, (object) ['product_name' => $name]), $name);
        }
    }
}
