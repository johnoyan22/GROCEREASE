<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\Store;
use App\Services\OrderData;
use App\Services\OrderShortages;
use App\Services\StoreStaffAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class OrderShortageController extends Controller
{
    public function options(Request $request, int $order, int $item, StoreStaffAccess $access, OrderShortages $shortages)
    {
        $input = $request->validate(['quantity' => 'required|integer|min:1', 'q' => 'nullable|string|max:80', 'page' => 'sometimes|integer|min:1|max:10000']);
        return DB::transaction(function () use ($request, $order, $item, $access, $shortages, $input) {
            $context = $access->resolve($request->user(), ['supervisor']);
            [$record, $line] = $this->staffLine($context['store'], $order, $item);
            abort_if($input['quantity'] > $line->quantity, 422, 'Missing quantity cannot exceed the ordered quantity.');
            return response()->json($shortages->options($record, $line, $input['quantity'], $input['q'] ?? '', $input['page'] ?? 1));
        }, 3);
    }

    public function report(Request $request, int $order, int $item, StoreStaffAccess $access, OrderShortages $shortages, OrderData $data)
    {
        $input = $request->validate([
            'quantity' => 'required|integer|min:1|max:2147483647', 'replacement_inventory_id' => 'nullable|integer|min:1',
            'batches' => 'sometimes|array|min:1|max:100',
            'batches.*' => 'required|array:batch_id,quantity',
            'batches.*.batch_id' => 'required|integer|min:1|distinct',
            'batches.*.quantity' => 'required|integer|min:1|max:2147483647',
        ]);
        return DB::transaction(function () use ($request, $order, $item, $access, $shortages, $data, $input) {
            $context = $access->resolve($request->user(), ['supervisor']);
            [$record, $line] = $this->staffLine($context['store'], $order, $item);
            $message = $shortages->report($record, $line, $input['quantity'], $input['replacement_inventory_id'] ?? null, $context['user']->id, $context['store'],
                array_column($input['batches'] ?? [], 'quantity', 'batch_id'));
            return response()->json(['message' => $message, 'order' => $data->present($record, true)]);
        }, 3);
    }

    public function decide(Request $request, int $order, int $item, OrderShortages $shortages, OrderData $data)
    {
        $input = $request->validate(['decision' => 'required|in:accepted,declined']);
        $owned = Order::where('shopper_user_id', $request->user()->id)->whereKey($order);
        $storeId = (clone $owned)->firstOrFail()->store_id;
        return DB::transaction(function () use ($owned, $storeId, $item, $shortages, $data, $input) {
            Store::whereKey($storeId)->lockForUpdate()->firstOrFail();
            $record = (clone $owned)->lockForUpdate()->firstOrFail();
            $line = $record->items()->whereKey($item)->lockForUpdate()->firstOrFail();
            $message = $shortages->decide($record, $line, $input['decision']);
            return response()->json(['message' => $message, 'order' => $data->present($record)]);
        }, 3);
    }

    private function staffLine(Store $store, int $order, int $item): array
    {
        $record = Order::where('store_id', $store->store_id)->whereKey($order)->lockForUpdate()->firstOrFail();
        abort_unless($record->status === 'preparing' && $record->reservation_status === 'active', 409, 'Only a Preparing order accepts shortage reports.');
        abort_if(DB::table('worker_role_contributions')->where(['order_id' => $order, 'role' => 'picking'])->exists(), 409, 'Verified picking requires reconciliation.');
        return [$record, $record->items()->whereKey($item)->lockForUpdate()->firstOrFail()];
    }
}
