<?php

namespace Tests\Feature;

use App\Models\{Order,StockReceipt,StoreInventory};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\TransactionTestCase;

class SupervisorRefinementTest extends TransactionTestCase
{
    private function copyOrder(array $changes=[]): Order
    {
        $order=Order::findOrFail($this->orderId)->replicate();
        $order->forceFill(['idempotency_key'=>(string)Str::uuid(),...$changes])->save();return $order;
    }

    public function test_order_pages_search_counts_details_and_store_scope_are_consistent(): void
    {
        for($i=1;$i<=55;$i++)$this->copyOrder(['shopper_name'=>'Person '.$i]);
        $this->copyOrder(['store_id'=>$this->otherStore->store_id,'shopper_name'=>'Foreign shopper']);
        $this->signIn($this->supervisor)->getJson('/api/supervisor/order-queue?queue=waiting')->assertOk()->assertJsonPath('pagination.total',56)->assertJsonCount(10,'orders')->assertJsonMissingPath('orders.0.items');
        $this->getJson('/api/dashboard/summary')->assertOk()->assertJsonPath('waiting_orders',56);
        $result=$this->getJson('/api/supervisor/order-queue?queue=waiting&search=Person%2055')->assertOk()->assertJsonPath('pagination.total',1);
        $id=$result->json('orders.0.order_id');
        $this->getJson('/api/supervisor/order-queue?queue=all&search=GE-ORD-'.str_pad((string)$id,8,'0',STR_PAD_LEFT))->assertOk()->assertJsonPath('pagination.total',1);
        $this->getJson('/api/supervisor/order-queue/'.$id)->assertOk()->assertJsonPath('order.order_id',$id)->assertJsonStructure(['order'=>['items','history','operations','resolution_history','dispositions']]);
        $this->getJson('/api/supervisor/order-queue?store_id='.$this->otherStore->store_id)->assertUnprocessable();
        $this->signIn($this->foreign)->getJson('/api/supervisor/order-queue/'.$id)->assertNotFound();
        $this->signIn($this->inventoryWorker)->getJson('/api/supervisor/order-queue')->assertForbidden();
    }

    public function test_ready_and_schedule_review_cards_use_the_same_queue_criteria(): void
    {
        $this->copyOrder(['status'=>'ready_for_pickup','claim_status'=>'claimable']);
        $this->copyOrder(['status'=>'ready_for_pickup','claim_status'=>'claimable','payment_method'=>'digital','payment_status'=>'unpaid']);
        $this->copyOrder(['status'=>'ready_for_pickup','claim_status'=>'claimable','pickup_schedule_review_required'=>true]);
        $this->copyOrder(['status'=>'completed','claim_status'=>'completed','reservation_status'=>'fulfilled','pickup_schedule_review_required'=>true]);
        $summary=$this->signIn($this->supervisor)->getJson('/api/dashboard/summary')->assertOk()->json();
        foreach(['ready'=>'ready_orders','schedule_reviews'=>'schedule_reviews'] as $queue=>$field){
            $this->getJson('/api/supervisor/order-queue?queue='.$queue)->assertOk()->assertJsonPath('pagination.total',$summary[$field]);
            $this->assertSame(1,$summary[$field]);
        }
        $unpaid=$this->getJson('/api/supervisor/order-queue?queue=all')->json('orders');
        $digital=collect($unpaid)->firstWhere('payment_method','digital');$this->assertFalse($digital['operations']['can_open_pickup']);
    }

    public function test_resolution_queue_contains_only_supported_cases_and_keeps_resolved_history(): void
    {
        $case=$this->copyOrder(['claim_status'=>'unclaimed_pending_resolution','payment_status'=>'paid','refund_status'=>'pending_decision']);
        $noShow=$this->copyOrder(['claim_status'=>'no_show','payment_status'=>'unpaid']);
        $resolved=$this->copyOrder(['status'=>'canceled','claim_status'=>'canceled','reservation_status'=>'released']);
        DB::table('order_dispositions')->insert(['order_id'=>$resolved->order_id,'resolved_by_user_id'=>$this->supervisor->id,'disposition'=>'all_items_confirmed_suitable_for_resale','reason'=>'Inspected','created_at'=>now(),'updated_at'=>now()]);
        $list=$this->signIn($this->supervisor)->getJson('/api/supervisor/order-queue?queue=resolutions')->assertOk()->assertJsonPath('pagination.total',3)->json('orders');
        $this->assertNotContains($this->orderId,array_column($list,'order_id'));
        $this->assertTrue(collect($list)->firstWhere('order_id',$case->order_id)['operations']['can_request_refund_review']);
        $this->assertTrue(collect($list)->firstWhere('order_id',$noShow->order_id)['operations']['can_resell']);
        $this->getJson('/api/supervisor/order-queue?queue=resolutions&case_status=resolved')->assertOk()->assertJsonPath('pagination.total',1);
        $this->getJson('/api/supervisor/order-queue/'.$resolved->order_id)->assertOk()->assertJsonCount(1,'order.dispositions');
    }

