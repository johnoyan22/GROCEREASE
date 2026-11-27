<?php

namespace Tests\Feature;

use App\Models\AiRecommendationSetting;
use App\Models\StoreInventory;
use App\Services\AiRecommendation\ConversationContext;
use App\Services\AiRecommendation\SelectedStore;
use App\Services\FinancialPolicy;
use App\Services\InitialCatalog;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Tests\Support\TransactionTestCase;

class MealPlanningTest extends TransactionTestCase
{
    private string $path;

    protected function setUp(): void
    {
        parent::setUp();
        Http::swap(new Factory);
        Http::preventStrayRequests();
        config(['habel_ai.gemini.key' => null, 'habel_ai.gemini.model' => null]);
        $this->withHeader('Origin', 'http://localhost:5173');
        app(InitialCatalog::class)->install($this->store->store_id, $this->admin->id, 20);
        $this->path = '/api/shopper/stores/'.$this->store->store_id.'/ai-recommendations';
        $this->signIn($this->shopper)->putJson('/api/shopper/selected-store', ['store_id' => $this->store->store_id])->assertOk();
    }

    private function ask(string $query): array
    {
        return $this->postJson($this->path.'/ask', ['query' => $query])->assertOk()->json();
    }

    private function inventory(string $key): StoreInventory
    {
        return StoreInventory::whereHas('product', fn ($q) => $q->where('initial_catalog_key', $key)->where('store_id', $this->store->store_id))->firstOrFail();
    }

