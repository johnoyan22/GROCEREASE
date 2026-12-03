<?php

namespace App\Services\Reports;

use App\Services\StockCost;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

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

        return $this->fromPurchases(app(CompletedPurchases::class)->load($filters), $withProfit);
    }

    public function fromPurchases(array $source, bool $withProfit = false): array
    {
        $excluded = $source['excluded']; $otherModes = $source['otherModes']; $refundReviews = 0; $days = [];
        $this->sourceRows = $source['source_rows'];
        $allocations = collect();
        if ($withProfit) {
            $ids = collect($source['rows'])->flatMap(fn ($sale) => $sale['lines']->pluck('order_item_id'));
            $allocations = $this->rows(DB::table('order_batch_allocations')->whereIn('order_item_id', $ids)->orderBy('id'))->groupBy('order_item_id');
        }
        $total = ['orders'=>0,'merchandise'=>0,'fees'=>0,'cost'=>0,'lines'=>0,'known_lines'=>0];
        foreach ($source['rows'] as $sale) {
            $order=$sale['order']; $lines=$sale['lines']; $handover=$sale['handover']; $cost=0; $known=0;
            if ($withProfit) foreach ($lines as $line) {
                $allocated=$allocations->get($line->order_item_id,collect())->where('status','fulfilled');
                $complete=$allocated->isNotEmpty(); $quantity=0;
                foreach ($allocated as $a) {
                    $quantity+=(int)($a->fulfilled_quantity ?? $a->quantity);
                    if (!$a->cost_captured_at || $a->fulfilled_quantity===null || $a->fulfilled_unit_cost_centavos===null || $a->fulfilled_cost_centavos===null || $a->fulfilled_cost_version===null) { $complete=false; continue; }
                    abort_unless((int)$a->fulfilled_quantity===(int)$a->quantity && $a->fulfilled_quantity>0 && StockCost::multiply((int)$a->fulfilled_quantity,(int)$a->fulfilled_unit_cost_centavos)===(int)$a->fulfilled_cost_centavos && CarbonImmutable::parse($a->cost_captured_at,'UTC')<=CarbonImmutable::parse($handover->handed_over_at,'UTC'),422,'A fulfilled cost snapshot is inconsistent.');
                    $cost=StockCost::add($cost,(int)$a->fulfilled_cost_centavos);
                }
                if ($quantity!==(int)$line->quantity) $complete=false;
                $known+=(int)$complete;
            }
            $date=$sale['date']; $key=$date.':'.$order->store_id;
            $days[$key]??=['date'=>$date,'store'=>$order->store_name.' (#'.$order->store_id.')','store_id'=>$order->store_id,'orders'=>0,'merchandise'=>0,'fees'=>0,'cost'=>0,'lines'=>0,'known_lines'=>0];
            foreach (['orders'=>1,'merchandise'=>$order->subtotal_centavos,'fees'=>$order->service_fee_centavos,'cost'=>$cost,'lines'=>$lines->count(),'known_lines'=>$known] as $field=>$value) { $days[$key][$field]=StockCost::add($days[$key][$field],$value);$total[$field]=StockCost::add($total[$field],$value); }
            if (!in_array($order->refund_status,['none','not_required'],true)) $refundReviews++;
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
