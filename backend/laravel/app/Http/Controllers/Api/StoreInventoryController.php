<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InventoryAvailabilityLog;
use App\Models\Product;
use App\Models\Category;
use App\Models\Store;
use App\Models\StoreInventory;
use App\Models\StockAdjustment;
use App\Models\User;
use App\Services\ProductPhoto;
use App\Services\StaffActivity;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

class StoreInventoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return $this->withAssignedStore($request, function (Store $store) use ($request) {
            $request->validate([...$this->protectedFields(), 'include_batches' => ['sometimes', 'boolean']]);
            $inventory = $this->ownedInventory($store)->with('product')
                ->orderBy('store_inventory_id')->get()
                ->map(fn (StoreInventory $item): array => $this->itemData($item, $request->boolean('include_batches', true)));

            return response()->json([
                'store' => $this->storeData($store),
                'inventory' => $inventory,
            ]);
        }, true);
    }

    public function batches(Request $request, int $item): JsonResponse
    {
        return $this->withAssignedStore($request, function (Store $store) use ($request, $item) {
            $validated = $request->validate([...$this->protectedFields(),
                'page' => ['sometimes', 'integer', 'min:1', 'max:2147483647'],
                'include_empty' => ['sometimes', 'boolean'], 'per_page' => ['prohibited'],
            ]);
            $inventory = $this->ownedInventory($store)->whereKey($item)->firstOrFail();
            $query = $inventory->batches();
            if (!$request->boolean('include_empty')) $query->where('remaining_quantity', '>', 0);
            $total = (clone $query)->count();
            $lastPage = max(1, (int) ceil($total / 5));
            $page = min((int) ($validated['page'] ?? 1), $lastPage);
            $rows = $query->orderByRaw('expiry_date IS NULL')->orderBy('expiry_date')->orderBy('id')
                ->offset(($page - 1) * 5)->limit(5)->get();
            $ids = $rows->modelKeys();
            $pending = StockAdjustment::whereIn('pending_batch_id', $ids)->pluck('id', 'pending_batch_id');
            $allocated = DB::table('order_batch_allocations')->whereIn('inventory_batch_id', $ids)
                ->where('status', 'reserved')->groupBy('inventory_batch_id')
                ->selectRaw('inventory_batch_id, SUM(quantity) AS allocated')->pluck('allocated', 'inventory_batch_id');
            $batches = $rows->map(fn ($batch) => [...$batch->receivingData(),
                'allocated_quantity' => (int) ($allocated[$batch->id] ?? 0),
                'pending_adjustment_id' => $pending[$batch->id] ?? null,
                'stock_version' => $inventory->stock_version,
            ]);

            return response()->json(['store' => $this->storeData($store),
                'pricing_suggestion' => $request->user()->role?->slug === 'supervisor' ? app(\App\Services\ProductMarkup::class)->suggestion($inventory) : null,
                'store_inventory_id' => $inventory->store_inventory_id, 'batches' => $batches,
                'pagination' => ['current_page' => $page, 'last_page' => $lastPage, 'per_page' => 5, 'total' => $total,
                    'from' => $total ? ($page - 1) * 5 + 1 : null, 'to' => $total ? min($page * 5, $total) : null],
            ])->header('Cache-Control', 'no-store, private');
        }, true);
    }

    public function store(Request $request, ProductPhoto $photos): JsonResponse
    {
        $uploaded = null;
        try {
            return $this->withAssignedStore($request, function (Store $store) use ($request, $photos, &$uploaded) {
                $validated = $request->validate(array_merge(
                    $this->writeRules(),
                    $this->productRules($store)
                ));

                if ($request->hasFile('photo')) $uploaded ??= $photos->save($validated['photo']);
                $product = Product::create(array_merge(
                    ['store_id' => $store->store_id],
                    $this->metadata($validated),
                    ['image_path' => $uploaded]
                ));
                $item = StoreInventory::create([
                    'store_id' => $store->store_id,
                    'product_id' => $product->product_id,
                    'selling_price' => $validated['selling_price'],
                    'status' => $validated['status'],
                    'hard_stock_qty' => 0,
                    'soft_stock_qty' => 0,
                ]);
                $this->recordAvailability($item, $request->user(), null);
                app(StaffActivity::class)->product($item->setRelation('product', $product), $request->user()->id, 'Product added');

                return response()->json([
                    'message' => 'Product added to your store.',
                    'store' => $this->storeData($store),
                    'inventory' => $this->itemData($item->refresh()->load('product')),
                ], 201);
            });
        } catch (Throwable $error) {
            $photos->discard($uploaded);
            if ($error instanceof UniqueConstraintViolationException) throw ValidationException::withMessages(['sku' => 'This SKU is already used by a product in your store.']);
            throw $error;
        }
    }

    public function supervisorPrice(Request $request, int $item): JsonResponse
    {
        return DB::transaction(function () use ($request, $item) {
            $context = app(\App\Services\StoreStaffAccess::class)->resolve($request->user(), ['supervisor']);
            $inventory = app(\App\Services\StoreStaffAccess::class)->inventory($context['store'], $item);
            abort_if(array_diff(array_keys($request->all()), ['selling_price', 'expected_price']), 422, 'Unsupported price field.');
            $in = $request->validate(['selling_price' => ['required', 'string', 'regex:/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,2})?$/D'], 'expected_price' => ['required', 'string']]);
            abort_unless($in['expected_price'] === $inventory->selling_price, 409, 'The selling price changed. Refresh before saving.');
            $toCents = fn ($value) => (int)explode('.', $value)[0] * 100 + (int)str_pad(explode('.', $value)[1] ?? '', 2, '0');
            $cents = $toCents($in['selling_price']);
            $previous = $toCents($inventory->selling_price);
            if ($cents !== $previous) {
                DB::table('selling_price_changes')->insert(['store_inventory_id' => $item, 'actor_id' => $context['user']->id, 'previous_centavos' => $previous, 'new_centavos' => $cents, 'created_at' => now()]);
                $inventory->selling_price = $in['selling_price']; $inventory->save();
                app(StaffActivity::class)->product($inventory, $context['user']->id, 'Selling price updated');
            }
            return response()->json(['message' => 'Selling price saved.', 'selling_price' => $inventory->selling_price]);
        }, 3);
    }

    public function update(Request $request, string $item, ProductPhoto $photos): JsonResponse
    {
        $uploaded = $previousPhoto = null;
        try {
            $response = $this->withAssignedStore($request, function (Store $store) use ($item, $request, $photos, &$uploaded, &$previousPhoto) {
                $inventory = $this->ownedInventory($store)
                    ->whereKey($item)->lockForUpdate()->firstOrFail();
                $product = Product::forStore($store->store_id)
                    ->whereKey($inventory->product_id)->lockForUpdate()->firstOrFail();

                $validated = $request->validate(array_merge(
                    $this->writeRules(),
                    $this->productRules($store, $product)
                ));

                $previousStatus = $inventory->status;
                $metadata = $this->metadata($validated, $product);
                if ($request->hasFile('photo') || $request->boolean('remove_photo')) {
                    $previousPhoto = $product->image_path;
                    if ($request->hasFile('photo')) $uploaded ??= $photos->save($validated['photo']);
                    $metadata['image_path'] = $uploaded;
                }
                $productChanged = $product->fill($metadata)->isDirty();
                $product->save();
                $inventory->fill([
                    'selling_price' => $validated['selling_price'],
                    'status' => $validated['status'],
                ]);
                $inventoryChanged = $inventory->isDirty();
                $inventory->touch();
                if ($previousStatus !== $inventory->status) app(\App\Services\LowStockMonitor::class)->evaluate($inventory, $store, 'offering_status');
                if ($previousStatus !== $inventory->status) {
                    $this->recordAvailability($inventory, $request->user(), $previousStatus);
                }
                if ($productChanged || $inventoryChanged) {
                    $title = $previousStatus === $inventory->status ? 'Product updated'
                        : ($inventory->status === 'active' ? 'Product activated' : 'Product deactivated');
                    app(StaffActivity::class)->product($inventory->setRelation('product', $product), $request->user()->id, $title);
                }

                return response()->json([
                    'message' => 'Your store product has been saved.',
                    'store' => $this->storeData($store),
                    'inventory' => $this->itemData($inventory->load('product')),
                ]);
            });
        } catch (Throwable $error) {
            $photos->discard($uploaded);
            if ($error instanceof UniqueConstraintViolationException) throw ValidationException::withMessages(['sku' => 'This SKU is already used by a product in your store.']);
            throw $error;
        }
        $photos->discard($previousPhoto);
        return $response;
    }

    private function ownedInventory(Store $store): Builder
    {
        return StoreInventory::forStore($store->store_id)
            ->whereHas('product', fn ($query) => $query->forStore($store->store_id));
    }

    private function recordAvailability(StoreInventory $inventory, User $user, ?string $previousStatus): void
    {
        // The surrounding transaction also rolls back product edits if the audit cannot be saved.
        if (! Schema::hasTable('inventory_availability_logs')) {
            abort(503, 'Stock reporting is awaiting database setup. Please contact your administrator.');
        }

        InventoryAvailabilityLog::create([
            'store_id' => $inventory->store_id,
            'store_inventory_id' => $inventory->store_inventory_id,
            'changed_by_user_id' => $user->id,
            'previous_status' => $previousStatus,
            'new_status' => $inventory->status,
        ]);
    }

    private function withAssignedStore(Request $request, Closure $action, bool $allowSupervisor = false): JsonResponse
    {
        return DB::transaction(function () use ($request, $action, $allowSupervisor) {
            abort_unless(Schema::hasColumn('products', 'category_id') && Schema::hasTable('inventory_batches'), 503, 'Product receiving is awaiting database setup. Please contact your administrator.');
            $user = User::query()->with('role')->lockForUpdate()
                ->findOrFail($request->user()->id);
            $roles = $allowSupervisor ? ['inventory_worker', 'supervisor'] : ['inventory_worker'];

            abort_unless(
                in_array($user->role?->slug, $roles, true) && $user->isApprovedStaff(),
                403,
                'An Admin-approved staff account with permission for this operation is required.'
            );

            $assignment = $user->staffStoreAssignment()->lockForUpdate()->first();
            $store = $assignment
                ? Store::query()->lockForUpdate()->find($assignment->store_id)
                : null;

            abort_unless(
                $store && $store->status === Store::STATUS_ACTIVE,
                403,
                'You need an active store assignment. Contact your Admin or Supervisor.'
            );

            return $action($store);
        }, 3);
    }

    private function protectedFields(): array
    {
        return array_fill_keys([
            'store_id', 'user_id', 'role', 'role_id', 'assigned_by_user_id',
            'store_inventory_id', 'product_id', 'hard_stock_qty', 'soft_stock_qty',
            'stock_quantity', 'base_cost', 'base_price', 'stock_version', 'max_per_order', 'low_stock_threshold',
        ], ['prohibited']);
    }

    private function writeRules(): array
    {
        return array_merge($this->protectedFields(), [
            'selling_price' => ['required', 'numeric', 'decimal:0,2', 'min:0', 'max:99999999.99'],
            'status' => ['required', Rule::in([
                StoreInventory::STATUS_ACTIVE, StoreInventory::STATUS_INACTIVE,
            ])],
        ]);
    }

    private function productRules(Store $store, ?Product $product = null): array
    {
        $required = $product ? ['sometimes', 'required'] : ['required'];

        return [
            'product_name' => [...$required, 'string', 'max:255'],
            'image_path' => ['prohibited'],
            'photo' => ['sometimes', 'required', 'prohibited_if:remove_photo,1,true', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048', 'dimensions:min_width=1,min_height=1,max_width=4096,max_height=4096'],
            'remove_photo' => $product ? ['sometimes', 'boolean'] : ['prohibited'],
            'sku' => ['prohibited'],
            'barcode' => ['sometimes', 'nullable', 'string', 'max:64'],
            'size' => ['sometimes', 'nullable', 'string', 'max:100'],
            'size_amount' => ['required_with:size_unit', 'nullable', 'numeric', 'gt:0', 'max:99999999.9999', 'decimal:0,4'],
            'size_unit' => ['required_with:size_amount', 'nullable', Rule::in(['mg', 'g', 'kg', 'mL', 'L'])],
            'selling_unit' => [$product ? 'sometimes' : 'required', Rule::in(['piece', 'bottle', 'can', 'pack', 'bag'])],
            'category' => ['prohibited'],
            'category_id' => [...$required, 'integer', 'min:1', function ($attribute, $value, $fail) use ($store, $product) {
                $category = Category::where('store_id', $store->store_id)->whereKey($value)->lockForUpdate()->first();
                if (!$category || ($category->status !== 'active' && (int) $product?->category_id !== (int) $value)) $fail('Choose an active category from your store. Ask your Supervisor to add or activate a category.');
            }],
        ];
    }

    private function metadata(array $validated, ?Product $product = null): array
    {
        if (array_key_exists('size_amount', $validated) || array_key_exists('size_unit', $validated)) {
            if (!array_key_exists('size_amount', $validated) || !array_key_exists('size_unit', $validated)) {
                throw ValidationException::withMessages(['size_amount' => 'Provide both size fields, or clear both for a count-only product.']);
            }
            $display = $validated['size_amount'] === null ? null : rtrim(rtrim(number_format((float) $validated['size_amount'], 4, '.', ''), '0'), '.').' '.$validated['size_unit'];
            if (isset($validated['size']) && $validated['size'] !== $display) {
                throw ValidationException::withMessages(['size' => 'Size must agree with the amount and unit.']);
            }
            $validated['size'] = $display;
        } elseif (array_key_exists('size', $validated) && $validated['size'] !== $product?->size) {
            throw ValidationException::withMessages(['size' => 'Edit size using the amount and Unit of Measure fields.']);
        }
        return array_intersect_key($validated, array_flip([
            'product_name', 'barcode', 'size', 'category_id', 'size_amount', 'size_unit', 'selling_unit',
        ]));
    }

    private function storeData(Store $store): array
    {
        return $store->only(['store_id', 'store_name', 'logo_url', 'address', 'status']);
    }

    private function itemData(StoreInventory $item, bool $includeBatches = true): array
    {
        $eligible = $item->batches()->where('remaining_quantity', '>', 0)->where('status', 'active');
        $nearestExpiry = (clone $eligible)->where('expiry_date', '>=', now('Asia/Manila')->format('Y-m-d'))->min('expiry_date');
        $receiptDates = (clone $eligible)->where('expiry_date', $nearestExpiry)->distinct()->orderBy('received_date')
            ->pluck('received_date')->map(fn ($date) => $date?->format('Y-m-d'));
        return array_merge($item->product->only([
            'product_id', 'product_name', 'sku', 'barcode', 'size', 'category', 'category_id', 'size_amount', 'size_unit', 'selling_unit', 'image_path',
        ]), [
            'category_status' => $item->product->categoryRecord?->status,
            'store_inventory_id' => $item->store_inventory_id,
            'store_id' => $item->store_id,
            'selling_price' => $item->selling_price,
            'hard_stock_qty' => $item->hard_stock_qty,
            'soft_stock_qty' => $item->soft_stock_qty,
            'available_stock' => $item->availableStock(),
            'max_per_order' => $item->max_per_order,
            'low_stock_threshold' => $item->low_stock_threshold,
            'is_low_stock' => $item->isLowStock(),
            'stock_version' => $item->stock_version,
            'nearest_expiry' => $nearestExpiry,
            'expiry_received_dates' => $receiptDates,
            'has_unknown_expiry' => $item->batches()->where('remaining_quantity', '>', 0)->whereNull('expiry_date')->exists() || (!$item->batches_initialized && $item->hard_stock_qty > 0),
            'expired_quantity' => (int) $item->batches()->where('expiry_date', '<', now('Asia/Manila')->format('Y-m-d'))->sum('remaining_quantity'),
            ...($includeBatches ? ['batches' => $item->batches()->orderByRaw('expiry_date IS NULL')->orderBy('expiry_date')->orderBy('id')->get()->map->publicData()] : []),
            'status' => $item->status,
            'updated_at' => $item->updated_at?->toIso8601String(),
        ]);
    }
}
