<?php

namespace App\Services\AiRecommendation;

use App\Models\AiRecommendationSetting;
use App\Services\FinancialMoney;
use App\Services\FinancialPolicy;
use App\Services\StockCost;
use Illuminate\Support\Collection;

class MealPlanner
{
    public function __construct(private readonly RecipeBook $book, private readonly RecommendationEngine $engine) {}

    public function plan(array $intent, AiRecommendationSetting $settings, ?int $previousTotal = null): ?array
    {
        if (! $intent['planning']) {
            return null;
        }
        if ($intent['clarification']) {
            return $this->result($intent, [], 0, [], [$intent['clarification']], null, 'clarification');
        }
        $catalog = $this->engine->catalog($settings);
        $people = $intent['headcount'] ?? 1;
        $policy = app(FinancialPolicy::class)->current($settings->store_id);
        $budget = $this->budgetCeiling($intent, $previousTotal);
        $candidates = [];
        foreach (RecipeBook::RECIPES as $id => $recipe) {
            $issues = [];
            $items = [];
            $total = 0;
            $missing = [];
            $notes = [];
            if ($intent['allergen_unknown']) {
                $issues[] = 'Allergen-related restrictions cannot be verified from current product data. Check every product label before buying.';
            }
            if ($intent['unverified_exclusion'] ?? false) {
                $issues[] = 'An ingredient restriction is outside the supported mapping. This suggestion has not verified that restriction; review the products before buying.';
            }
            if (array_intersect(array_keys($recipe['ingredients']), $intent['exclusions'])) {
                continue;
            }
            if ($intent['meal'] && ! in_array($intent['meal'], $recipe['meals'], true)) {
                $issues[] = 'The reviewed recipe is for lunch/dinner, not the requested meal type.';
            }
            $dishMismatch = $intent['dish'] && ! in_array($intent['dish'], [$id, $recipe['family']], true);
            if ($dishMismatch) {
                $issues[] = 'This is an alternative meal; a complete recipe for the requested dish is not supported.';
            }
            $unmetIngredients = array_diff($intent['ingredients'], $recipe['optional_keys'], array_keys($recipe['ingredients']));
            if ($unmetIngredients) {
                $issues[] = 'This alternative does not include the requested '.implode(', ', array_map(fn ($s) => str_replace('_', ' ', $s), $unmetIngredients)).'.';
            }
            if (in_array('sweet', $intent['preferences'], true) && ! $recipe['sweet']) {
                $issues[] = 'The requested sweet preference is not verified for this meal.';
            }
            foreach ($recipe['ingredients'] as $ingredient => $perPerson) {
                $needed = max(0, $perPerson * $people - ($intent['pantry_grams'][$ingredient] ?? 0));
                if ($needed === 0) {
                    continue;
                }
                $matches = $catalog->filter(fn ($p) => $this->book->matches($ingredient, $p)
                    && ! app(IngredientRestrictions::class)->excludes($intent, $p)
                    && ! ($ingredient === 'pasta' && $intent['dish'] === 'spaghetti' && ! preg_match('/\bspaghetti\b/iu', $p->product_name)));
                $usable = $matches->filter(fn ($p) => $this->book->grams($p) !== null);
                $choices = $usable->map(function ($p) use ($needed) {
                    $grams = $this->book->grams($p);
                    $qty = intdiv($needed + $grams - 1, $grams);
                    $price = FinancialMoney::parse($p->selling_price, 'price', true);

                    return ['product' => $p, 'grams' => $grams, 'quantity' => $qty, 'cost' => StockCost::multiply($qty, $price), 'limit' => min($p->available_stock, $p->max_per_order ?? $p->available_stock)];
                });
                $choice = $choices->filter(fn ($c) => $c['quantity'] <= $c['limit'])->sortBy(fn ($c) => [$c['cost'], $c['quantity'], $c['product']->store_inventory_id])->first();
                $purchases = $choice ? [$choice] : $this->combinePackages($choices, $needed);
                if (! $purchases) {
                    $reason = $matches->isEmpty() ? 'Unavailable' : ($usable->isEmpty() ? 'Package weight is not recorded' : 'Insufficient sellable stock or per-order allowance');
                    $issues[] = $reason.': '.str_replace('_', ' ', $ingredient).'.';
                    $missing[] = $ingredient;

                    continue;
                }
                $remaining = $needed;
                foreach ($purchases as $purchase) {
                    $p = $purchase['product'];
                    $note = app(IngredientCatalog::class)->match($ingredient, $p)['note'] ?? null;
                    if ($note) $notes[$p->store_inventory_id] = $note;
                    $price = FinancialMoney::parse($p->selling_price, 'price', true);
                    $qty = $purchase['quantity'];
                    $cost = StockCost::multiply($qty, $price);
                    $purchased = $qty * $purchase['grams'];
                    $used = min($remaining, $purchased);
                    $remaining -= $used;
                    $items[] = (array) $p + ['quantity' => $qty, 'line_total' => $cost / 100, 'line_total_centavos' => $cost, 'unit_price_centavos' => $price, 'ingredient' => $ingredient, 'used_grams' => $used, 'purchased_grams' => $purchased, 'reason' => $note ?? 'Estimated recipe ingredient; whole packages to buy'];
                    $total = StockCost::add($total, $cost);
                }
            }
            if (count($items) > $settings->max_items) {
                $issues[] = 'The store’s maximum recommendation count cannot include every required ingredient.';
                $missing = [...$missing, ...array_column(array_slice($items, $settings->max_items), 'ingredient')];
                $items = array_slice($items, 0, $settings->max_items);
                $total = array_sum(array_column($items, 'line_total_centavos'));
            }
            $fee = app(FinancialPolicy::class)->fee($policy, $total);
            $required = StockCost::add($total, $fee);
            if ($budget !== null && $required > $budget) {
                $issues[] = ($intent['cheaper'] ?? false) && $previousTotal !== null ? 'A complete cheaper version was not found with the supported recipes. The items below are a partial option.' : 'The required purchases exceed the available budget.';
                $kept = [];
                $running = 0;
                foreach ($items as $item) {
                    $next = $running + $item['line_total_centavos'];
                    if ($next + app(FinancialPolicy::class)->fee($policy, $next) <= $budget) {
                        $kept[] = $item;
                        $running = $next;
                    } else {
                        $missing[] = $item['ingredient'];
                    }
                }$items = $kept;
                $total = $running;
            }
            $fee = app(FinancialPolicy::class)->fee($policy, $total);
            $notes = array_intersect_key($notes, array_flip(array_column($items, 'store_inventory_id')));
            $candidates[] = ['id' => $id, 'recipe' => $recipe, 'items' => $items, 'notes' => array_values(array_unique($notes)), 'subtotal' => $total, 'fee' => $fee, 'required' => $required, 'issues' => $issues, 'missing' => array_values(array_unique($missing)), 'dish_mismatch' => (int) $dishMismatch, 'unmet' => count($unmetIngredients)];
        }
        usort($candidates, fn ($a, $b) => [$a['dish_mismatch'], $a['unmet'], count($a['issues']), $a['required'], $a['id']] <=> [$b['dish_mismatch'], $b['unmet'], count($b['issues']), $b['required'], $b['id']]);
        $best = $candidates[0] ?? null;
        if (! $best) {
            return $this->result($intent, [], 0, [], ['None of the supported meals meets the stated ingredient exclusions.'], null, 'partial');
        }
        $assumptions = [];
        if ($intent['headcount'] === null) {
            $assumptions[] = 'Planning for one person because no household size was supplied.';
        }
        $assumptions[] = 'One estimated portion per diner, including children. Package weights may include bones; adjust portions after review.';
        if ($intent['meal'] === null) {
            $assumptions[] = 'A lunch/dinner meal is assumed.';
        }
        foreach ($intent['pantry'] as $ingredient) {
            if (! isset($best['recipe']['ingredients'][$ingredient])) {
                continue;
            }
            $name = str_replace('_', ' ', $ingredient);
            $grams = $intent['pantry_grams'][$ingredient] ?? null;
            $used = $grams === null ? null : min($grams, $best['recipe']['ingredients'][$ingredient] * $people);
            $assumptions[] = $used !== null ? 'Using '.$used.' g of '.$name.' you said you have at home; purchases cover the remaining recipe amount.' : 'You mentioned '.$name.' at home. Its usable amount has not been established, so the purchase list still covers the recipe; check your pantry before buying.';
        }
        $result = $this->result($intent, $best['items'], $best['subtotal'], $assumptions, $best['issues'], $best['recipe'], $best['issues'] ? 'partial' : 'complete');
        if ($best['notes']) {
            $result['answer'] .= ' '.implode(' ', $best['notes']);
            $result['assumptions'] = [...$result['assumptions'], ...$best['notes']];
        }
        $result['recipe_id'] = $best['id'];
        if (array_intersect($intent['exclusions'], $best['recipe']['optional_keys'])) {
            $result['optional_ingredients'] = [];
        }
        $result['missing_ingredients'] = $best['missing'];
        $result['required_checkout_estimate_centavos'] = $best['required'];
        $result['service_fee_centavos'] = $best['fee'];
        $result['checkout_estimate_centavos'] = $best['subtotal'] + $best['fee'];
        $result['remaining_budget_centavos'] = $intent['budget_centavos'] !== null ? max(0, $intent['budget_centavos'] - $result['checkout_estimate_centavos']) : null;
        $result['fee_note'] = 'Estimate for this list only, including the current store service fee. Existing cart items are excluded. Checkout rechecks prices, stock, fees and pickup eligibility.';
        $result['missing_ingredients'] = array_values(array_unique($best['missing']));

        return $result;
    }

