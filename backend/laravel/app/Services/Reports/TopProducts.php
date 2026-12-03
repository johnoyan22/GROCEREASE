<?php

namespace App\Services\Reports;

use App\Services\StockCost;

class TopProducts
{
    /** Rank each store's recorded product variants from validated CompletedPurchases rows. */
    public function rank(array $purchases): array
    {
        $byStore = [];
        foreach ($purchases as $sale) {
            $storeId = $sale['order']->store_id;
            foreach ($sale['lines'] as $line) {
                $key = json_encode([$line->store_inventory_id, $line->sku, $line->size, $line->selling_unit], JSON_THROW_ON_ERROR);
                $variant = $byStore[$storeId][$key] ?? [
                    'store_id' => $storeId, 'inventory_id' => (int) $line->store_inventory_id,
                    'sku' => $line->sku, 'size' => $line->size, 'unit' => $line->selling_unit ?? 'Unrecorded', 'quantity' => 0,
                ];
                $variant['product'] = $line->product_name;
                $variant['quantity'] = StockCost::add($variant['quantity'], (int) $line->quantity);
                $byStore[$storeId][$key] = $variant;
            }
        }

        ksort($byStore);
        $rows = [];
        $sortKey = static fn (array $row) => [-$row['quantity'], $row['inventory_id'], $row['sku'], $row['size'], $row['unit']];
        foreach ($byStore as $variants) {
            usort($variants, static fn (array $a, array $b) => $sortKey($a) <=> $sortKey($b));
            foreach (array_slice($variants, 0, 20) as $index => $variant) {
                $rows[] = ['rank' => $index + 1] + $variant;
            }
        }

        return $rows;
    }
}
