<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Services\PaymentEvidence;
use Illuminate\Support\Facades\DB;
use Tests\Support\TransactionTestCase;

class CashierPersonnelTest extends TransactionTestCase
{
    private function createCashier(string $name='Alex Cashier'): array {
        return $this->signIn($this->supervisor)->postJson('/api/supervisor/cashiers',['full_name'=>$name])->assertOk()->json('cashier');
    }
    public function test_only_supervisors_can_add_an_active_cashier_without_a_reason(): void
    {
        $payload = ['full_name' => 'New Cashier'];
        $this->signIn($this->admin)->postJson('/api/admin/cashiers', $payload + ['store_id' => $this->store->store_id])->assertStatus(405);
        $this->postJson('/api/supervisor/cashiers', $payload)->assertForbidden();
        $this->signIn($this->inventoryWorker)->postJson('/api/supervisor/cashiers', $payload)->assertForbidden();
        $this->signIn($this->supervisor)->postJson('/api/supervisor/cashiers', $payload + ['store_id' => $this->otherStore->store_id])->assertUnprocessable();
        $cashier = $this->createCashier($payload['full_name']);
        $this->assertSame('active', $cashier['status']);
        $this->assertSame($this->store->store_id, $cashier['store_id']);
        $this->assertDatabaseCount('store_cashiers', 1);
        $this->assertDatabaseHas('cashier_changes', [
            'membership_id' => $cashier['id'], 'actor_id' => $this->supervisor->id,
            'action' => 'created', 'reason' => 'Cashier added by Supervisor.',
        ]);
        $this->signIn($this->admin)->getJson('/api/admin/cashiers')->assertOk()->assertJsonPath('records.total', 1);
    }
    public function test_scoped_roster_distinguishes_names_and_does_not_create_accounts():void {
        $accounts=DB::table('users')->count();$a=$this->createCashier();$b=$this->createCashier();
        $this->assertNotSame($a['code'],$b['code']);$this->assertSame($accounts,DB::table('users')->count());
        $this->getJson('/api/supervisor/cashiers?q=Alex&status=active')->assertOk()->assertJsonPath('records.total',2);
        $this->getJson('/api/supervisor/cashiers?store_id='.$this->otherStore->store_id)->assertUnprocessable();
        $this->signIn($this->foreign)->putJson('/api/supervisor/cashiers/'.$a['id'],['full_name'=>'Forged','status'=>'inactive','expected_version'=>1,'reason'=>'Foreign change'])->assertNotFound();
        $this->signIn($this->shopper)->getJson('/api/supervisor/cashiers')->assertForbidden();
    }
    public function test_new_cash_requires_active_store_identity_and_keeps_snapshot_after_reassignment():void {
        $a=$this->createCashier();$this->ready();$o=Order::findOrFail($this->orderId);$this->travelTo($o->pickup_window_start_at->copy()->addMinutes(5));
        $this->signIn($this->supervisor)->putJson($this->path('cash-payment'),['cashier_name'=>'Free text','evidence_reference'=>'Demo 001','cash_collected'=>true])->assertUnprocessable();
        $payload=['store_cashier_id'=>$a['id'],'evidence_reference'=>'Demo 001','cash_collected'=>true];
        $this->putJson($this->path('cash-payment'),$payload+['amount_centavos'=>1])->assertUnprocessable();
        $this->putJson($this->path('cash-payment'),$payload)->assertOk()->assertJsonPath('order.pickup.cashier_code',$a['code']);
        $this->putJson($this->path('cash-payment'),$payload)->assertConflict();$this->assertDatabaseCount('order_payments',1);
        $old=(array)DB::table('order_payments')->where('order_id',$this->orderId)->first();
        $new=$this->signIn($this->admin)->putJson('/api/admin/cashiers/'.$a['id'],['store_id'=>$this->otherStore->store_id,'full_name'=>'Renamed Cashier','status'=>'active','expected_version'=>1,'reason'=>'Explicit reassignment'])->assertOk()->json('cashier');
        $this->assertNotSame($a['id'],$new['id']);$this->assertSame($a['code'],$new['code']);
        $this->assertSame($old,(array)DB::table('order_payments')->where('order_id',$this->orderId)->first());
        $this->assertTrue(app(PaymentEvidence::class)->valid($o->fresh(),(object)$old));
        $this->signIn($this->supervisor)->putJson('/api/supervisor/cashiers/'.$a['id'],['full_name'=>'Old store rewrite','status'=>'active','expected_version'=>2,'reason'=>'Invalid restoration'])->assertConflict();
        DB::table('order_payments')->where('order_id',$this->orderId)->update(['store_cashier_id'=>null,'cashier_code'=>null,'cashier_store_id'=>null]);
        $this->assertTrue(app(PaymentEvidence::class)->valid($o->fresh(),DB::table('order_payments')->where('order_id',$this->orderId)->first()));
    }
    public function test_deactivation_and_stale_edits_are_revalidated():void {
        $a=$this->createCashier();$edit=['full_name'=>$a['full_name'],'status'=>'inactive','expected_version'=>1,'reason'=>'No longer collecting'];
        $this->putJson('/api/supervisor/cashiers/'.$a['id'], array_diff_key($edit, ['reason' => true]))->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->putJson('/api/supervisor/cashiers/'.$a['id'],$edit)->assertOk();$this->putJson('/api/supervisor/cashiers/'.$a['id'],$edit)->assertConflict();
        $this->getJson('/api/supervisor/cashiers?status=active')->assertOk()->assertJsonPath('records.total',0);
        $this->ready();$this->travelTo(Order::findOrFail($this->orderId)->pickup_window_start_at->copy()->addMinutes(5));
        $this->signIn($this->supervisor)->putJson($this->path('cash-payment'),['store_cashier_id'=>$a['id'],'evidence_reference'=>'Inactive','cash_collected'=>true])->assertUnprocessable();
        $this->assertDatabaseCount('order_payments',0);
    }
}
