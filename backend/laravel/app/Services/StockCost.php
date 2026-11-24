<?php

namespace App\Services;

use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

final class StockCost
{
    // Below both PHP integer and JavaScript exact-integer limits, including aggregate output.
    public const MAX_TOTAL = FinancialMoney::MAX_BUDGET;

    public static function requireSchema(): void
    {
        abort_unless(Schema::hasColumn('order_batch_allocations', 'cost_captured_at'), 503,
            'Recorded costs are awaiting database setup. Apply the recorded batch cost migration.');
    }

    public static function parse(mixed $value): ?int
    {
        return $value === null || $value === '' ? null : FinancialMoney::parse($value, 'unit_purchase_cost', true);
    }

    public static function multiply(int $quantity, int $cost): int
    {
        if ($quantity < 0 || $cost < 0 || ($cost > 0 && $quantity > intdiv(self::MAX_TOTAL, $cost))) {
            throw ValidationException::withMessages(['unit_purchase_cost' => 'The extended recorded cost exceeds the supported exact range.']);
        }
        return $quantity * $cost;
    }

    public static function add(int $a, int $b): int
    {
        abort_if($a < 0 || $b < 0 || $a > self::MAX_TOTAL - $b, 422, 'Sales/cost total exceeds the supported exact range. Narrow the report.');
        return $a + $b;
    }
}
