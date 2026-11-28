<?php

namespace App\Services\AiRecommendation;

/** A bounded restriction grammar. Unknown terms are retained, never interpreted as safe. */
class IngredientRestrictions
{
    private const NEGATION = '(?:no|without|exclude|avoid|neither|not(?!\s+(?:allowed|okay|ok)\b)|(?:do\s+not|don[\x{0027}\x{2019}]t)\s+(?:want|include|use|add|eat)|walay|walang|ayaw(?:\s+(?:ng|og|ug))?|dili(?:\s+(?:ug|og))?|huwag(?:\s+ng)?|bawal(?:\s+ang)?)';
    private const CONNECTOR = '(?:and\/or|and|or|nor|ug|og|o|at|pati|&)';
    private const ALLOWED = '(?:(?:is|are|ay)\s+)?(?:okay|ok|allowed|fine|pwede|puwede)(?:\s+(?:now|na))?';

    private function aliases(): array
    {
        // Long phrases take precedence over their component words.
        return ['tomato_sauce' => MealIntent::INGREDIENTS['tomato_sauce'], 'spaghetti_sauce' => MealIntent::INGREDIENTS['spaghetti_sauce']]
            + MealIntent::INGREDIENTS + ['meat' => 'meat|karne'];
    }

    private function term(string $tail): ?array
    {
        foreach ($this->aliases() as $key => $words) {
            if (preg_match('/^(?:'.$words.')\b/u', $tail, $m)) return [$key, strlen($m[0])];
        }
        if (preg_match('/^[\p{L}][\p{L}-]{0,39}\b/u', $tail, $m)) return [$m[0], strlen($m[0])];

        return null;
    }

    private function keys(string $term): array
    {
        return $term === 'meat' ? ['chicken', 'pork', 'tuna'] : [$term];
    }

