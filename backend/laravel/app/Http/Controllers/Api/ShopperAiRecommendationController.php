<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiRecommendationSetting;
use App\Models\StoreInventory;
use App\Services\AiRecommendation\ConversationContext;
use App\Services\AiRecommendation\ImageUnderstanding;
use App\Services\AiRecommendation\IngredientRestrictions;
use App\Services\AiRecommendation\MealIntent;
use App\Services\AiRecommendation\MealPlanner;
use App\Services\AiRecommendation\OtherStoreOptions;
use App\Services\AiRecommendation\QueryParser;
use App\Services\AiRecommendation\QueryUnderstanding;
use App\Services\AiRecommendation\RecommendationEngine;
use App\Services\AiRecommendation\RecipeBook;
use App\Services\AiRecommendation\SelectedStore;
use App\Services\FinancialPolicy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class ShopperAiRecommendationController extends Controller
{
    public function __construct(private readonly RecommendationEngine $engine, private readonly QueryUnderstanding $understanding,
        private readonly ImageUnderstanding $images, private readonly SelectedStore $selection) {}

    public function selectStore(Request $request): JsonResponse
    {
        $input = $request->validate(['store_id' => ['required', 'integer', 'min:1'], 'user_id' => ['prohibited']]);
        abort_unless($request->hasSession(), 409, 'A signed-in browser session is required to select a supermarket.');
        $store = $this->selection->select($request, (int) $input['store_id']);

        return $this->respond(['store' => $store->only(['store_id', 'store_name', 'logo_url', 'address'])]);
    }

    public function index(Request $request, int $store): JsonResponse
    {
        $settings = $this->settings($request, $store);
        $input = $request->validate(['cart_inventory_ids' => ['sometimes', 'array', 'max:100'], 'cart_inventory_ids.*' => ['integer', 'min:1', 'distinct']]);
        $ids = array_map('intval', $input['cart_inventory_ids'] ?? []);
        $known = StoreInventory::forStore($store)->whereIn('store_inventory_id', $ids)
            ->whereHas('product', fn ($q) => $q->forStore($store))->count();
        if ($known !== count($ids)) {
            throw ValidationException::withMessages(['cart_inventory_ids' => 'Cart context must belong to the selected supermarket.']);
        }
        $result = $this->engine->recommend($request->user()->id, $ids, $settings);

        return $this->respond(['store_id' => $store, 'data' => $result['items'], 'meta' => ['enabled' => $settings->enabled, 'source' => $result['source']]]);
    }

    public function ask(Request $request, int $store): JsonResponse
    {
        $settings = $this->settings($request, $store);
        $input = $request->validate(['query' => ['required', 'string', 'min:1', 'max:500'], 'history' => ['prohibited'], 'context' => ['prohibited'], 'intent' => ['prohibited']]);
        $previous = app(ConversationContext::class)->get($request, $store);
        if (mb_strlen($input['query']) < 2 && ! (ctype_digit($input['query']) && ($previous['intent']['clarification'] ?? null))) {
            throw ValidationException::withMessages(['query' => 'Type at least 2 characters, or answer the household question with a number.']);
        }
        $token = app(ConversationContext::class)->begin($request, $store);
        $parsed = $this->understanding->understand($input['query'], $this->engine->catalog($settings), $previous['intent'] ?? null);
        if (($previous['image_pending'] ?? false) && preg_match('/\b(yes|oo|sakto|correct)\b/iu', $input['query']) && empty($parsed['product_ids'])) {
            $parsed['product_ids'] = $previous['product_ids'] ?? [];
        }
        if (($previous['image_pending'] ?? false) && $parsed['intent']['followup'] && ! preg_match('/\b(yes|oo|sakto|correct|this is|it is)\b/iu', $input['query']) && app(QueryParser::class)->parse($input['query'])['intent']['dish'] === null) {
            $parsed['needs_confirmation'] = true;
        }

        return $this->queryResponse($request, $store, $parsed, $token);
    }

    public function clearContext(Request $request, int $store): JsonResponse
    {
        $this->settings($request, $store);
        app(ConversationContext::class)->clear($request, $store);

        return $this->respond(['store_id' => $store, 'message' => 'Meal-planning context cleared.']);
    }

    public function image(Request $request, int $store): JsonResponse
    {
        $settings = $this->settings($request, $store);
        $input = $request->validate([
            'image' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:4096', 'dimensions:max_width=6000,max_height=6000'],
            'note' => ['nullable', 'string', 'max:300'], 'provider_consent' => ['required', 'accepted'],
        ]);
        if (! $settings->enabled) {
            return $this->queryResponse($request, $store, ['source' => 'disabled']);
        }
        abort_unless($this->images->isAvailable(), 503, 'Image understanding is unavailable. Use Ask anything with the local keyword fallback.');
        $token = app(ConversationContext::class)->begin($request, $store);
        $parsed = $this->images->understand($request->file('image'), $input['note'] ?? null, $this->engine->catalog($settings));
        abort_if($parsed === null, 503, 'The AI provider could not read that photo. Try again or use Ask anything.');
        $previous = app(ConversationContext::class)->get($request, $store);
        // A photo belongs to the active conversation until Start new request clears it.
        if ($previous) $parsed['intent']['followup'] = true;
        $parsed['intent'] = app(MealIntent::class)->merge($parsed['intent'], $previous['intent'] ?? null);
        foreach (['budget', 'headcount', 'affordable'] as $field) {
            $parsed[$field] = $parsed['intent'][$field];
        }

        return $this->queryResponse($request, $store, $parsed, $token);
    }

    public function alternatives(Request $request, int $store, int $item): JsonResponse
    {
        $settings = $this->settings($request, $store);

        return $this->respond(['store_id' => $store, 'data' => $this->engine->alternatives($item, $settings),
            'meta' => ['enabled' => $settings->enabled, 'alternatives_enabled' => $settings->include_alternatives]]);
    }

    public function cartCheck(Request $request, int $store, int $item): JsonResponse
    {
        $settings = $this->settings($request, $store);
        $input = $request->validate(['quantity' => ['required', 'integer', 'min:1', 'max:2147483647'],
            'expected_price' => ['required', 'numeric', 'min:0', 'decimal:0,2'], 'stock_version' => ['required', 'integer', 'min:0']]);
        $product = $this->engine->catalog($settings)->firstWhere('store_inventory_id', $item);
        abort_unless($product, 409, 'This recommendation is unavailable. Refresh recommendations.');
        abort_if($product->stock_version !== (int) $input['stock_version'] || $product->selling_price !== number_format((float) $input['expected_price'], 2, '.', ''),
            409, 'This recommendation changed. Refresh and review its current price and availability.');
        $limit = min($product->available_stock, $product->max_per_order ?? $product->available_stock);
        abort_if($input['quantity'] > $limit, 409, 'The requested cart quantity exceeds current availability or the per-order limit.');

        return $this->respond(['store_id' => $store, 'product' => $product]);
    }

    private function settings(Request $request, int $store): AiRecommendationSetting
    {
        $request->validate(['store_id' => ['prohibited'], 'user_id' => ['prohibited'], 'shopper_user_id' => ['prohibited'], 'cart_product_ids' => ['prohibited']]);
        abort_unless($request->hasSession(), 409, 'Select a supermarket in a signed-in browser session first.');
        $this->selection->require($request, $store);

        return AiRecommendationSetting::forStore($store);
    }

    private function queryResponse(Request $request, int $store, array $parsed, ?string $token = null): JsonResponse
    {
        $this->selection->require($request, $store);
        if ($token !== null) {
            app(ConversationContext::class)->requireCurrent($request, $store, $token);
        }
        // Resolve again after provider latency, including Supervisor disable/category changes.
        $settings = AiRecommendationSetting::forStore($store);
        $intent = $parsed['intent'] ?? app(QueryParser::class)->parse('')['intent'];
        $previous = app(ConversationContext::class)->get($request, $store);
        $ceiling = app(MealPlanner::class)->budgetCeiling($intent, $previous['total_centavos'] ?? null);
        $parsed['budget'] = $ceiling === null ? null : $ceiling / 100;
        $result = $this->engine->fromQuery($request->user()->id, $parsed, $settings);
        $plan = $settings->enabled ? app(MealPlanner::class)->plan($intent, $settings, $previous['total_centavos'] ?? null) : null;
        if ($plan !== null) {
            if ($plan['kind'] === 'partial' && ! $plan['items'] && $plan['missing_ingredients'] && $result['items'] && $intent['ingredients']) {
                // Keep explicitly matched products useful while clearly rejecting a complete serving claim.
                $allowedIngredients = array_unique([...$intent['ingredients'], ...$plan['missing_ingredients']]);
                $plan['items'] = array_values(array_filter($result['items'], function ($item) use ($allowedIngredients, $intent) {
                    if (app(IngredientRestrictions::class)->excludes($intent, $item)) return false;
                    foreach ($allowedIngredients as $ingredient) {
                        if (app(RecipeBook::class)->matches($ingredient, (object) $item)) {
                            return true;
                        }
                    }

                    return false;
                }));
                $plan['subtotal_centavos'] = array_sum(array_column($plan['items'], 'line_total_centavos'));
                $plan['total'] = $plan['subtotal_centavos'] / 100;
                $policy = app(FinancialPolicy::class)->current($store);
                $plan['service_fee_centavos'] = app(FinancialPolicy::class)->fee($policy, $plan['subtotal_centavos']);
                $plan['checkout_estimate_centavos'] = $plan['subtotal_centavos'] + $plan['service_fee_centavos'];
                $plan['remaining_budget_centavos'] = $intent['budget_centavos'] !== null ? max(0, $intent['budget_centavos'] - $plan['checkout_estimate_centavos']) : null;
                $plan['quantity_policy'] = 'One unit per explicit product match: a partial shopping starting point, without a complete serving estimate.';
            }
            $result['items'] = $plan['items'];
            $result['total'] = $plan['total'];
            $result['source'] = $plan['kind'] === 'complete' ? 'meal_plan' : ($result['items'] ? 'partial_plan' : ($plan['kind'] === 'clarification' ? 'clarification' : 'no_match'));
        }
        $needsConfirmation = ($parsed['needs_confirmation'] ?? false) && $settings->enabled;
        if ($plan && $needsConfirmation) {
            $plan['needs_confirmation'] = true;
            $plan['fits_all'] = false;
        }
        $otherOptions = $settings->enabled && $settings->include_alternatives && $plan ? app(OtherStoreOptions::class)->find($store, $plan['missing_ingredients'], $intent) : [];
        $this->selection->require($request, $store);
        if ($token !== null) {
            app(ConversationContext::class)->requireCurrent($request, $store, $token);
        }
        if ($settings->enabled) {
            app(ConversationContext::class)->save($request, $store, $intent, ($plan ?? $result) + ['needs_confirmation' => $needsConfirmation]);
        } else {
            app(ConversationContext::class)->clear($request, $store);
        }

        return $this->respond(['store_id' => $store,
            'data' => ['items' => $result['items'], 'total' => $result['total'], 'parsed' => ['budget' => $intent['budget'], 'headcount' => $intent['headcount'], 'keywords' => $parsed['keywords'] ?? []],
                'intent' => $intent, 'plan' => $plan, 'estimate' => ['subtotal_centavos' => $plan['subtotal_centavos'] ?? $result['subtotal_centavos'] ?? 0, 'service_fee_centavos' => $plan['service_fee_centavos'] ?? $result['service_fee_centavos'] ?? 0, 'checkout_estimate_centavos' => $plan['checkout_estimate_centavos'] ?? $result['checkout_estimate_centavos'] ?? 0], 'other_store_options' => $otherOptions, 'detected' => $parsed['detected'] ?? [],
                'needs_confirmation' => $needsConfirmation, 'clarification' => $intent['clarification'] ?? ($needsConfirmation ? 'Please confirm the dish or product/package shown in the photo.' : null)],
            'meta' => ['enabled' => $settings->enabled, 'source' => $result['source'], 'understanding' => $parsed['source'],
                'estimate' => true, 'quantity_policy' => $plan['quantity_policy'] ?? ($plan ? 'Whole packages estimated from a reviewed recipe template; portions and nutritional adequacy are not guaranteed.' : 'One unit per matching product; no complete recipe or serving estimate is claimed.')]]);
    }

    private function respond(array $data): JsonResponse
    {
        return response()->json($data)->header('Cache-Control', 'no-store, private');
    }
}
