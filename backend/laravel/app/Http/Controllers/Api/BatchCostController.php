<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InventoryBatch;
use App\Services\StockCost;
use App\Services\StoreStaffAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class BatchCostController extends Controller
{
    public function show(Request $request, int $batch, StoreStaffAccess $access)
    {
        return DB::transaction(function () use ($request, $batch, $access) {
            $context = $access->resolve($request->user(), ['supervisor']); StockCost::requireSchema();
            abort_if(array_diff(array_keys($request->all()), ['page']), 422, 'Unexpected cost history filter.');
            $request->validate(['page' => ['sometimes', 'integer', 'between:1,100000']]);
            $record = InventoryBatch::whereHas('inventory', fn ($q) => $q->where('store_id', $context['store']->store_id))->whereKey($batch)->firstOrFail();
            return response()->json(['batch' => $record->receivingData(), 'history' => DB::table('batch_cost_changes')->where('inventory_batch_id', $batch)
                ->orderByDesc('version')->paginate(10, ['version', 'previous_cost_centavos', 'unit_purchase_cost_centavos', 'actor_id', 'reason', 'created_at'])])->header('Cache-Control', 'no-store, private');
        });
    }

    public function update(Request $request, int $batch, StoreStaffAccess $access)
    {
        abort_if(array_diff(array_keys($request->all()), ['unit_purchase_cost', 'expected_cost_version', 'reason', 'operation_id']), 422, 'Unexpected batch cost field.');
        $input = $request->validate(['unit_purchase_cost' => ['present', 'nullable', 'string'], 'expected_cost_version' => ['required', 'integer', 'between:0,4294967294'],
            'reason' => ['required', 'string', 'min:3', 'max:500', 'regex:/\S/u'], 'operation_id' => ['required', 'uuid']]);
        $raw = json_decode($request->getContent(), true);
        if (is_string($raw['unit_purchase_cost'] ?? null)) abort_unless(trim($raw['unit_purchase_cost']) === $raw['unit_purchase_cost'], 422, 'Use a decimal string without surrounding spaces.');
        $cost = StockCost::parse($input['unit_purchase_cost']);
        return DB::transaction(function () use ($request, $batch, $access, $input, $cost) {
            $context = $access->resolve($request->user(), ['supervisor']); StockCost::requireSchema();
            $record = InventoryBatch::whereHas('inventory', fn ($q) => $q->where('store_id', $context['store']->store_id))->whereKey($batch)->firstOrFail();
            $access->inventory($context['store'], $record->store_inventory_id);
            $record = InventoryBatch::whereKey($batch)->lockForUpdate()->firstOrFail();
            $hash = hash('sha256', json_encode([$batch, (int) $input['expected_cost_version'], $cost, trim($input['reason'])]));
            $key = strtolower($input['operation_id']);
            $existing = DB::table('batch_cost_changes')->where('operation_id', $key)->lockForUpdate()->first();
            if ($existing) {
                abort_unless((int) $existing->inventory_batch_id === $batch && (int) $existing->actor_id === $context['user']->id && hash_equals($existing->request_hash, $hash), 409, 'This cost submission identity was used for another change.');
                return response()->json(['message' => 'This cost change was already recorded.', 'batch' => $record->receivingData()])->header('Cache-Control', 'no-store, private');
            }
            abort_unless($record->cost_version === (int) $input['expected_cost_version'], 409, 'Batch cost changed. Reload the latest cost before correcting it.');
            abort_if($record->unit_purchase_cost_centavos === $cost, 422, 'Enter a changed cost or clear it to explicitly mark it unknown.');
            if ($cost !== null) StockCost::multiply($record->quantity_received, $cost);
            DB::table('batch_cost_changes')->insert(['inventory_batch_id' => $batch, 'version' => $record->cost_version + 1,
                'previous_cost_centavos' => $record->unit_purchase_cost_centavos, 'unit_purchase_cost_centavos' => $cost,
                'actor_id' => $context['user']->id, 'reason' => trim($input['reason']), 'operation_id' => $key, 'request_hash' => $hash, 'created_at' => now()]);
            $record->unit_purchase_cost_centavos = $cost; $record->cost_version++; $record->save();
            return response()->json(['message' => 'Batch cost recorded for future handovers. Completed sales are unchanged.', 'batch' => $record->receivingData()])->header('Cache-Control', 'no-store, private');
        }, 3);
    }
}
