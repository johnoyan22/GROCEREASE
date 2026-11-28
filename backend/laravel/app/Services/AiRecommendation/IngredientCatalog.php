<?php

namespace App\Services\AiRecommendation;

/** Reviewed recipe and explicit pantry-product forms; names are not allergen evidence. */
class IngredientCatalog
{
    public function searchTerms(string $ingredient): array
    {
        return match ($ingredient) {
            'chicken' => ['chicken', 'manok'], 'pork' => ['pork', 'baboy'], 'tuna' => ['tuna', 'atun'],
            'pasta' => ['pasta', 'spaghetti', 'macaroni'], 'tomato_sauce' => ['tomato'], 'spaghetti_sauce' => ['spaghetti'], default => [],
        };
    }

    public function match(string $ingredient, object $product): ?array
    {
        $name = preg_replace('/[-_\s]+/u', ' ', mb_strtolower($product->product_name ?? ''));
        if (in_array($ingredient, ['chicken', 'pork'], true)
            && preg_match('/\b(marinated|smoked|cured|dried|jerky|bacon|ham|loaf|burger|patt(?:y|ies)|canned)\b/u', $name)) return null;
        // Positive forms and negative modifiers both matter: "chicken breast shampoo" is not meat.
        if (preg_match('/\b(flavo[u]?r(?:ed|ing)?|crackers?|chips?|snacks?|shampoo|soap|toothpaste|deodorant|conditioner|lotion|pet|dog|cat|kibble|feed|treats?|seasoning|bouillon|broth|stock|powder|extract|soup|cooked|fried|roasted|breaded|nuggets?|hotdogs?|sausages?|stuffed|filled|instant|ready\s+meal)\b/u', $name)) return null;

        if ($ingredient === 'chicken') {
            if (preg_match('/\b(pork|baboy|beef|tuna|fish|sauce|paste|spread|noodles?)\b/u', $name)) return null;
            if (! preg_match('/\b(?:chicken|manok)\s+(breasts?(?:\s+fillets?)?|thighs?|drumsticks?)\b/u', $name, $cut)) return null;
            $variant = str_starts_with($cut[1], 'breast') ? 'breast' : (str_starts_with($cut[1], 'thigh') ? 'thigh' : 'drumstick');

            return ['variant' => $variant, 'note' => $variant === 'drumstick' ? null : 'Using chicken '.$cut[1].' instead of drumsticks. Quantities use package weight; edible yield and cooking time may differ. Review the portion estimate and follow package cooking instructions.'];
        }
        $matches = match ($ingredient) {
            'pork' => ! preg_match('/\b(chicken|manok|beef|tuna|fish|sauce|paste|spread|noodles?)\b/u', $name)
                && preg_match('/\b(?:ground\s*pork|minced\s+pork|pork\s+(?:mince|ground|minced)|giniling\s+(?:na\s+)?baboy)\b/u', $name),
            'pasta' => preg_match('/\b(?:spaghetti|macaroni|pasta)\b/u', $name)
                && ! preg_match('/\b(sauce|paste|spread|meat|chicken|pork|tuna|salad|lasagn[ae]|ravioli|tortellini)\b/u', $name),
            'tuna' => preg_match('/\b(?:tuna|atun)\b/u', $name) && preg_match('/\b(flakes?|chunks?|canned|oil|brine|water|spicy)\b/u', $name)
                && ! preg_match('/\b(sauce|paste|spread|salad|sandwich|pasta|chicken|pork)\b/u', $name),
            'tomato_sauce' => preg_match('/\btomato\s+sauce\b/u', $name) && ! preg_match('/\b(spaghetti|pasta|ketchup|mix)\b/u', $name),
            'spaghetti_sauce' => preg_match('/\bspaghetti\s+sauce\b/u', $name) && ! preg_match('/\b(mix|kit)\b/u', $name),
            // Existing explicit shopping fallbacks, not additional meal templates or portion claims.
            'rice' => preg_match('/\b(rice|bigas|bugas)\b/u', $name)
                && ! preg_match('/\b(cake|cakes|pudding|cereal|wine|vinegar|flour|noodles?|paper|milk|soap)\b/u', $name),
            'oil' => preg_match('/\b(?:cooking|vegetable|canola|coconut|sunflower|olive)\s+oil\b/u', $name)
                && ! preg_match('/\b(hair|skin|massage|essential)\b/u', $name),
            'salt' => preg_match('/\b(?:table\s+|iodized\s+|sea\s+)?salt\b/u', $name)
                && ! preg_match('/\b(bath|epsom|scrub|lamp)\b/u', $name),
            default => false,
        };

        return $matches ? ['variant' => $ingredient, 'note' => null] : null;
    }
}
