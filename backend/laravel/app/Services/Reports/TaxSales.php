<?php

namespace App\Services\Reports;

use App\Services\StockCost;

class TaxSales
{
    public function build(array $filters): array
    {
        $source = app(CompletedPurchases::class)->load($filters);
        $days = []; $sales = 0;
        foreach ($source['rows'] as $sale) {
            $order = $sale['order']; $key = $sale['date'].':'.$order->store_id;
            $days[$key] ??= ['date'=>$sale['date'], 'store'=>$order->store_name.' (#'.$order->store_id.')', 'orders'=>0, 'sales'=>0];
            $days[$key]['orders']++;
            $days[$key]['sales'] = StockCost::add($days[$key]['sales'], $order->subtotal_centavos);
            $sales = StockCost::add($sales, $order->subtotal_centavos);
        }
        ksort($days); $rows = array_values($days);
        return ['metrics'=>[
            ['label'=>'Completed orders','value'=>count($source['rows']),'format'=>'number'],
            ['label'=>'Merchandise sales','value'=>$sales,'format'=>'money'],
            ['label'=>'BIR / business tax payable (not calculated)','value'=>null,'format'=>'money'],
        ], 'sections'=>[['key'=>'tax_reference','title'=>'Sales for tax reference',
            'basis'=>'Verified paid physical handover date (Philippine time). GrocerEase orders only.',
            'columns'=>[
                ['key'=>'date','label'=>'Date (PH)','format'=>'text','weight'=>1],
                ['key'=>'store','label'=>'Store','format'=>'text','weight'=>2],
                ['key'=>'orders','label'=>'Completed orders','format'=>'number','weight'=>1],
                ['key'=>'sales','label'=>'Merchandise sales','format'=>'money','weight'=>1],
            ], 'rows'=>$rows,'row_count'=>count($rows)]],
            'notes'=>['Reference for the store’s accounting records; not a tax return or proof of payment. Final tax payable is not calculated from GrocerEase sales alone.',
                'This summary excludes platform fees and may not include sales made outside GrocerEase. Sales are before refunds.']];
    }
}
