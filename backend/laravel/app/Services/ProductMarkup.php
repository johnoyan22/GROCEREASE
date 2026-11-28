<?php

namespace App\Services;

use App\Models\StoreInventory;
use Illuminate\Support\Facades\{DB, Schema};

class ProductMarkup
{
    public function current(int $store): array
    {
        $row = Schema::hasTable('store_markup_versions') ? DB::table('store_markup_versions')->where('store_id', $store)->orderByDesc('id')->first() : null;
        return ['version' => (int)($row?->id ?? 0), 'rate_bps' => isset($row->rate_bps) ? (int)$row->rate_bps : null, 'approval_note' => $row?->approval_note];
    }

    public function save(int $actor, int $store, array $in): array
    {
        abort_unless(Schema::hasTable('store_markup_versions'), 503, 'Apply the product markup migration first.');
        abort_unless((int)$in['expected_version'] === $this->current($store)['version'], 409, 'The markup setting changed. Refresh before saving.');
        $rate = $in['rate_bps'] ?? null;
        abort_if($rate !== null && empty(trim($in['approval_note'] ?? '')), 422, 'Record the supermarket approval for this markup.');
        $id = DB::table('store_markup_versions')->insertGetId(['store_id' => $store, 'rate_bps' => $rate,
            'approval_note' => $in['approval_note'] ?? null, 'actor_id' => $actor, 'created_at' => now()]);
        return ['id' => $id, 'version' => $id];
    }

    public function suggestion(StoreInventory $item): array
    {
        $markup = $this->current($item->store_id);
        $batch = DB::table('inventory_batches as b')->join('stock_receipts as r', 'r.id', '=', 'b.stock_receipt_id')
            ->where(['b.store_inventory_id' => $item->store_inventory_id, 'r.store_id' => $item->store_id, 'r.status' => 'approved'])
            ->whereNotNull('b.unit_purchase_cost_centavos')->whereNotNull('b.received_date')
            ->orderByDesc('b.received_date')->orderByDesc('r.decided_at')->orderByDesc('b.id')->select('b.unit_purchase_cost_centavos', 'b.received_date')->first();
        $cost = $batch ? (int)$batch->unit_purchase_cost_centavos : null;
        $suggested = $cost !== null && $markup['rate_bps'] !== null ? intdiv($cost * (10000 + $markup['rate_bps']) + 5000, 10000) : null;
        // The price editor and checkout share the existing price range.
        if ($suggested !== null && $suggested > 9999999999) $suggested = null;
        return $markup + ['unit_cost_centavos' => $cost, 'received_date' => $batch?->received_date, 'suggested_centavos' => $suggested];
    }
}
