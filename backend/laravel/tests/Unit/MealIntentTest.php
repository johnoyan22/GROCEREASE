<?php

namespace Tests\Unit;

use App\Services\AiRecommendation\CatalogContext;
use App\Services\AiRecommendation\ImageUnderstanding;
use App\Services\AiRecommendation\MealIntent;
use App\Services\AiRecommendation\QueryParser;
use App\Services\AiRecommendation\QueryUnderstanding;
use App\Services\AiRecommendation\RecipeBook;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class MealIntentTest extends TestCase
{
    public function test_partial_requests_and_mixed_languages_preserve_explicit_constraints(): void
    {
        $parser = app(QueryParser::class);
        foreach ([
            ['Budget PHP 500', null, null, 500, null],
            ['For four people', 4, null, null, null],
            ['Spaghetti', null, null, null, 'spaghetti'],
            ['Dinner', null, 'dinner', null, null],
            ['Para sa apat katao, hapunan, badyet 500 pesos', 4, 'dinner', 500, null],
            ['Para sa upat ka tawo, budget 500, panihapon', 4, 'dinner', 500, null],
        ] as [$text,$people,$meal,$budget,$dish]) {
            $intent = $parser->parse($text)['intent'];
            $this->assertSame($people, $intent['headcount'], $text);
            $this->assertSame($meal, $intent['meal'], $text);
            $this->assertEquals($budget, $intent['budget'], $text);
            $this->assertSame($dish, $intent['dish'], $text);
            $this->assertTrue($intent['planning'], $text);
        }
        $this->assertNull($parser->parse('Dinner for 4 people, 2 adults')['intent']['clarification']);
        $this->assertNotNull($parser->parse('Dinner for 4 people, 5 adults')['intent']['clarification']);
        $previous = $parser->parse('Spaghetti dinner for 4 under 500, high protein')['intent'];
        $next = app(MealIntent::class)->merge($parser->parse('No pork, make it sweet instead')['intent'], $previous);
        $this->assertSame(4, $next['headcount']);
        $this->assertSame(50000, $next['budget_centavos']);
        $this->assertContains('pork', $next['exclusions']);
        $this->assertContains('sweet', $next['preferences']);
        $next = app(MealIntent::class)->merge($parser->parse('Budget 200')['intent'], $previous);
        $this->assertSame('spaghetti', $next['dish']);
        $this->assertSame(20000, $next['budget_centavos']);
        $this->assertFalse($next['cheaper']);
        $this->assertSame([], $parser->parse('Chicken for dinner')['intent']['pantry']);
        $this->assertContains('chicken', $parser->parse('We already have chicken. Dinner for 4')['intent']['pantry']);
        $this->assertTrue($parser->parse('Dinner, no beef')['intent']['unverified_exclusion']);
        $this->assertContains('tuna', $parser->parse('Dinner, no seafood')['intent']['exclusions']);
    }

    public function test_package_metadata_does_not_invent_piece_weights_or_volume_conversions(): void
    {
        $book = new RecipeBook;
        $this->assertSame(1000, $book->grams((object) ['size_amount' => '1.0000', 'size_unit' => 'kg']));
        $this->assertSame(200, $book->grams((object) ['size_amount' => '200.0000', 'size_unit' => 'g']));
        $this->assertNull($book->grams((object) ['size_amount' => '0.0001', 'size_unit' => 'kg']));
        foreach ([['0.25', 'kg', 250], ['1', 'kg', 1000], ['250', 'g', 250], ['250', 'mL', null], ['1', 'piece', null], [null, null, null], ['0', 'g', null], ['-1', 'kg', null], ['0.5', 'g', null]] as [$amount,$unit,$grams]) {
            $this->assertSame($grams, $book->grams((object) ['size_amount' => $amount, 'size_unit' => $unit]));
        }
        $this->assertFalse($book->matches('pasta', (object) ['product_name' => 'Spaghetti Sauce 250g']));
        $this->assertFalse($book->matches('tuna', (object) ['product_name' => 'Spicy Tuna Flavoured Crackers']));
    }

    public function test_provider_cannot_establish_an_out_of_range_household_from_composition(): void
    {
        config(['habel_ai.gemini.key' => 'fixture', 'habel_ai.gemini.model' => 'fixture']);
        $catalog = collect([(object) ['product_id' => 1, 'store_inventory_id' => 1, 'product_name' => 'Rice', 'category' => 'Staples', 'selling_price' => '10.00', 'available_stock' => 20, 'max_per_order' => null]]);
        foreach ([0, 50] as $n) {
            Http::swap(new Factory);
            Http::preventStrayRequests();
            Http::fake(fn () => Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode(['product_ids' => [], 'meal' => 'dinner', 'composition' => ['adults' => $n, 'teens' => $n, 'children' => $n]])]]]]]]));
            $parsed = app(QueryUnderstanding::class)->understand('Suggest a meal', $catalog);
            $this->assertNotNull($parsed['intent']['clarification']);
        }
    }

    public function test_retrieval_ranks_late_relevant_products_and_provider_ids_stay_inside_supplied_catalog(): void
    {
        Http::swap(new Factory);
        Http::preventStrayRequests();
        config(['habel_ai.gemini.key' => 'fixture-only', 'habel_ai.gemini.model' => 'fixture-model']);
        $catalog = collect(range(1, 450))->map(fn ($id) => (object) ['product_id' => $id, 'store_inventory_id' => $id, 'product_name' => $id === 450 ? 'Rare Royal Spaghetti' : 'Shampoo '.$id, 'category' => 'Fixture', 'selling_price' => '10.25', 'size_amount' => '400', 'size_unit' => 'g', 'selling_unit' => 'pack', 'available_stock' => 20, 'max_per_order' => 5]);
        $rows = app(CatalogContext::class)->retrieve($catalog, 'Rare Royal Spaghetti', 3);
        $this->assertSame(450, $rows->first()->product_id);
        Http::fake(fn () => Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode(['product_ids' => [450, 99999], 'price' => 0.01])]]]]]]));
        $parsed = app(QueryUnderstanding::class)->understand('Rare Royal Spaghetti', $catalog);
        $this->assertSame([450], $parsed['product_ids']);
        Http::assertSent(fn ($r) => str_contains($r->data()['contents'][0]['parts'][0]['text'], '"price_php":"10.25"') && ! str_contains($r->body(), '@'));
        $image = UploadedFile::fake()->createWithContent('meal.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='));
        Http::swap(new Factory);
        Http::preventStrayRequests();
        Http::fakeSequence()
            ->push(['candidates' => [['content' => ['parts' => [['text' => json_encode(['product_ids' => [], 'detected' => ['Rare Royal Spaghetti']])]]]]]])
            ->push(['candidates' => [['content' => ['parts' => [['text' => json_encode(['product_ids' => [450, 99999], 'detected' => ['Spaghetti']])]]]]]]);
        $parsed = app(ImageUnderstanding::class)->understand($image, null, $catalog);
        $this->assertSame([450], $parsed['product_ids']);
        $this->assertTrue($parsed['needs_confirmation']);
        Http::assertSent(fn ($r) => str_contains($r->body(), 'Rare Royal Spaghetti'));
    }
}
