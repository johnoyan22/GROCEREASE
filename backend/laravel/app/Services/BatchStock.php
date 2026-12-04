<?php

namespace App\Services;

use App\Models\InventoryBatch;
use App\Models\OrderItem;
use App\Models\StoreInventory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class BatchStock
{
    // All writers must hold the store and inventory locks in the surrounding transaction.
    public function initialize(StoreInventory $inventory): void
    {
        if ($inventory->batches_initialized) return;
        if ($inventory->hard_stock_qty > 0) {
            $batch = $this->create($inventory, $inventory->hard_stock_qty, [
                'source' => 'historical', 'description' => 'Historical stock; receipt and expiry dates unknown.',
            ]);
            $lines = DB::table('order_items')->join('orders', 'orders.order_id', '=', 'order_items.order_id')
                ->where('order_items.store_inventory_id', $inventory->store_inventory_id)->where('orders.reservation_status', 'active')
                ->select('order_items.*')->get();
            foreach ($lines as $line) $this->allocation($line->order_item_id, $batch->id, $line->quantity);
        }
        $inventory->batches_initialized = true;
        $inventory->save();
    }

    public function create(StoreInventory $inventory, int $quantity, array $attributes = []): InventoryBatch
    {
        return InventoryBatch::create([
            'store_inventory_id' => $inventory->store_inventory_id,
            'reference' => 'GE-B-'.Str::ulid(), 'quantity_received' => $quantity,
            'remaining_quantity' => $quantity, ...$attributes,
        ]);
    }

    public function reserve(StoreInventory $inventory, OrderItem $item, ?int $quantity = null): void
    {
        $this->initialize($inventory);
        $needed = $quantity ?? $item->quantity;
        foreach ($this->ordered($inventory)->lockForUpdate()->get() as $batch) {
            if (!$batch->eligible()) continue;
            $quantity = min($needed, $batch->remaining_quantity - $this->reserved($batch->id));
            if ($quantity <= 0) continue;
            $this->allocation($item->order_item_id, $batch->id, $quantity);
            $needed -= $quantity;
            if ($needed === 0) break;
        }
        abort_if($needed > 0, 409, 'Eligible batches changed. Refresh stock before checkout.');
    }

    public function holdShortage(StoreInventory $inventory, OrderItem $item, int $missing, int $actor, array $missingByBatch): void
    {
        $this->initialize($inventory);
        $allocations = $this->reservations($inventory, $item)->orderByDesc('inventory_batch_id')->lockForUpdate()->get();
        abort_if((int) $allocations->sum('quantity') < $missing || $inventory->soft_stock_qty < $missing, 409, 'Batch reservations require reconciliation.');
        if ($allocations->count() > 1 && $missing < $item->quantity) {
            abort_unless(array_sum($missingByBatch) === $missing, 422, 'Identify the missing quantities by allocated batch.');
        }
        if ($missingByBatch) {
            $reserved = $allocations->pluck('quantity', 'inventory_batch_id');
            abort_unless(array_sum($missingByBatch) === $missing, 422, 'Batch quantities must add up to the missing quantity.');
            foreach ($missingByBatch as $batch => $quantity) {
                abort_unless($quantity <= $reserved->get($batch, 0), 422, 'A missing batch quantity exceeds its allocation.');
            }
        }
        foreach ($allocations as $allocation) {
            $quantity = $missingByBatch ? (int) ($missingByBatch[$allocation->inventory_batch_id] ?? 0) : min($missing, $allocation->quantity);
            if ($quantity === 0) continue;
            $batch = $inventory->batches()->whereKey($allocation->inventory_batch_id)->lockForUpdate()->firstOrFail();
            abort_if($batch->remaining_quantity < $this->reserved($batch->id), 409, 'Batch quantities require reconciliation.');
            $this->create($inventory, $quantity, [
                'status' => 'on_hold', 'source' => 'order_shortage', 'received_date' => $batch->received_date,
                'expiry_date' => $batch->expiry_date, 'created_by_user_id' => $actor,
                'unit_purchase_cost_centavos' => $batch->unit_purchase_cost_centavos,
                'description' => 'Reconcile missing or damaged units for '.OrderReference::format($item->order_id).' from batch '.InventoryBatch::displayNumber($batch->id, $batch->reference).'.',
            ]);
            $batch->remaining_quantity -= $quantity;
            $batch->save();
            DB::table('order_batch_allocations')->where('id', $allocation->id)->update([
                ...($quantity === (int) $allocation->quantity ? ['status' => 'released'] : ['quantity' => $allocation->quantity - $quantity]),
                'updated_at' => now(),
            ]);
            $missing -= $quantity;
            $inventory->soft_stock_qty -= $quantity;
            if ($missing === 0) break;
        }
        $inventory->stock_version++;
        $inventory->save();
    }

    private function reservations(StoreInventory $inventory, OrderItem $item)
    {
        return DB::table('order_batch_allocations')->where('order_item_id', $item->order_item_id)->where('status', 'reserved')
            ->whereIn('inventory_batch_id', $inventory->batches()->select('id'));
    }

    public function validateItem(StoreInventory $inventory, OrderItem $item, ?int $quantity = null): void
    {
        $this->initialize($inventory);
        $allocations = $this->reservations($inventory, $item)->orderBy('inventory_batch_id')->lockForUpdate()->get();
        abort_unless((int) $allocations->sum('quantity') === ($quantity ?? $item->quantity), 409, 'Batch reservations require reconciliation.');
        foreach ($allocations as $allocation) {
            $batch = InventoryBatch::where('store_inventory_id', $inventory->store_inventory_id)->whereKey($allocation->inventory_batch_id)->lockForUpdate()->firstOrFail();
            abort_unless($inventory->status === 'active' && $batch->eligible() && $batch->remaining_quantity >= $this->reserved($batch->id),
                409, 'An allocated batch is expired, on hold, inactive, or short. Do not pick or release it; contact your Supervisor.');
        }
    }

    public function handover(StoreInventory $inventory, OrderItem $item, ?int $quantity = null): void
    {
        StockCost::requireSchema();
        $this->validateItem($inventory, $item, $quantity);
        foreach ($this->reservations($inventory, $item)->lockForUpdate()->get() as $allocation) {
            $batch = InventoryBatch::whereKey($allocation->inventory_batch_id)->lockForUpdate()->firstOrFail();
            abort_if($allocation->cost_captured_at !== null, 409, 'Allocation cost was already captured. Reconcile this handover.');
            $cost = $batch->unit_purchase_cost_centavos;
            $extended = $cost === null ? null : StockCost::multiply((int) $allocation->quantity, $cost);
            $change = DB::table('batch_cost_changes')->where(['inventory_batch_id' => $batch->id, 'version' => $batch->cost_version])->value('id');
            DB::table('order_batch_allocations')->where('id', $allocation->id)->update([
                'fulfilled_quantity' => $allocation->quantity, 'fulfilled_unit_cost_centavos' => $cost,
                'fulfilled_cost_centavos' => $extended, 'fulfilled_cost_version' => $batch->cost_version,
                'fulfilled_cost_change_id' => $change, 'cost_captured_at' => now(),
            ]);
            $batch->remaining_quantity -= $allocation->quantity;
            $batch->save();
        }
        $this->reservations($inventory, $item)->update(['status' => 'fulfilled', 'updated_at' => now()]);
    }

    public function release(StoreInventory $inventory, OrderItem $item): void
    {
        $this->initialize($inventory);
        $this->reservations($inventory, $item)->update(['status' => 'released', 'updated_at' => now()]);
    }

    public function correctBatch(StoreInventory $inventory, InventoryBatch $batch, int $actual, int $adjustmentId, \App\Models\Store $store): void
    {
        // Caller holds store -> inventory -> selected batch -> request -> allocation locks.
        abort_unless($batch->store_inventory_id === $inventory->store_inventory_id, 409, 'Batch ownership changed.');
        $allocated = DB::table('order_batch_allocations')->where('inventory_batch_id', $batch->id)
            ->where('status', 'reserved')->orderBy('id')->lockForUpdate()->get();
        $delta = $actual - $batch->remaining_quantity;
        $total = $inventory->hard_stock_qty + $delta;
        abort_if($actual < (int) $allocated->sum('quantity') || $total < $inventory->soft_stock_qty,
            409, 'Reconciliation required: the count conflicts with reserved stock. Reservations and orders were not changed.');
        abort_if($total < 0 || $total > 2147483647, 409, 'The corrected product total is outside the supported range.');
        abort_unless((int) $inventory->batches()->sum('remaining_quantity') === $inventory->hard_stock_qty,
            409, 'Reconciliation required: batch and product physical totals disagree.');
        $batch->remaining_quantity = $actual;
        $batch->save();
        $this->correctionLog($adjustmentId, $batch->id, $delta);
        $inventory->hard_stock_qty = $total;
        $inventory->stock_version++;
        $inventory->save();
        app(LowStockMonitor::class)->evaluate($inventory, $store, 'batch_correction');
    }

    public function pickingData(OrderItem $item): array
    {
        return DB::table('order_batch_allocations')->join('inventory_batches', 'inventory_batches.id', '=', 'order_batch_allocations.inventory_batch_id')
            ->where('order_item_id', $item->order_item_id)->orderByRaw('expiry_date IS NULL')->orderBy('expiry_date')->orderBy('inventory_batches.id')
            ->get(['inventory_batches.id as batch_id', 'inventory_batches.store_inventory_id', 'reference', 'quantity', 'received_date', 'expiry_date', 'inventory_batches.status', 'order_batch_allocations.status as allocation_status'])
            ->map(function ($row) {
                $row->batch_no = InventoryBatch::displayNumber((int) $row->batch_id, $row->reference);
                $row->eligible = $row->status === 'active' && (!$row->expiry_date || $row->expiry_date >= now('Asia/Manila')->format('Y-m-d'));
                return (array) $row;
            })->all();
    }

    private function ordered(StoreInventory $inventory)
    {
        // Known earliest expiry first; explicitly unknown dates follow known dates.
        return InventoryBatch::where('store_inventory_id', $inventory->store_inventory_id)->where('remaining_quantity', '>', 0)
            ->orderByRaw('expiry_date IS NULL')->orderBy('expiry_date')->orderBy('id');
    }

    private function reserved(int $batchId): int
    {
        return (int) DB::table('order_batch_allocations')->where('inventory_batch_id', $batchId)->where('status', 'reserved')->lockForUpdate()->get(['quantity'])->sum('quantity');
    }

    public function canReserve(StoreInventory $inventory, int $quantity): bool
    {
        $this->initialize($inventory);
        if ($inventory->hard_stock_qty - $inventory->soft_stock_qty < $quantity) return false;
        foreach ($this->ordered($inventory)->lockForUpdate()->get() as $batch) {
            if ($batch->eligible()) $quantity -= max(0, $batch->remaining_quantity - $this->reserved($batch->id));
            if ($quantity <= 0) return true;
        }
        return false;
    }

    private function allocation(int $itemId, int $batchId, int $quantity): void
    {
        DB::table('order_batch_allocations')->insert(['order_item_id' => $itemId, 'inventory_batch_id' => $batchId,
            'quantity' => $quantity, 'status' => 'reserved', 'created_at' => now(), 'updated_at' => now()]);
    }

    private function correctionLog(int $adjustmentId, int $batchId, int $delta): void
    {
        DB::table('batch_correction_logs')->insert(['stock_adjustment_id' => $adjustmentId, 'inventory_batch_id' => $batchId,
            'quantity_change' => $delta, 'created_at' => now(), 'updated_at' => now()]);
    }
}
