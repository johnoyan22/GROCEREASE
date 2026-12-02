<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Store;
use App\Services\LowStockMonitor;
use App\Services\StoreCoordinates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminStoreController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['q', 'status', 'page']), 422, 'Unexpected store filters.');
        $input = $request->validate([
            'q' => ['sometimes', 'nullable', 'string', 'max:80'],
            'status' => ['sometimes', Rule::in(['all', Store::STATUS_ACTIVE, Store::STATUS_INACTIVE])],
            'page' => ['sometimes', 'integer', 'min:1', 'max:100000'],
        ]);
        $query = Store::query();
        if (($input['status'] ?? 'all') !== 'all') $query->where('status', $input['status']);
        $search = trim($input['q'] ?? '');
        if ($search !== '') {
            $needle = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $search).'%';
            $query->where(function ($q) use ($needle, $search) {
                $q->whereRaw("store_name LIKE ? ESCAPE '!'", [$needle])
                    ->orWhereRaw("address LIKE ? ESCAPE '!'", [$needle]);
                if (ctype_digit($search)) $q->orWhere('store_id', (int) $search);
            });
        }
        $records = $query
            ->withCount(['staffStoreAssignments as assigned_staff_count'])
            ->orderBy('store_name')->orderBy('store_id')
            ->paginate(10, ['*'], 'page', (int) ($input['page'] ?? 1));
        $stores = $records->getCollection();
        $storeIds = $stores->pluck('store_id');
        abort_unless(Schema::hasTable('subscription_bills') && Schema::hasTable('subscription_payments')
            && Schema::hasTable('subscription_payment_verifications') && Schema::hasTable('subscription_payment_reversals'),
            503, 'Subscription status data is unavailable until financial migrations are complete.');
        $mode = app(\App\Services\AccountingContext::class)->mode();
        $bills = DB::table('subscription_bills')->whereIn('store_id', $storeIds)->where('mode', $mode)
            ->whereNotNull('active_period_key')->orderBy('id')->get();
        $latestBills = $bills->groupBy('store_id')->map(fn ($items) => $items->last());
        $paidBillIds = DB::table('subscription_payments as p')
            ->join('subscription_payment_verifications as v', 'v.payment_id', '=', 'p.id')
            ->leftJoin('subscription_payment_reversals as r', 'r.payment_id', '=', 'p.id')
            ->whereIn('p.bill_id', $bills->pluck('id'))->where('p.mode', $mode)->whereNull('r.id')
            ->distinct()->pluck('p.bill_id')->flip();
        $today = now('Asia/Manila')->format('Y-m-d');
        $data = $stores->map(function (Store $store) use ($latestBills, $paidBillIds, $today, $mode): array {
            $bill = $latestBills->get($store->store_id);
            $status = !$bill ? 'not configured' : ($paidBillIds->has($bill->id) ? 'paid' : ($bill->due_on < $today ? 'overdue' : 'pending'));
            return $this->storeData($store) + ['subscription_status' => $status, 'subscription_mode' => $mode];
        });

        return response()->json(['stores' => $data, 'accounting_mode' => $mode,
            'summary' => ['registered' => Store::count(), 'active' => Store::where('status', Store::STATUS_ACTIVE)->count(),
                'inactive' => Store::where('status', Store::STATUS_INACTIVE)->count()],
            'pagination' => ['current_page' => $records->currentPage(), 'last_page' => $records->lastPage(),
                'per_page' => $records->perPage(), 'total' => $records->total()]]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate($this->detailRules($request));
        $store = new Store([
            'store_name' => $validated['store_name'],
            'address' => $validated['address'],
            'status' => Store::STATUS_ACTIVE,
        ]);
        $this->saveLogo($request, null, function ($logo) use ($store, $validated) {
            $store->forceFill($this->locationChanges($validated) + $logo)->save();
            return $store;
        });

        return response()->json([
            'message' => 'Store created. It is available for staff assignment.',
            'store' => $this->storeData($store->loadCount([
                'staffStoreAssignments as assigned_staff_count',
            ])),
        ], 201);
    }

    public function update(Request $request, Store $store): JsonResponse
    {
        $validated = $request->validate($this->detailRules($request));
        $store = $this->saveLogo($request, $store, fn ($logo) => $this->saveChanges($store, [
            'store_name' => $validated['store_name'],
            'address' => $validated['address'],
            ...$this->locationChanges($validated),
            ...$logo,
        ]));

        return response()->json([
            'message' => 'Store details saved.',
            'store' => $this->storeData($store),
        ]);
    }

    public function updateStatus(Request $request, Store $store): JsonResponse
    {
        $validated = $request->validate([
            ...$this->protectedFields(),
            'status' => ['required', 'string', Rule::in([
                Store::STATUS_ACTIVE, Store::STATUS_INACTIVE,
            ])],
            'store_name' => ['prohibited'],
            'address' => ['prohibited'],
            'latitude' => ['prohibited'], 'longitude' => ['prohibited'], 'location_confirmed' => ['prohibited'], 'is_demo' => ['prohibited'],
            'logo' => ['prohibited'], 'remove_logo' => ['prohibited'],
        ]);
        $store = $this->saveChanges($store, ['status' => $validated['status']]);

        return response()->json([
            'message' => $store->status === Store::STATUS_ACTIVE
                ? 'Store activated. Approved staff can access their assigned store again.'
                : 'Store deactivated. Its records and staff assignments are preserved.',
            'store' => $this->storeData($store),
        ]);
    }

    private function detailRules(Request $request): array
    {
        return [
            ...$this->protectedFields(),
            'store_name' => ['required', 'string', 'max:100'],
            'address' => ['required', 'string', 'max:255'],
            'status' => ['prohibited'],
            ...StoreCoordinates::rules(),
            'location_confirmed' => ['required_with:latitude,longitude', 'boolean'],
            'is_demo' => ['sometimes', 'boolean'],
            'logo' => ['nullable', Rule::prohibitedIf($request->boolean('remove_logo')), 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:2048', 'dimensions:max_width=3000,max_height=3000'],
            'remove_logo' => ['sometimes', 'boolean'],
        ];
    }

    private function protectedFields(): array
    {
        return array_fill_keys([
            'id', 'store_id', 'owner_id', 'user_id', 'role', 'role_id',
            'assigned_by_user_id', 'assigned_staff_count', 'staff_ids',
            'created_at', 'updated_at',
            'location_confirmed_at',
            'logo_path', 'logo_url',
        ], ['prohibited']);
    }

    private function saveChanges(Store $store, array $changes): Store
    {
        return DB::transaction(function () use ($store, $changes) {
            // Inventory writes and staff placements lock this same store row.
            $current = Store::query()->lockForUpdate()->findOrFail($store->store_id);
            $current->forceFill($changes);

            if ($current->isDirty()) {
                $current->save();
                if (array_key_exists('status', $changes)) {
                    app(LowStockMonitor::class)->evaluateStore($current, 'store_status');
                }
            }

            return $current->loadCount(['staffStoreAssignments as assigned_staff_count']);
        }, 3);
    }

    private function storeData(Store $store): array
    {
        return [
            'store_id' => $store->store_id,
            'store_name' => $store->store_name,
            'logo_url' => $store->logo_url,
            'address' => $store->address,
            'status' => $store->status,
            'latitude' => $store->latitude, 'longitude' => $store->longitude, 'is_demo' => $store->is_demo ?? true,
            'location_ready' => $store->location_confirmed_at !== null && StoreCoordinates::valid($store->latitude, $store->longitude),
            'assigned_staff_count' => (int) $store->assigned_staff_count,
            'created_at' => $store->created_at?->toIso8601String(),
            'updated_at' => $store->updated_at?->toIso8601String(),
        ];
    }

    private function locationChanges(array $input): array
    {
        $changes = [];
        if (array_key_exists('latitude', $input) || array_key_exists('longitude', $input)) {
            if (! array_key_exists('latitude', $input) || ! array_key_exists('longitude', $input)) {
                throw ValidationException::withMessages(['latitude' => 'Supply both latitude and longitude, or clear both.', 'longitude' => 'Supply both latitude and longitude, or clear both.']);
            }
            $lat = $input['latitude'] ?? null;
            $lng = $input['longitude'] ?? null;
            if ($lat !== null && $lng !== null && ! ($input['location_confirmed'] ?? false)) {
                throw ValidationException::withMessages(['location_confirmed' => 'Confirm the store location before saving coordinates.']);
            }
            $changes = ['latitude' => $lat, 'longitude' => $lng, 'location_confirmed_at' => $lat !== null && $lng !== null ? now() : null];
        }
        if (array_key_exists('is_demo', $input)) {
            $changes['is_demo'] = $input['is_demo'];
        }

        return $changes;
    }

    private function saveLogo(Request $request, ?Store $store, \Closure $save): Store
    {
        $new = null; $old = null;
        try {
            $result = DB::transaction(function () use ($request, $store, $save, &$new, &$old) {
                $current = $store ? Store::whereKey($store->store_id)->lockForUpdate()->firstOrFail() : null;
                $old = $current?->logo_path; $changes = [];
                if ($request->hasFile('logo')) {
                    $new = $request->file('logo')->store('stores/logos', 'public');
                    abort_unless($new, 503, 'The logo could not be saved. Try again.');
                    $changes['logo_path'] = $new;
                } elseif ($request->boolean('remove_logo')) $changes['logo_path'] = null;
                return $save($changes);
            });
        } catch (\Throwable $e) { if ($new) Storage::disk('public')->delete($new); throw $e; }
        if ($old && $old !== $result->logo_path) {
            try { Storage::disk('public')->delete($old); } catch (\Throwable $e) { report($e); }
        }
        return $result;
    }
}