    public function budgetCeiling(array $intent, ?int $previousTotal): ?int
    {
        $budget = $intent['budget_centavos'];
        if ($intent['followup'] && ($intent['cheaper'] ?? false) && $previousTotal !== null) {
            return $budget === null ? max(0, $previousTotal - 1) : min($budget, max(0, $previousTotal - 1));
        }

        return $budget;
    }

    /** Combine available variants only when no single SKU can cover the ingredient. */
    private function combinePackages(Collection $choices, int $needed): array
    {
        $purchases = [];
        $remaining = $needed;
        foreach ($choices->sortBy(fn ($c) => [FinancialMoney::parse($c['product']->selling_price, 'price', true) / $c['grams'], $c['product']->store_inventory_id]) as $choice) {
            $quantity = min($choice['limit'], intdiv($remaining + $choice['grams'] - 1, $choice['grams']));
            if ($quantity <= 0) {
                continue;
            }
            $choice['quantity'] = $quantity;
            $purchases[] = $choice;
            $remaining -= $quantity * $choice['grams'];
            if ($remaining <= 0) {
                return $purchases;
            }
        }

        return [];
    }

    private function result(array $intent, array $items, int $subtotal, array $assumptions, array $issues, ?array $recipe, string $kind): array
    {
        $people = $intent['headcount'] ?? 1;
        $name = $recipe['name'] ?? null;
        $answer = match ($intent['language']) {
            'ceb' => $name ? "Para sa {$people} ka tawo, pwede ang {$name}." : 'Dili pa kompleto ang plano gikan sa kasamtangang catalog.', 'fil' => $name ? "Para sa {$people} katao, maaari ang {$name}." : 'Hindi pa kumpleto ang plano mula sa kasalukuyang catalog.',default => $name ? "For {$people} people, I suggest {$name}." : 'A complete meal plan is not available from the current catalog.'
        };
        if ($kind === 'partial') {
            $answer .= ' This is a partial or alternative suggestion; it does not satisfy every requirement.';
        }
        if ($kind === 'clarification') {
            $answer = $issues[0];
        }

        return ['kind' => $kind, 'fits_all' => $kind === 'complete', 'answer' => $answer, 'meal' => $intent['meal'] ?? 'lunch/dinner', 'dish' => $name, 'servings_estimate' => $people,
            'items' => $items, 'subtotal_centavos' => $subtotal, 'total' => $subtotal / 100, 'assumptions' => $assumptions, 'limitations' => $issues,
            'optional_ingredients' => $recipe['optional'] ?? [], 'preparation' => $recipe['preparation'] ?? null,
            'nutrition_note' => in_array('high_protein', $intent['preferences'], true) ? 'This meal uses reviewed meat/fish ingredient tags. Protein grams and nutritional adequacy are not verified.' : null,
            'allergen_note' => 'Allergen information is unknown. Check the product label; ingredient exclusions do not establish allergen-free food.',
            'missing_ingredients' => [], 'service_fee_centavos' => 0, 'checkout_estimate_centavos' => $subtotal, 'remaining_budget_centavos' => null, 'fee_note' => 'Checkout provides the final payable amount.'];
    }
}