    public function parse(string $text): array
    {
        $text = preg_replace('/\s+/u', ' ', mb_strtolower($text));
        $excluded = []; $allowed = []; $spans = []; $pending = false;
        preg_match_all('/\b'.self::NEGATION.'(?:\s*[:\-]\s*|\s+)(?:(?:any|more|both)\s+)?/u', $text, $negations, PREG_OFFSET_CAPTURE);
        foreach ($negations[0] as [$prefix, $start]) {
            $offset = $start + strlen($prefix); $count = 0; $commaClause = false;
            while ($count++ < 16) {
                $term = $this->term(substr($text, $offset));
                if (! $term) { $pending = true; break; }
                [$key, $length] = $term;
                // A new instruction after a comma is not another excluded ingredient.
                if (in_array($key, ['use', 'add', 'allow', 'include', 'want', 'with', 'but', 'instead', 'budget', 'for', 'make', 'dinner', 'lunch', 'breakfast', 'snack', 'no', 'without', 'not', 'longer'], true)) {
                    if ($count === 1) $pending = true;
                    break;
                }
                if (preg_match('/^\s+'.self::ALLOWED.'\b/u', substr($text, $offset + $length))) {
                    if ($count === 1 || ! $commaClause) $pending = true;
                    break;
                }
                if ($count > 1 && preg_match('/^\s+(?:instead|na\s+lang)\b/u', substr($text, $offset + $length))) break;
                $excluded = [...$excluded, ...$this->keys($key)];
                $offset += $length;
                if (! preg_match('/^\s*(?:,\s*(?:'.self::CONNECTOR.'\s+)?|[\/&]\s*|'.self::CONNECTOR.'\s+)/u', substr($text, $offset), $separator)) {
                    if (preg_match('/^\s+'.self::CONNECTOR.'\s*(?:[.!?]|$)/u', substr($text, $offset))) $pending = true;
                    break;
                }
                $after = $offset + strlen($separator[0]);
                // Commas may separate a list or start another clause. A bare connector must have a term.
                if (! $this->term(substr($text, $after))) {
                    if (! str_contains($separator[0], ',')) $pending = true;
                    break;
                }
                $commaClause = str_contains($separator[0], ',');
                $offset = $after;
            }
            if ($count > 16) $pending = true;
            $spans[] = [$start, $offset - $start];
        }
        preg_match_all('/\b([\p{L}][\p{L}-]{0,39}(?:\s+sauce)?)\s+(?:(?:is|are|ay)\s+)?(?:not\s+(?:allowed|okay|ok)|bawal)\b/u', $text, $postNegations, PREG_OFFSET_CAPTURE);
        foreach ($postNegations[0] as $i => [$phrase, $start]) {
            $term = $this->term($postNegations[1][$i][0]);
            if ($term) $excluded = [...$excluded, ...$this->keys($term[0])];
            $spans[] = [$start, strlen($phrase)];
        }
        preg_match_all('/\b([\p{L}][\p{L}-]{0,39}(?:\s+sauce)?)(?:\s*-\s*|\s+)free\b/u', $text, $freeTerms, PREG_OFFSET_CAPTURE);
        foreach ($freeTerms[0] as $i => [$phrase, $start]) {
            $term = $this->term($freeTerms[1][$i][0]);
            if ($term) $excluded = [...$excluded, ...$this->keys($term[0])];
            $spans[] = [$start, strlen($phrase)];
        }
        // Explicit permission lifts only the named restriction, not the whole prior list.
        preg_match_all('/\b([\p{L}][\p{L}-]{0,39}(?:\s+sauce)?)\s+'.self::ALLOWED.'\b/u', $text, $permissions, PREG_OFFSET_CAPTURE);
        foreach ($permissions[0] as $i => [$phrase, $start]) {
            if ($this->inside($start, $spans)) continue;
            $term = $this->term($permissions[1][$i][0]);
            if ($term && $term[0] === 'meat' && preg_match('/\b(red|white|pork|chicken|fish|tuna|beef)\s+$/u', substr($text, 0, $start))) {
                $pending = true;
                continue;
            }
            if ($term && ! in_array($term[0], ['not', 'is', 'are', 'ay'], true)) $allowed = [...$allowed, ...$this->keys($term[0])];
            $spans[] = [$start, strlen($phrase)];
        }
        preg_match_all('/\b(?:(?:allow|include)\s+|pwede\s+(?:na\s+)?(?:ang\s+)?|puwede\s+(?:na\s+)?(?:ang\s+)?)([\p{L}\s-]+)/u', $text, $prefixPermissions, PREG_OFFSET_CAPTURE);
        foreach ($prefixPermissions[0] as $i => [$phrase, $start]) {
            if ($this->inside($start, $spans)) continue;
            $tail = ltrim($prefixPermissions[1][$i][0]); $term = $this->term($tail);
            if ($term) {
                $allowed = [...$allowed, ...$this->keys($term[0])];
                $spans[] = [$start, strlen($phrase) - strlen($tail) + $term[1]];
            }
        }
        if (preg_match('/\b(?:vegetarian|vegan)\b/u', $text, $m, PREG_OFFSET_CAPTURE)) {
            $excluded = [...$excluded, 'chicken', 'pork', 'tuna']; $spans[] = [$m[0][1], strlen($m[0][0])];
        }
        $exclusions = array_values(array_intersect(array_keys(MealIntent::INGREDIENTS), $excluded));
        $unknown = array_slice(array_values(array_unique(array_diff($excluded, array_keys(MealIntent::INGREDIENTS)))), 0, 16);
        // Mask every restriction span when discovering positive ingredient requests.
        $positive = $text;
        foreach ($spans as [$start, $length]) $positive = substr_replace($positive, str_repeat(' ', $length), $start, $length);

        return ['exclusions' => $exclusions, 'allowed_ingredients' => array_slice(array_values(array_unique($allowed)), 0, 16),
            'unresolved_exclusions' => $unknown, 'restriction_conflicts' => array_values(array_intersect($excluded, $allowed)),
            'restriction_pending' => $pending, 'positive_text' => $positive];
    }

