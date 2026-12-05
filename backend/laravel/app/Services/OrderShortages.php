<?php

namespace App\Services;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Store;
use App\Models\StoreInventory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class OrderShortages
{
    public function lines(Order $order): Collection
    {
        return Schema::hasTable('order_item_shortages')
            ? DB::table('order_item_shortages')->where('order_id', $order->order_id)->get()->keyBy('order_item_id')
            : collect();
    }

    public function unresolved(Order $order): bool
    {
        return $this->lines($order)->contains(fn ($line) => $line->status !== 'accepted');
    }

    public function requireResolved(Order $order): void
    {
        abort_if($this->unresolved($order), 409, 'An unavailable item needs resolution before pickup.');
    }

    public function present(?object $line): ?array
    {
        if (!$line) return null;
        return [
            'quantity' => (int) $line->quantity, 'status' => $line->status,
            'replacement_name' => $line->replacement_name, 'replacement_size' => $line->replacement_size,
            'replacement_unit' => $line->replacement_unit,
        ];
    }

    public function options(Order $order, OrderItem $item, int $quantity, string $search, int $page): array
    {
        $this->requireSchema();
        // There is no discount or tax repricing in the current checkout. Historical priced snapshots
        // with tax or adjusted line amounts must go through review until their treatment can be verified.
        if (!$this->hasComparablePrice($order, $item)) {
            return ['data' => [], 'current_page' => $page, 'last_page' => 1];
        }
        $rows = $this->eligible($order, $item, $quantity)
            ->whereHas('product', fn ($query) => $query->where('product_name', 'like', '%'.$search.'%'))
            ->with('product')->orderBy('store_inventory_id')->get()
            ->filter(fn (StoreInventory $row) => $row->availableStock() >= $quantity && $this->withinOrderLimit($row, $order, $quantity))->values();
        return [
            'data' => $rows->forPage($page, 5)->map(fn ($row) => [
                'id' => $row->store_inventory_id, 'name' => $row->product->product_name, 'size' => $row->product->size,
                'unit_price_centavos' => $item->unit_price_centavos,
            ])->values(),
            'current_page' => $page, 'last_page' => max(1, (int) ceil($rows->count() / 5)),
        ];
    }

    public function report(Order $order, OrderItem $item, int $quantity, ?int $replacementId, int $actor, Store $store, array $batches): string
    {
        $this->requireSchema();
        $existing = $this->lines($order)->get($item->order_item_id);
        if ($existing && (int) $existing->quantity === $quantity && ($existing->replacement_inventory_id === null ? null : (int) $existing->replacement_inventory_id) === $replacementId) {
            return 'Item shortage already recorded.';
        }
        abort_if($existing, 409, 'This line already has a recorded shortage. Review its current decision.');
        abort_if($quantity > $item->quantity, 422, 'Missing quantity cannot exceed the ordered quantity.');

        $candidate = null;
        if ($replacementId !== null) {
            abort_unless($this->hasComparablePrice($order, $item), 422, 'Purchase-time pricing requires resolution review.');
            $candidate = $this->eligible($order, $item, $quantity)->with('product')->whereKey($replacementId)->lockForUpdate()->first();
            abort_unless($candidate && $this->withinOrderLimit($candidate, $order, $quantity)
                && app(BatchStock::class)->canReserve($candidate, $quantity), 422, 'This product cannot replace the missing units at the purchase-time total.');
        }
        $original = app(StoreStaffAccess::class)->inventory($store, $item->store_inventory_id);
        app(BatchStock::class)->holdShortage($original, $item, $quantity, $actor, $batches);
        $item->prepared_qty = min($item->prepared_qty, $item->quantity - $quantity);
        $item->save();
        $id = DB::table('order_item_shortages')->insertGetId([
            'order_id' => $order->order_id, 'order_item_id' => $item->order_item_id, 'reported_by' => $actor,
            'quantity' => $quantity, 'replacement_inventory_id' => $replacementId,
            'replacement_name' => $candidate?->product->product_name, 'replacement_size' => $candidate?->product->size,
            'replacement_unit' => $candidate?->product->selling_unit, 'status' => $candidate ? 'proposed' : 'needs_resolution',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        if ($candidate) {
            app(OrderNotifications::class)->notify($order, 'substitution_'.$id, 'A product is unavailable. Open your order to accept or decline a same-price substitute.');
        } else {
            app(OrderNotifications::class)->notify($order, 'shortage_'.$id, 'A product is unavailable and the store is reviewing your order.');
        }
        return $candidate ? 'Substitute offered to the shopper.' : 'Item flagged for resolution.';
    }

    public function decide(Order $order, OrderItem $item, string $decision): string
    {
        $this->requireSchema();
        $offer = $this->lines($order)->get($item->order_item_id);
        abort_unless($offer, 404);
        if ($offer->status === 'unavailable' && $decision === 'accepted') return 'The substitute is no longer available. The store needs to resolve this item.';
        if ($offer->status === $decision) return 'Your decision is already recorded.';
        abort_unless($offer->status === 'proposed' && $order->status === 'preparing' && $order->reservation_status === 'active' && $order->refund_status !== 'pending',
            409, 'This substitution no longer accepts a decision.');
        if ($decision === 'accepted') {
            $quantity = (int) $offer->quantity;
            $replacement = StoreInventory::forStore($order->store_id)->whereKey($offer->replacement_inventory_id)->lockForUpdate()->firstOrFail();
            $replacement->load('product');
            if ($replacement->status !== 'active' || $replacement->product->store_id !== $order->store_id
                || !app(BatchStock::class)->canReserve($replacement, $quantity)
                || !$this->withinOrderLimit($replacement, $order, $quantity)) {
                $decision = 'unavailable';
            } else {
                app(BatchStock::class)->reserve($replacement, $item, $quantity);
                $replacement->soft_stock_qty += $quantity;
                $replacement->stock_version++;
                $replacement->save();
            }
        }
        DB::table('order_item_shortages')->where('id', $offer->id)->update(['status' => $decision, 'decided_at' => now(), 'updated_at' => now()]);
        if ($decision === 'unavailable') {
            app(OrderNotifications::class)->notify($order, 'substitute_unavailable_'.$offer->id, 'The substitute is no longer available. The store will review your order.');
            return 'The substitute is no longer available. The store needs to resolve this item.';
        }
        return $decision === 'accepted' ? 'Substitute accepted.' : 'Substitute declined. The store needs to resolve this item.';
    }

    public function fulfillment(OrderItem $item, ?object $shortage): array
    {
        $quantities = [$item->store_inventory_id => $item->quantity - ($shortage->quantity ?? 0)];
        if ($shortage?->status === 'accepted') $quantities[$shortage->replacement_inventory_id] = (int) $shortage->quantity;
        return array_filter($quantities);
    }

    private function requireSchema(): void
    {
        abort_unless(Schema::hasTable('order_item_shortages'), 503, 'Item shortage reporting is awaiting database setup.');
    }

    private function eligible(Order $order, OrderItem $item, int $quantity): Builder
    {
        $categoryId = StoreInventory::forStore($order->store_id)
            ->with(['product' => fn ($query) => $query->forStore($order->store_id)])
            ->find($item->store_inventory_id)?->product?->category_id;

        return StoreInventory::forStore($order->store_id)->where('status', 'active')
            ->where('store_inventory_id', '<>', $item->store_inventory_id)->where('selling_price', number_format($item->unit_price_centavos / 100, 2, '.', ''))
            ->where(fn ($query) => $query->whereNull('max_per_order')->orWhere('max_per_order', '>=', $quantity))
            ->whereHas('product', fn ($query) => $query->forStore($order->store_id)
                ->whereNotNull('category_id')->where('category_id', $categoryId));
    }

    private function withinOrderLimit(StoreInventory $inventory, Order $order, int $quantity): bool
    {
        if ($inventory->max_per_order === null) return true;
        $reserved = DB::table('order_batch_allocations as a')->join('inventory_batches as b', 'b.id', '=', 'a.inventory_batch_id')
            ->join('order_items as i', 'i.order_item_id', '=', 'a.order_item_id')->where('i.order_id', $order->order_id)
            ->where('a.status', 'reserved')->where('b.store_inventory_id', $inventory->store_inventory_id)->lockForUpdate()->get(['a.quantity'])->sum('quantity');
        return $reserved + $quantity <= $inventory->max_per_order;
    }

    private function hasComparablePrice(Order $order, OrderItem $item): bool
    {
        return !$order->tax_snapshot && !$item->tax_snapshot && $item->line_total_centavos === $item->unit_price_centavos * $item->quantity
            && $order->total_centavos === $order->subtotal_centavos + $order->service_fee_centavos;
    }
}
