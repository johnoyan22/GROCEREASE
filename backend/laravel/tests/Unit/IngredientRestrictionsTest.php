<?php

namespace Tests\Unit;

use App\Services\AiRecommendation\IngredientRestrictions;
use App\Services\AiRecommendation\MealIntent;
use App\Services\AiRecommendation\QueryParser;
use Tests\TestCase;

class IngredientRestrictionsTest extends TestCase
{
    private function intent(string $text): array { return app(QueryParser::class)->parse($text)['intent']; }

    public function test_lists_respect_supported_connectors_and_language_aliases(): void
    {
        foreach ([
            ['No tuna or pork', ['tuna', 'pork']], ['without chicken and pork', ['chicken', 'pork']],
            ['No: tuna/pork', ['tuna', 'pork']], ['avoid both tuna and pork', ['tuna', 'pork']], ['neither tuna nor pork', ['tuna', 'pork']],
            ['pork-free', ['pork']], ['tuna free', ['tuna']],
            ['avoid tuna, pork, and chicken', ['tuna', 'pork', 'chicken']], ['no tuna and/or pork', ['tuna', 'pork']],
            ['walay tuna ug baboy', ['tuna', 'pork']], ['ayaw og manok o baboy', ['chicken', 'pork']],
            ['walang manok at baboy', ['chicken', 'pork']], ['huwag tuna o baboy', ['tuna', 'pork']],
            ['no tomato sauce or spaghetti sauce', ['tomato_sauce', 'spaghetti_sauce']],
            ["don't include tuna or pork", ['tuna', 'pork']], ['pork is not allowed', ['pork']],
        ] as [$text, $expected]) {
            $intent = $this->intent('Dinner for 4, '.$text);
            $this->assertEqualsCanonicalizing($expected, $intent['exclusions'], $text);
            $this->assertFalse($intent['unverified_exclusion'], $text);
            $this->assertNull($intent['clarification'], $text);
            $this->assertSame([], $intent['allowed_ingredients'], $text);
        }
    }

    public function test_negation_scope_stops_at_positive_instructions_and_sentence_boundaries(): void
    {
        foreach (['No tuna or pork, use chicken for dinner', 'No tuna or pork. Chicken dinner', 'No tuna or pork, chicken instead'] as $text) {
            $intent = $this->intent($text);
            $this->assertEqualsCanonicalizing(['tuna', 'pork'], $intent['exclusions'], $text);
            $this->assertContains('chicken', $intent['ingredients'], $text);
            $this->assertNull($intent['clarification'], $text);
        }
        $intent = $this->intent('Dinner for 4, no spaghetti sauce or tuna');
        $this->assertNull($intent['dish']);
        $this->assertNotContains('pasta', $intent['ingredients']);
    }

    public function test_clear_permissions_lift_only_named_restrictions_and_preserve_household(): void
    {
        $old = $this->intent('Dinner for 4, budget 3000, no tuna or pork');
        foreach (['Pork is okay now', 'Pwede na ang baboy', 'Include pork'] as $update) {
            $next = app(MealIntent::class)->merge($this->intent($update), $old);
            $this->assertSame(['tuna'], $next['exclusions'], $update);
            $this->assertContains('pork', $next['allowed_ingredients']);
            $this->assertSame(4, $next['headcount']);
            $this->assertSame(300000, $next['budget_centavos']);
            $this->assertNull($next['clarification']);
            $next = app(IngredientRestrictions::class)->reconcile($next, ['pork', 'chicken']);
            $this->assertNotContains('pork', $next['exclusions']);
            $this->assertContains('chicken', $next['exclusions']);
        }
    }

    public function test_conflicts_and_unfinished_lists_ask_a_question_and_can_be_resolved(): void
    {
        foreach (['Dinner, no pork, use pork', 'Dinner, no pork, pork is okay now', 'Dinner, no tuna or', 'Dinner, no longer avoid pork', 'Red meat is okay now', 'Dinner, no tuna or pork is allowed'] as $text) {
            $this->assertNotNull($this->intent($text)['clarification'], $text);
        }
        $old = $this->intent('Dinner for 4, no pork');
        $conflict = app(MealIntent::class)->merge($this->intent('Use pork instead'), $old);
        $this->assertNotNull($conflict['clarification']);
        $resolved = app(MealIntent::class)->merge($this->intent('Pork is okay now'), $conflict);
        $this->assertNull($resolved['clarification']);
        $this->assertSame([], $resolved['exclusions']);
        $dishUpdate = app(MealIntent::class)->merge($this->intent('Spaghetti'), $old);
        $this->assertSame(['pork'], $dishUpdate['exclusions']);
        $this->assertSame(4, $dishUpdate['headcount']);
        $this->assertSame('spaghetti', $dishUpdate['dish']);
        $unfinished = $this->intent('Dinner for 4, no tuna or');
        $resolved = app(MealIntent::class)->merge($this->intent('No tuna or pork'), $unfinished);
        $this->assertNull($resolved['clarification']);
    }

    public function test_unknown_restrictions_are_bounded_preserved_and_explicitly_resolvable(): void
    {
        $old = $this->intent('Dinner for 4, no beef or pork');
        $this->assertTrue($old['unverified_exclusion']);
        $this->assertSame(['beef'], $old['unresolved_exclusions']);
        $next = app(MealIntent::class)->merge($this->intent('Make it cheaper'), $old);
        $this->assertSame(['beef'], $next['unresolved_exclusions']);
        $next = app(MealIntent::class)->merge($this->intent('Beef is okay now'), $next);
        $this->assertFalse($next['unverified_exclusion']);
        $this->assertSame(['pork'], $next['exclusions']);
        $this->assertArrayNotHasKey('positive_text', $next);
        $long = $this->intent('Dinner, no '.implode(' or ', array_fill(0, 20, 'tuna')));
        $this->assertNotNull($long['clarification']);
    }

    public function test_legacy_context_missing_new_fields_remains_conservative(): void
    {
        $old = $this->intent('Dinner for 4, no pork');
        unset($old['allowed_ingredients'], $old['restriction_conflicts'], $old['restriction_pending'], $old['unresolved_exclusions']);
        $old['unverified_exclusion'] = true;
        $next = app(MealIntent::class)->merge($this->intent('Make it cheaper'), $old);
        $this->assertSame(['pork'], $next['exclusions']);
        $this->assertTrue($next['unverified_exclusion']);
    }
}
