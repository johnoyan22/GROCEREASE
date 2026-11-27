<?php

namespace App\Services\AiRecommendation;

/** Bounded constraints; provider interpretations never establish prices, stock or nutrition facts. */
class MealIntent
{
    public const INGREDIENTS = ['chicken' => 'chicken|manok', 'pork' => 'pork|baboy|groundpork', 'tuna' => 'tuna|atun|fish|isda|seafood', 'pasta' => 'pasta|spaghetti|espageti|macaroni', 'tomato_sauce' => 'tomato sauce|sarsa ng kamatis', 'spaghetti_sauce' => 'spaghetti sauce', 'rice' => 'rice|bigas|kanin|bugas', 'oil' => 'oil|mantika', 'salt' => 'salt|asin'];

    public function parse(string $text, array $basic): array
    {
        $s = mb_strtolower($text);
        $composition = [];
        foreach (['one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, 'six' => 6, 'seven' => 7, 'eight' => 8, 'nine' => 9, 'ten' => 10, 'usa' => 1, 'duha' => 2, 'tulo' => 3, 'upat' => 4, 'lima' => 5, 'isa' => 1, 'dalawa' => 2, 'tatlo' => 3, 'apat' => 4] as $word => $n) {
            $s = preg_replace('/\b'.$word.'\b/u', (string) $n, $s);
        }
        foreach (['adults' => 'adults?|matatanda|hamtong', 'teens' => 'teens?|teenagers?|tin-?edyer', 'children' => 'child(?:ren)?|kids?|bata'] as $key => $words) {
            if (preg_match('/\b(\d{1,3})\s*(?:ka\s+)?(?:'.$words.')\b/u', $s, $m)) {
                $composition[$key] = (int) $m[1];
            }
        }
        $total = null;
        foreach (['/\b(?:total(?:\s+of)?|kabuuang|kabuuan|tanan|kami|mi)\s*(?:ay\s+|kay\s+)?(\d{1,3})\b/u', '/\b(?:for|para sa|alang sa|serves?|feeds?)\s+(\d{1,3})\b/u', '/\b(\d{1,3})\s*(?:ka\s+)?(?:people|persons?|pax|guests?|tawo|katao|servings?)\b/u'] as $pattern) {
            if (preg_match($pattern, $s, $m)) {
                $total = (int) $m[1];
                break;
            }
        }
        if ($total === null && $composition) {
            $total = array_sum($composition);
        }
        $meal = null;
        foreach (['breakfast' => 'breakfast|pamahaw|almusal', 'lunch' => 'lunch|paniudto|tanghalian', 'dinner' => 'dinner|tonight|panihapon|hapunan', 'snack' => 'snacks?|merienda|meryenda'] as $key => $words) {
            if (preg_match('/\b('.$words.')\b/u', $s)) {
                $meal = $key;
                break;
            }
        }
        $dish = null;
        foreach (['spaghetti' => 'spaghetti|espageti', 'tuna_pasta' => 'tuna pasta|tuna macaroni', 'tomato_chicken' => 'tomato chicken|chicken in tomato', 'adobo' => 'adobo', 'sinigang' => 'sinigang', 'tinola' => 'tinola'] as $key => $words) {
            if (preg_match('/\b('.$words.')\b/u', $s)) {
                $dish = $key;
            }
        }
        $language = preg_match('/\b(unsa|paliton|panihapon|pamahaw|paniudto|tawo|barato|walay|naa|ug|among)\b/u', $s) ? 'ceb' : (preg_match('/\b(ano|magkano|hapunan|almusal|tanghalian|kami|namin|walang|meron|mayroon|pamilya)\b/u', $s) ? 'fil' : 'en');
        $exclusions = [];
        foreach (self::INGREDIENTS as $key => $words) {
            if (preg_match('/\b(?:no|without|exclude|avoid|walay|walang|ayaw(?:\s+ng)?|dili)\s+(?:any\s+)?(?:'.$words.')\b/u', $s)) {
                $exclusions[] = $key;
            }
        }
        if (preg_match('/\b(vegetarian|vegan|no meat|without meat|walay karne|walang karne)\b/u', $s)) {
            $exclusions = array_values(array_unique([...$exclusions, 'chicken', 'pork', 'tuna']));
        }
        // Keep unsupported restrictions explicit rather than silently claiming they were met.
        $unverifiedExclusion = false;
        preg_match_all('/\b(?:no|without|exclude|avoid|walay|walang)\s+(?:any\s+)?([\p{L}-]+(?:\s+sauce)?)/u', $s, $clauses);
        foreach ($clauses[1] as $clause) {
            if (! preg_match('/^(?:'.implode('|', self::INGREDIENTS).'|meat|karne)$/u', $clause)) {
                $unverifiedExclusion = true;
            }
        }
        $ingredients = [];
        foreach (self::INGREDIENTS as $key => $words) {
            if (! in_array($key, $exclusions, true) && preg_match('/\b('.$words.')\b/u', $s)) {
                $ingredients[] = $key;
            }
        }
        $pantry = [];
        $pantryGrams = [];
        if (preg_match('/(?:already\s+have|we\s+have|i\s+have|naa\s+(?:na\s+)?(?:mi|nami|koy)|meron\s+(?:na\s+)?(?:kami|akong)|mayroon\s+(?:na\s+)?kaming)\s+((?:[^.!?;]|\.(?=\d)){1,180})/u', $s, $m)) {
            foreach (self::INGREDIENTS as $key => $words) {
                if (preg_match('/\b('.$words.')\b/u', $m[1])) {
                    $pantry[] = $key;
                    if (preg_match('/\b(\d{1,6}(?:\.\d{1,4})?)\s*(kg|g)\s+(?:of\s+)?(?:'.$words.')\b/u', $m[1], $amount)) {
                        $grams = (new RecipeBook)->grams((object) ['size_amount' => $amount[1], 'size_unit' => $amount[2]]);
                        if ($grams !== null) {
                            $pantryGrams[$key] = $grams;
                        }
                    }
                }
            }
        }
        $clarification = null;
        if ($total !== null && ($total < 1 || $total > 50)) {
            $clarification = 'How many people should the meal serve (1–50)?';
        } elseif ($composition && (array_sum($composition) > $total || (count($composition) === 3 && $total !== array_sum($composition)))) {
            $clarification = 'The household total and adult/teen/child counts differ. How many people should the meal serve?';
        }

        return ['budget' => $basic['budget'], 'budget_centavos' => $basic['budget'] !== null ? (int) round($basic['budget'] * 100) : null, 'headcount' => $total, 'composition' => $composition, 'meal' => $meal, 'dish' => $dish,
            'preferences' => array_values(array_filter([preg_match('/\b(high\s+(?:in\s+)?protein|high-protein|protein.rich|daghang\s+protina|mataas\s+(?:sa\s+)?protina)\b/u', $s) ? 'high_protein' : null, preg_match('/\b(sweet|matamis|tam.is)\b/u', $s) ? 'sweet' : null])),
            'exclusions' => $exclusions, 'unverified_exclusion' => $unverifiedExclusion, 'ingredients' => $ingredients, 'pantry' => $pantry, 'pantry_grams' => $pantryGrams, 'language' => $language, 'affordable' => $basic['affordable'] || preg_match('/\b(barato|mura|cheaper)\b/u', $s) === 1,
            'cheaper' => preg_match('/\b(cheaper|mas barato|mas mura)\b/u', $s) === 1,
            'followup' => preg_match('/\b(cheaper|instead|change|make it|same|no|without|exclude|avoid|walay|walang|barato|na lang|oo|yes|sakto|correct)\b/u', $s) === 1, 'clarification' => $clarification,
            'planning' => $meal !== null || $dish !== null || $total !== null || ($basic['budget'] !== null && count($basic['keywords']) === 0), 'allergen_unknown' => preg_match('/\b(allerg|allergen|peanut|gluten|dairy)/u', $s) === 1];
    }

    public function merge(array $current, ?array $previous): array
    {
        if (! $previous && $current['followup'] && ! $current['ingredients'] && $current['headcount'] === null && $current['meal'] === null && $current['dish'] === null && $current['affordable']) {
            $current['planning'] = true;
            $current['clarification'] = 'Which meal or grocery item should I make cheaper?';
        }
        if ($previous && $current['budget'] !== null && $current['meal'] === null && $current['dish'] === null && $current['headcount'] === null && ! $current['ingredients']) {
            $current['followup'] = true;
        }
        if (! $previous || ! $current['followup']) {
            return $current;
        }
        if ($current['language'] === 'en') {
            $current['language'] = $previous['language'] ?? 'en';
        }
        foreach (['budget', 'budget_centavos', 'headcount', 'meal', 'dish'] as $key) {
            if ($current[$key] === null) {
                $current[$key] = $previous[$key] ?? null;
            }
        }
        if (! $current['pantry']) {
            $current['pantry_grams'] = $previous['pantry_grams'] ?? [];
        }
        foreach (['composition', 'preferences', 'pantry', 'ingredients'] as $key) {
            if (! $current[$key]) {
                $current[$key] = $previous[$key] ?? [];
            }
        }
        $current['exclusions'] = array_values(array_unique([...($previous['exclusions'] ?? []), ...$current['exclusions']]));
        $current['planning'] = $current['planning'] || ($previous['planning'] ?? false);
        $current['allergen_unknown'] = $current['allergen_unknown'] || ($previous['allergen_unknown'] ?? false);
        $current['unverified_exclusion'] = $current['unverified_exclusion'] || ($previous['unverified_exclusion'] ?? false);
        $current['ingredients'] = array_values(array_diff($current['ingredients'], $current['exclusions']));
        if (($previous['clarification'] ?? null) && $current['composition'] && $current['headcount'] !== array_sum($current['composition'])) {
            $current['composition'] = [];
        }
        if ($current['clarification'] === null && $current['composition'] && (array_sum($current['composition']) > $current['headcount'] || (count($current['composition']) === 3 && $current['headcount'] !== array_sum($current['composition'])))) {
            $current['clarification'] = 'The household counts differ. How many people should the meal serve?';
        }

        return $current;
    }
}