    private function inside(int $offset, array $spans): bool
    {
        foreach ($spans as [$start, $length]) if ($offset >= $start && $offset < $start + $length) return true;

        return false;
    }

    public function merge(array $current, ?array $previous): array
    {
        $previous ??= [];
        $allowed = $current['allowed_ingredients'] ?? [];
        $touched = [...$current['exclusions'], ...$allowed];
        $current['exclusions'] = array_values(array_diff(array_unique([...($previous['exclusions'] ?? []), ...$current['exclusions']]), $allowed));
        $unknown = $previous['unresolved_exclusions'] ?? (($previous['unverified_exclusion'] ?? false) ? ['unspecified restriction'] : []);
        $current['unresolved_exclusions'] = array_slice(array_values(array_diff(array_unique([...$unknown, ...($current['unresolved_exclusions'] ?? [])]), $allowed)), 0, 16);
        $current['restriction_conflicts'] = array_values(array_unique([
            ...array_diff($previous['restriction_conflicts'] ?? [], $touched), ...($current['restriction_conflicts'] ?? []),
            ...array_intersect($current['explicit_ingredients'] ?? [], $current['exclusions']),
        ]));
        $current['restriction_pending'] = ($current['restriction_pending'] ?? false) || (! $touched && ($previous['restriction_pending'] ?? false));
        // Keep explicit permissions across provider calls and follow-ups, until explicitly excluded again.
        $permissions = array_values(array_diff(array_unique([...($previous['allowed_ingredients'] ?? []), ...$allowed]), $current['exclusions']));
        $current['allowed_ingredients'] = [...array_values(array_intersect(array_keys(MealIntent::INGREDIENTS), $permissions)),
            ...array_slice(array_values(array_diff($permissions, array_keys(MealIntent::INGREDIENTS))), -16)];
        if (count($current['restriction_conflicts']) > 25) {
            $current['restriction_conflicts'] = array_slice($current['restriction_conflicts'], 0, 25);
            $current['restriction_pending'] = true;
        }

        return $this->finish($current);
    }

    public function reconcile(array $intent, array $providerExclusions): array
    {
        $additional = array_diff($providerExclusions, $intent['allowed_ingredients'] ?? []);
        $intent['exclusions'] = array_values(array_unique([...$intent['exclusions'], ...$additional]));
        $intent['restriction_conflicts'] = array_values(array_unique([...($intent['restriction_conflicts'] ?? []), ...array_intersect($intent['explicit_ingredients'] ?? [], $additional)]));

        return $this->finish($intent);
    }

    public function finish(array $intent): array
    {
        $intent['unverified_exclusion'] = ! empty($intent['unresolved_exclusions']);
        if (! empty($intent['restriction_conflicts']) || ! empty($intent['restriction_pending'])) {
            $intent['planning'] = true;
            $intent['clarification'] = 'Which ingredients should I exclude, and which are allowed? Please state the updated restrictions.';
        }
        $intent['ingredients'] = array_values(array_diff($intent['ingredients'], $intent['exclusions']));

        return $intent;
    }

    public function excludes(array $intent, object|array $product): bool
    {
        $name = is_array($product) ? ($product['product_name'] ?? '') : ($product->product_name ?? '');
        foreach ($intent['exclusions'] ?? [] as $key) {
            $words = MealIntent::INGREDIENTS[$key] ?? null;
            if ($words && preg_match('/\b(?:'.$words.')\b/iu', $name)) return true;
            if (is_array($product) && ($product['ingredient'] ?? null) === $key) return true;
        }
        foreach ($intent['unresolved_exclusions'] ?? [] as $term) {
            if (preg_match('/\b'.preg_quote($term, '/').'\b/iu', $name)) return true;
        }

        return false;
    }
}
