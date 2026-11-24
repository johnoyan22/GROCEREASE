<?php

namespace App\Services\Reports;

use App\Models\Order;
use App\Services\PaymentEvidence;
use App\Services\StockCost;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class DailySales
{
    private int $sourceRows = 0;

    private function rows($query)
    {
        $rows = $query->limit(config('reports.max_source_rows') + 1)->get();
        $this->sourceRows += $rows->count();
        abort_if($this->sourceRows > config('reports.max_source_rows'), 422, 'Too many sales source records. Narrow the period/store; no rows were truncated.');
        return $rows;
    }

    public function build(array $filters): array
    {
        $withProfit = $filters['include_profit'] ?? false;
        if ($withProfit) StockCost::requireSchema();
        $this->sourceRows = 0;
        foreach (['order_handovers', 'order_payments', 'orders', 'order_items', ...($withProfit ? ['order_batch_allocations'] : [])] as $table) {
            abort_unless(Schema::hasTable($table), 503, 'Daily sales source unavailable: '.$table);
        }
        $start = CarbonImmutable::parse($filters['from'], 'Asia/Manila')->startOfDay()->utc();
        $end = CarbonImmutable::parse($filters['until'], 'Asia/Manila')->addDay()->startOfDay()->utc();
        $handovers = $this->rows(DB::table('order_handovers as h')->join('orders as o', 'o.order_id', '=', 'h.order_id')
            ->when($filters['store_id'] !== null, fn ($q) => $q->where('o.store_id', $filters['store_id']))
            ->where('h.handed_over_at', '>=', $start)->where('h.handed_over_at', '<', $end)
            ->orderBy('h.handed_over_at')->orderBy('h.id')->select('h.*'));
        // Read independent sources before aggregation: item and allocation counts cannot multiply sales.
        $orders = $this->rows(Order::whereIn('order_id', $handovers->pluck('order_id')))->keyBy('order_id');
        $payments = $this->rows(DB::table('order_payments')->whereIn('id', $handovers->pluck('order_payment_id')))->keyBy('id');
        $items = $this->rows(DB::table('order_items')->whereIn('order_id', $orders->keys())->orderBy('order_item_id'));
        $allocations = $withProfit ? $this->rows(DB::table('order_batch_allocations')->whereIn('order_item_id', $items->pluck('order_item_id'))->orderBy('id'))->groupBy('order_item_id') : collect();
        $items = $items->groupBy('order_id');
        $days = []; $seen = []; $excluded = 0; $otherModes = 0; $refundReviews = 0;
        $total = ['orders' => 0, 'merchandise' => 0, 'fees' => 0, 'cost' => 0, 'lines' => 0, 'known_lines' => 0];
        foreach ($handovers as $handover) {
            abort_if(isset($seen[$handover->order_id]), 422, 'Duplicate physical handover source. Reconcile it before reporting sales.');
            $seen[$handover->order_id] = true;
            $order = $orders->get($handover->order_id); $payment = $payments->get($handover->order_payment_id);
            if (!$order || $order->status !== 'completed' || $order->claim_status !== 'completed' || $order->reservation_status !== 'fulfilled'
                || !$payment || (int) $payment->order_id !== $order->order_id || !app(PaymentEvidence::class)->valid($order, $payment)) { $excluded++; continue; }
            if (($filters['mode'] ?? 'all') !== 'all' && app(PaymentEvidence::class)->mode($payment) !== $filters['mode']) { $otherModes++; continue; }
            abort_unless($order->currency === 'PHP' && $order->subtotal_centavos >= 0 && $order->service_fee_centavos >= 0
                && StockCost::add($order->subtotal_centavos, $order->service_fee_centavos) === $order->total_centavos,
                422, 'A completed order has inconsistent merchandise/service-charge totals. Reconcile its source before reporting.');
            $lines = $items->get($order->order_id, collect());
            abort_if($lines->isEmpty(), 422, 'A completed sale has no item source; its sales are unavailable.');
            $amount = 0; $cost = 0; $known = 0;
            foreach ($lines as $line) {
                abort_unless((int) $line->store_id === $order->store_id && $line->quantity > 0 && $line->unit_price_centavos >= 0
                    && StockCost::multiply((int) $line->quantity, (int) $line->unit_price_centavos) === (int) $line->line_total_centavos,
                    422, 'Completed item quantities/prices do not reconcile. Sales are unavailable until the source is reviewed.');
                $amount = StockCost::add($amount, (int) $line->line_total_centavos);
                if (!$withProfit) continue;
                $allocated = $allocations->get($line->order_item_id, collect())->where('status', 'fulfilled');
                $complete = $allocated->isNotEmpty(); $quantity = 0;
                foreach ($allocated as $a) {
                    $quantity += (int) ($a->fulfilled_quantity ?? $a->quantity);
                    if (!$a->cost_captured_at || $a->fulfilled_quantity === null || $a->fulfilled_unit_cost_centavos === null
                        || $a->fulfilled_cost_centavos === null || $a->fulfilled_cost_version === null) { $complete = false; continue; }
                    abort_unless((int) $a->fulfilled_quantity === (int) $a->quantity && $a->fulfilled_quantity > 0
                        && StockCost::multiply((int) $a->fulfilled_quantity, (int) $a->fulfilled_unit_cost_centavos) === (int) $a->fulfilled_cost_centavos
                        && CarbonImmutable::parse($a->cost_captured_at, 'UTC') <= CarbonImmutable::parse($handover->handed_over_at, 'UTC'),
                        422, 'A fulfilled cost snapshot is inconsistent. Reconcile it before reporting.');
                    $cost = StockCost::add($cost, (int) $a->fulfilled_cost_centavos);
                }
                if ($quantity !== (int) $line->quantity) $complete = false;
                $known += (int) $complete;
            }
            abort_unless($amount === $order->subtotal_centavos, 422, 'Completed merchandise lines do not match the accepted subtotal.');
            $date = CarbonImmutable::parse($handover->handed_over_at, 'UTC')->setTimezone('Asia/Manila')->format('Y-m-d');
            $key = $date.':'.$order->store_id;
            $days[$key] ??= ['date' => $date, 'store' => $order->store_name.' (#'.$order->store_id.')', 'store_id' => $order->store_id,
                'orders' => 0, 'merchandise' => 0, 'fees' => 0, 'cost' => 0, 'lines' => 0, 'known_lines' => 0];
            foreach (['orders' => 1, 'merchandise' => $amount, 'fees' => $order->service_fee_centavos, 'cost' => $cost, 'lines' => $lines->count(), 'known_lines' => $known] as $field => $value) {
                $days[$key][$field] = StockCost::add($days[$key][$field], $value);
                $total[$field] = StockCost::add($total[$field], $value);
            }
            if (!in_array($order->refund_status, ['none', 'not_required'], true)) $refundReviews++;
        }
        $profit = fn ($row) => $row['known_lines'] === $row['lines'] ? $row['merchandise'] - $row['cost'] : null;
        $coverage = fn ($row) => $row['lines'] === 0 ? 'N/A — no completed sales' : ($row['known_lines'] === $row['lines'] ? 'Complete' : 'Incomplete').' ('.$row['known_lines'].'/'.$row['lines'].' completed lines fully costed)';
        $rows = array_values($days);
        usort($rows, fn ($a, $b) => [$a['date'], $a['store_id']] <=> [$b['date'], $b['store_id']]);
        foreach ($rows as &$row) { $row['profit'] = $profit($row); $row['coverage'] = $coverage($row); }
        unset($row);
        $metric = fn ($label, $value, $format = 'number') => compact('label', 'value', 'format');
        if (!$withProfit) {
            $keys = ['date', 'store', 'store_id', 'orders', 'merchandise'];
            $rows = array_map(fn ($row) => array_intersect_key($row, array_flip($keys)), $rows);
            $columns = [];
            foreach (['date' => 'Date (PH)', 'store' => 'Store / branch', 'orders' => 'Completed orders', 'merchandise' => 'Total sales'] as $key => $label) {
                $columns[] = ['key' => $key, 'label' => $label, 'format' => $key === 'merchandise' ? 'money' : 'text', 'weight' => $key === 'store' ? 2 : 1];
            }
            $metrics = [$metric('Completed orders', $total['orders']), $metric('Total sales', $total['merchandise'], 'money')];
            if ($total['fees'] > 0) $metrics[] = $metric('Platform service charges (excluded from sales)', $total['fees'], 'money');
            if ($excluded > 0) $metrics[] = $metric('Ineligible handovers excluded (all modes)', $excluded);
            if ($otherModes > 0) $metrics[] = $metric('Eligible handovers in other modes (excluded)', $otherModes);
            return ['metrics' => $metrics, 'sections' => [['key' => 'daily_sales', 'title' => 'Sales by date', 'basis' => 'Pickup date (PH).',
                'columns' => $columns, 'rows' => $rows, 'row_count' => count($rows)]], 'notes' => [
                'Sales exclude platform charges and are before refunds.',
                ...($refundReviews > 0 ? ['Orders flagged for refund review: '.$refundReviews.'.'] : []),
            ]];
        }
        $labels = ['date' => 'Philippine date', 'store' => 'Store / branch', 'orders' => 'Completed orders', 'merchandise' => 'Merchandise sales',
            'cost' => 'Recorded COGS (known)', 'profit' => 'Est. gross profit', 'coverage' => 'Cost coverage', 'fees' => 'Platform charges'];
        $columns = [];
        foreach ($labels as $key => $label) $columns[] = ['key' => $key, 'label' => $label, 'format' => in_array($key, ['merchandise', 'cost', 'profit', 'fees'], true) ? 'money' : 'text', 'weight' => in_array($key, ['store', 'coverage'], true) ? 2 : 1];
        return ['metrics' => [
            $metric('Completed orders', $total['orders']), $metric('Merchandise sales', $total['merchandise'], 'money'),
            $metric('Platform service charges (separate)', $total['fees'], 'money'), $metric('Recorded COGS (known allocations)', $total['cost'], 'money'),
            $metric('Estimated gross profit', $profit($total), 'money'), $metric('Cost coverage', $coverage($total), 'text'),
            $metric('Ineligible handovers excluded (all modes)', $excluded), $metric('Eligible handovers in other modes (excluded)', $otherModes),
        ], 'sections' => [['key' => 'daily_sales', 'title' => 'Sales by date', 'basis' => 'Pickup date (PH).',
            'columns' => $columns, 'rows' => $rows, 'row_count' => count($rows)]],
            'notes' => [
                'Sales exclude platform charges and are before refunds. Profit is estimated before expenses and tax adjustments.',
                ...($total['known_lines'] !== $total['lines'] ? ['Profit is unavailable where cost data is incomplete.'] : []),
                ...($refundReviews > 0 ? ['Orders flagged for refund review: '.$refundReviews.'.'] : []),
            ]];
    }
}