    private function provider(array $body, ?callable $during = null): void
    {
        Http::swap(new Factory);
        Http::preventStrayRequests();
        config(['habel_ai.gemini.key' => 'fixture-only-key', 'habel_ai.gemini.model' => 'fixture-model']);
        Http::fake(function () use ($body, $during) {
            if ($during) {
                $during();
            }

            return Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode($body)]]]]]]);
        });
    }

    public function test_exact_household_example_produces_a_real_under_budget_dinner(): void
    {
        $r = $this->ask('In our house we are total of 4, 2 adults, 1 teen and 1 child. Our budget is 3000 pesos and we want something high in protein. What can we buy tonight for dinner?');
        $i = $r['data']['intent'];
        $p = $r['data']['plan'];
        $this->assertSame(4, $i['headcount']);
        $this->assertSame(['adults' => 2, 'teens' => 1, 'children' => 1], $i['composition']);
        $this->assertSame(300000, $i['budget_centavos']);
        $this->assertSame('dinner', $i['meal']);
        $this->assertContains('high_protein', $i['preferences']);
        $this->assertSame('complete', $p['kind']);
        $this->assertTrue($p['fits_all']);
        $this->assertSame(16500, $p['subtotal_centavos']);
        $this->assertSame(283500, $p['remaining_budget_centavos']);
        $this->assertSame(2, collect($r['data']['items'])->firstWhere('ingredient', 'tuna')['quantity']);
        $this->assertSame(400, collect($r['data']['items'])->firstWhere('ingredient', 'pasta')['used_grams']);
        $this->assertStringContainsString('unknown', $p['allergen_note']);
        $this->assertStringNotContainsString('calories', json_encode($r['data']['items']));
        foreach ($r['data']['items'] as $item) {
            $this->assertSame($this->store->store_id, $item['store_id']);
            $this->assertSame($item['unit_price_centavos'] * $item['quantity'], $item['line_total_centavos']);
        }
        $this->assertDatabaseCount('orders', 1);
        $this->assertDatabaseCount('order_payments', 0);
        Http::assertNothingSent();
    }

    public function test_package_rounding_exclusions_and_followups_preserve_the_household(): void
    {
        $r = $this->ask('Dinner for 5 people under PHP 3000, high protein, no chicken');
        $this->assertSame('complete', $r['data']['plan']['kind']);
        $this->assertSame(2, collect($r['data']['items'])->firstWhere('ingredient', 'pasta')['quantity']);
        $r = $this->ask('Make it cheaper');
        $this->assertSame(5, $r['data']['intent']['headcount']);
        $this->assertSame(300000, $r['data']['intent']['budget_centavos']);
        $this->assertContains('chicken', $r['data']['intent']['exclusions']);
        $this->assertFalse($r['data']['plan']['fits_all']);
        $this->assertLessThan(31500, $r['data']['plan']['checkout_estimate_centavos']);
        $this->deleteJson($this->path.'/context')->assertOk();
        $r = $this->ask('Make it cheaper');
        $this->assertSame('clarification', $r['data']['plan']['kind']);
    }

    public function test_mixed_language_and_conflicting_totals_get_one_useful_clarification(): void
    {
        $r = $this->ask('Para sa 4 ka tawo, 2 adults, 1 teen ug 1 bata, budget 3000, high protein para panihapon');
        $this->assertSame('ceb', $r['data']['intent']['language']);
        $this->assertSame(4, $r['data']['intent']['headcount']);
        $this->assertSame('complete', $r['data']['plan']['kind']);
        $r = $this->ask('Total of 4: 2 adults, 2 teens, 1 child, budget 3000 dinner');
        $this->assertSame('clarification', $r['data']['plan']['kind']);
        $this->assertCount(0, $r['data']['items']);
        $r = $this->ask('Total of 5 people');
        $this->assertSame(5, $r['data']['intent']['headcount']);
        $this->assertSame(300000, $r['data']['intent']['budget_centavos']);
        $this->assertSame('complete', $r['data']['plan']['kind']);
    }

    public function test_unavailable_stock_units_budget_and_unsupported_meals_are_not_full_recipes(): void
    {
        $r = $this->ask('Dinner for 4 under 1 peso');
        $this->assertFalse($r['data']['plan']['fits_all']);
        $this->assertLessThanOrEqual(100, $r['data']['plan']['checkout_estimate_centavos']);
        foreach (['chicken-drumsticks-1kg', 'ground-pork-1kg', 'century-tuna-oil-155g', 'century-tuna-spicy-155g'] as $key) {
            $this->inventory($key)->forceFill(['soft_stock_qty' => 20])->save();
        }
        $r = $this->ask('High protein dinner for 4 under 3000 pesos');
        $this->assertSame('partial', $r['data']['plan']['kind']);
        $this->assertNotEmpty($r['data']['plan']['limitations']);
        $r = $this->ask('Adobo for 4 under 3000 pesos');
        $this->assertFalse($r['data']['plan']['fits_all']);
        $this->inventory('royal-spaghetti-400g')->product->update(['size_amount' => null, 'size_unit' => null]);
        $this->inventory('el-real-macaroni-400g')->product->update(['size_amount' => null, 'size_unit' => null]);
        $r = $this->ask('Spaghetti for 4 under 3000 pesos');
        $this->assertStringContainsString('Package weight', implode(' ', $r['data']['plan']['limitations']));
    }

    public function test_other_store_options_are_separate_public_and_do_not_switch_or_mutate_cart(): void
    {
        app(InitialCatalog::class)->install($this->otherStore->store_id, $this->admin->id, 20);
        $this->inventory('ufc-tomato-200g')->update(['status' => 'inactive']);
        $this->inventory('ufc-spaghetti-sauce-250g')->update(['status' => 'inactive']);
        $r = $this->ask('Dinner for 4 under 3000 pesos');
        $this->assertFalse($r['data']['plan']['fits_all']);
        $this->assertNotEmpty($r['data']['other_store_options']);
        foreach ($r['data']['items'] as $item) {
            $this->assertSame($this->store->store_id, $item['store_id']);
        }
        $this->assertSame($this->otherStore->store_id, $r['data']['other_store_options'][0]['store_id']);
        $this->assertArrayNotHasKey('unit_purchase_cost_centavos', $r['data']['other_store_options'][0]);
        $this->getJson($this->path)->assertOk();
        $this->getJson(str_replace('/'.$this->store->store_id.'/', '/'.$this->otherStore->store_id.'/', $this->path))->assertConflict();
        $this->putJson('/api/shopper/selected-store', ['store_id' => $this->otherStore->store_id])->assertOk();
        $this->putJson('/api/shopper/selected-store', ['store_id' => $this->store->store_id])->assertOk();
        $r = $this->ask('Make it cheaper');
        $this->assertSame('clarification', $r['data']['plan']['kind']);
    }

    public function test_provider_fake_prices_and_late_stock_changes_cannot_establish_a_plan(): void
    {
        $this->provider(['product_ids' => [999999], 'budget' => 3000, 'headcount' => 4, 'price' => 0.01, 'meal' => 'dinner'], function () {
            foreach (['chicken-drumsticks-1kg', 'ground-pork-1kg', 'century-tuna-oil-155g', 'century-tuna-spicy-155g'] as $key) {
                $this->inventory($key)->update(['status' => 'inactive']);
            }
        });
        $r = $this->ask('High protein dinner for 4 under 3000 pesos');
        $this->assertFalse($r['data']['plan']['fits_all']);
        foreach ($r['data']['items'] as $item) {
            $this->assertNotSame(999999, $item['product_id']);
        }
    }

    public function test_images_require_confirmation_and_keep_consent_and_scope_guards(): void
    {
        $image = UploadedFile::fake()->createWithContent('meal.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='));
        $this->provider(['product_ids' => [$this->inventory('royal-spaghetti-400g')->product_id], 'detected' => ['Spaghetti']]);
        $this->postJson($this->path.'/image', ['image' => $image, 'note' => 'for 4 under 3000 pesos'])->assertUnprocessable();
        $r = $this->postJson($this->path.'/image', ['image' => $image, 'note' => 'for 4 under 3000 pesos', 'provider_consent' => true])->assertOk()->assertJsonPath('data.needs_confirmation', true)->json();
        $this->assertFalse($r['data']['plan']['fits_all']);
        $r = $this->ask('Yes, spaghetti for 4 people');
        $this->assertFalse($r['data']['needs_confirmation']);
        $this->assertSame('complete', $r['data']['plan']['kind']);
    }

    public function test_combined_package_allowances_and_fee_inclusive_budgets_are_honest(): void
    {
        foreach (['century-tuna-oil-155g', 'century-tuna-spicy-155g'] as $key) {
            $this->inventory($key)->forceFill(['max_per_order' => 1])->save();
        }
        $r = $this->ask('Tuna pasta dinner for 4 under 500 pesos');
        $this->assertSame('complete', $r['data']['plan']['kind']);
        $tuna = collect($r['data']['items'])->where('ingredient', 'tuna');
        $this->assertCount(2, $tuna);
        $this->assertSame(300, $tuna->sum('used_grams'));
        $this->app->instance(FinancialPolicy::class, new class extends FinancialPolicy
        {
            public function current(int $storeId): array
            {
                return ['fee_enabled' => true, 'rate_bps' => 1000, 'cap_centavos' => null];
            }
        });
        $r = $this->ask('Tuna pasta dinner for 4 under 170 pesos');
        $p = $r['data']['plan'];
        $this->assertFalse($p['fits_all']);
        $this->assertSame(intdiv($p['subtotal_centavos'] * 1000 + 5000, 10000), $p['service_fee_centavos']);
        $this->assertLessThanOrEqual(17000, $p['checkout_estimate_centavos']);
        $r = $this->ask('Make it cheaper');
        $this->assertLessThan($p['checkout_estimate_centavos'], $r['data']['plan']['checkout_estimate_centavos']);
    }

    public function test_named_meals_unknown_allergens_and_numerical_clarification_do_not_overclaim(): void
    {
        $r = $this->ask('Chicken dinner for 4 under 500');
        $this->assertSame('tomato_chicken', $r['data']['plan']['recipe_id']);
        $r = $this->ask('No chicken');
        $this->assertSame(4, $r['data']['intent']['headcount']);
        $this->assertNotContains('chicken', array_column($r['data']['items'], 'ingredient'));
        $r = $this->ask('Spaghetti dinner for 4, no peanuts, under 500');
        $this->assertFalse($r['data']['plan']['fits_all']);
        $this->assertStringContainsString('Allergen', implode(' ', $r['data']['plan']['limitations']));
        $r = $this->ask('Total 4, 2 adults, 2 teens and 1 child, dinner under 500');
        $this->assertSame('clarification', $r['data']['plan']['kind']);
        $r = $this->ask('4');
        $this->assertSame(4, $r['data']['intent']['headcount']);
        $this->assertSame('complete', $r['data']['plan']['kind']);
    }

    public function test_context_isolated_between_accounts_and_a_new_session(): void
    {
        $this->ask('Spaghetti for 5 under 500');
        $this->signIn($this->other)->getJson($this->path)->assertConflict();
        $this->putJson('/api/shopper/selected-store', ['store_id' => $this->store->store_id])->assertOk();
        $r = $this->ask('Make it cheaper');
        $this->assertSame('clarification', $r['data']['plan']['kind']);
        $this->signIn($this->shopper)->withSession(['shopper_selected_store' => null, 'shopper_ai_nonce' => null]);
        $this->putJson('/api/shopper/selected-store', ['store_id' => $this->store->store_id])->assertOk();
        $r = $this->ask('Make it cheaper');
        $this->assertSame('clarification', $r['data']['plan']['kind']);
        $this->postJson($this->path.'/ask', ['query' => 'Spaghetti', 'context' => ['headcount' => 999]])->assertUnprocessable();
    }

    public function test_only_explicit_compatible_pantry_quantities_reduce_purchases(): void
    {
        $r = $this->ask('Chicken dinner for 4 under 500. We already have 1 kg chicken.');
        $this->assertSame('complete', $r['data']['plan']['kind']);
        $this->assertSame(2500, $r['data']['plan']['subtotal_centavos']);
        $this->assertNotContains('chicken', array_column($r['data']['items'], 'ingredient'));
        $r = $this->ask('No chicken');
        $this->assertNotContains('chicken', array_column($r['data']['items'], 'ingredient'));
        $this->assertStringNotContainsString('of chicken', implode(' ', $r['data']['plan']['assumptions']));
        $r = $this->ask('Chicken dinner for 4 under 500. We already have chicken.');
        $this->assertContains('chicken', array_column($r['data']['items'], 'ingredient'));
        $r = $this->ask('Chicken dinner for 4 under 500. We already have 1 piece chicken.');
        $this->assertContains('chicken', array_column($r['data']['items'], 'ingredient'));
    }

    public function test_late_disable_store_switch_and_reset_reject_stale_provider_work(): void
    {
        AiRecommendationSetting::create(['store_id' => $this->store->store_id, 'enabled' => true]);
        $this->provider(['product_ids' => []], function () {
            AiRecommendationSetting::forStore($this->store->store_id)->update(['enabled' => false]);
        });
        $this->postJson($this->path.'/ask', ['query' => 'Spaghetti for 4'])->assertOk()->assertJsonPath('meta.enabled', false)->assertJsonCount(0, 'data.items');
        AiRecommendationSetting::forStore($this->store->store_id)->update(['enabled' => true]);
        $this->provider(['product_ids' => []], function () {
            app(ConversationContext::class)->clear(request(), $this->store->store_id);
        });
        $this->postJson($this->path.'/ask', ['query' => 'Spaghetti for 4'])->assertConflict();
        $this->provider(['product_ids' => []], function () {
            app(SelectedStore::class)->select(request(), $this->otherStore->store_id);
        });
        $this->postJson($this->path.'/ask', ['query' => 'Spaghetti for 4'])->assertConflict();
    }
}