    public function test_approval_search_and_pages_preserve_legacy_callers_and_count_one_decision_once(): void
    {
        for($i=1;$i<=55;$i++)StockReceipt::create(['store_id'=>$this->store->store_id,'store_inventory_id'=>$this->inventory->store_inventory_id,'operation_id'=>(string)Str::uuid(),'request_hash'=>hash('sha256','receipt'.$i),'quantity'=>1,'received_date'=>now()->format('Y-m-d'),'description'=>'Delivery '.$i,'requested_by_user_id'=>$this->inventoryWorker->id,'status'=>'pending']);
        $this->signIn($this->supervisor)->getJson('/api/inventory/stock-receipts?page=1&request_status=pending')->assertOk()->assertJsonCount(10,'receipts')->assertJsonPath('pagination.total',55)->assertJsonPath('pending_counts.total',55);
        $this->getJson('/api/inventory/stock-receipts?page=6&request_status=pending')->assertOk()->assertJsonCount(5,'receipts');
        $this->getJson('/api/inventory/stock-receipts?page=1&search=Delivery%2055')->assertOk()->assertJsonPath('pagination.total',1);
        $this->getJson('/api/inventory/stock-receipts?page=1&search=RICE')->assertOk()->assertJsonPath('pagination.total',55);
        $id=StockReceipt::where('store_id',$this->store->store_id)->value('id');
        $this->putJson('/api/supervisor/stock-receipts/'.$id.'/decision',['decision'=>'approved'])->assertOk();
        $this->putJson('/api/supervisor/stock-receipts/'.$id.'/decision',['decision'=>'approved'])->assertConflict();
        $this->assertSame(101,$this->inventory->fresh()->hard_stock_qty);
        $this->getJson('/api/dashboard/summary')->assertOk()->assertJsonPath('pending_stock_approvals',54)
            ->assertJsonPath('pending_stock_additions',54)->assertJsonPath('pending_stock_corrections',0);
        $this->getJson('/api/inventory/stock-receipts?page=1&request_status=pending')->assertOk()->assertJsonPath('pagination.total',54)->assertJsonPath('pending_counts.total',54);
        $this->signIn($this->inventoryWorker)->getJson('/api/inventory/stock-receipts')->assertOk()->assertJsonCount(55,'receipts')->assertJsonMissingPath('pagination');
        $this->signIn($this->foreign)->getJson('/api/inventory/stock-receipts?page=1')->assertOk()->assertJsonPath('pagination.total',0);
        $this->getJson('/api/inventory/stock-receipts?page=1&store_id='.$this->store->store_id)->assertUnprocessable();
    }

    public function test_inventory_total_includes_inactive_products_without_changing_active_metric(): void
    {
        $product=\Tests\Support\CategoryFixture::product(['store_id'=>$this->store->store_id,'product_name'=>'Inactive product','sku'=>'INACTIVE','category'=>'Staples']);
        StoreInventory::create(['store_id'=>$this->store->store_id,'product_id'=>$product->product_id,'selling_price'=>'1.00','hard_stock_qty'=>0,'soft_stock_qty'=>0,'status'=>'inactive']);
        $this->signIn($this->inventoryWorker)->getJson('/api/dashboard/summary')->assertOk()->assertJsonPath('inventory_records',2)->assertJsonPath('products_managed',1);
        $this->getJson('/api/inventory/items?include_batches=0')->assertOk()->assertJsonCount(2,'inventory');
    }

    public function test_correction_pages_search_and_conflicts_stay_store_scoped(): void
    {
        $batch=$this->inventory->batches()->firstOrFail();
        for($i=1;$i<=55;$i++)\App\Models\StockAdjustment::create([
            'store_id'=>$this->store->store_id,'store_inventory_id'=>$this->inventory->store_inventory_id,
            'inventory_batch_id'=>$batch->id,'operation_id'=>(string)Str::uuid(),'request_hash'=>hash('sha256','count'.$i),
            'observed_hard_stock_qty'=>100,'observed_soft_stock_qty'=>$this->inventory->fresh()->soft_stock_qty,'requested_hard_stock_qty'=>90,'observed_stock_version'=>$this->inventory->fresh()->stock_version,
            'observed_remaining_quantity'=>101,'requested_remaining_quantity'=>0,'observed_allocated_quantity'=>0,
            'requested_by_user_id'=>$this->inventoryWorker->id,'reason'=>'Count '.$i,'status'=>'pending',
        ]);
        $this->signIn($this->supervisor)->getJson('/api/inventory/stock-adjustments?page=6&request_status=pending')->assertOk()->assertJsonCount(5,'adjustments')->assertJsonPath('pagination.total',55)->assertJsonPath('pending_counts.correction',55);
        $this->getJson('/api/inventory/stock-adjustments?page=1&search=Count%2055')->assertOk()->assertJsonPath('pagination.total',1)->assertJsonPath('adjustments.0.is_stale',true)->assertJsonPath('adjustments.0.reconciliation_required',true);
        $number=\App\Models\InventoryBatch::displayNumber($batch->id,$batch->reference);
        $this->getJson('/api/inventory/stock-adjustments?page=1&search='.urlencode($number))->assertOk()->assertJsonPath('pagination.total',55);
        $this->getJson('/api/inventory/stock-adjustments?page=1&search=RICE')->assertOk()->assertJsonPath('pagination.total',55);
        $this->getJson('/api/inventory/stock-adjustments?page=1&status=approved')->assertUnprocessable();
        $this->getJson('/api/dashboard/summary')->assertOk()->assertJsonPath('pending_stock_approvals',55)
            ->assertJsonPath('pending_stock_additions',0)->assertJsonPath('pending_stock_corrections',55);
        $this->signIn($this->foreign)->getJson('/api/inventory/stock-adjustments?page=1')->assertOk()->assertJsonPath('pagination.total',0)->assertJsonPath('pending_counts.total',0);
    }
}
