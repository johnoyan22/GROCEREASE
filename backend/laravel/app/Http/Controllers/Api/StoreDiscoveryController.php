<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Store;
use App\Services\NearbyStores;
use App\Services\StoreCoordinates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class StoreDiscoveryController extends Controller
{
    public function logo(int $store)
    {
        $record = Store::findOrFail($store);
        abort_unless($record->logo_url && \Illuminate\Support\Facades\Storage::disk('public')->exists($record->logo_path), 404);
        return \Illuminate\Support\Facades\Storage::disk('public')->response($record->logo_path, null,
            ['Cache-Control' => 'public, max-age=300', 'X-Content-Type-Options' => 'nosniff'], 'inline');
    }
    public function __construct(private readonly NearbyStores $nearby) {}

    public function index(Request $request): JsonResponse
    {
        $this->nearby->requireSchema();
        $input = $request->validate(['q' => ['nullable', 'string', 'max:100'], 'page' => ['sometimes', 'integer', 'min:1', 'max:10000']]);
        $query = Store::active()->orderBy('store_name')->orderBy('store_id');
        if ($q = trim($input['q'] ?? '')) {
            $query->where(fn ($b) => $b->where('store_name', 'like', '%'.addcslashes($q, '%_\\').'%')->orWhere('address', 'like', '%'.addcslashes($q, '%_\\').'%'));
        }
        $page = $query->simplePaginate(20);

        return $this->respond(['stores' => collect($page->items())->map(fn ($s) => $this->nearby->publicData($s)),
            'page' => $page->currentPage(), 'has_more' => $page->hasMorePages()]);
    }

    public function show(int $store): JsonResponse
    {
        $this->nearby->requireSchema();

        return $this->respond(['store' => $this->nearby->publicData(Store::active()->findOrFail($store))]);
    }

    public function nearby(Request $request): JsonResponse
    {
        $input = $request->validate(StoreCoordinates::rules(true) + ['radius' => ['prohibited'], 'radius_m' => ['prohibited']]);

        return $this->respond($this->nearby->find((float) $input['latitude'], (float) $input['longitude']));
    }

    private function respond(array $data): JsonResponse
    {
        return response()->json($data)->header('Cache-Control', 'no-store, private');
    }
}
