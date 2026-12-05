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
        $this->signIn($this->admin)->postJson('/api/admin/cashiers', $payload + ['store_id' => $this->store->store_id])->assertNotFound();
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
        $this->getJson('/api/supervisor/cashiers?status=active')->assertOk()
            ->assertJsonPath('records.data.0.id', $cashier['id']);
    }
    public function test_admin_cannot_edit_deactivate_or_transfer_a_cashier(): void
    {
        $cashier = $this->createCashier();
        $payload = ['full_name' => 'Changed cashier', 'status' => 'inactive', 'expected_version' => 1, 'reason' => 'Personnel change'];
        $this->signIn($this->admin)->putJson('/api/admin/cashiers/'.$cashier['id'], $payload + ['store_id' => $this->otherStore->store_id])->assertNotFound();
        $this->putJson('/api/supervisor/cashiers/'.$cashier['id'], $payload)->assertForbidden();
        $this->signIn($this->supervisor)->putJson('/api/supervisor/cashiers/'.$cashier['id'], $payload + ['store_id' => $this->otherStore->store_id])->assertUnprocessable();
        $this->assertDatabaseHas('store_cashiers', ['id' => $cashier['id'], 'store_id' => $this->store->store_id, 'status' => 'active', 'version' => 1]);
        $this->assertDatabaseHas('cashier_people', ['id' => $cashier['person_id'], 'full_name' => $cashier['full_name']]);
        $this->assertDatabaseCount('store_cashiers', 1);
        $this->assertDatabaseCount('cashier_changes', 1);
    }
    public function test_scoped_roster_distinguishes_names_and_does_not_create_accounts():void {
        $accounts=DB::table('users')->count();$a=$this->createCashier();$b=$this->createCashier();
        $this->assertNotSame($a['code'],$b['code']);$this->assertSame($accounts,DB::table('users')->count());
        $this->getJson('/api/supervisor/cashiers?q=Alex&status=active')->assertOk()->assertJsonPath('records.total',2);
        $this->getJson('/api/supervisor/cashiers?store_id='.$this->otherStore->store_id)->assertUnprocessable();
        $this->postJson('/api/supervisor/cashiers', ['full_name' => 'Person', 'email' => 'person@example.test', 'password' => 'test-only', 'role' => 'cashier'])->assertUnprocessable();
        $this->signIn($this->foreign)->getJson('/api/supervisor/cashiers')->assertOk()->assertJsonPath('records.total', 0);
        $this->putJson('/api/supervisor/cashiers/'.$a['id'],['full_name'=>'Forged','status'=>'inactive','expected_version'=>1,'reason'=>'Foreign change'])->assertNotFound();
        $this->signIn($this->shopper)->getJson('/api/supervisor/cashiers')->assertForbidden();
    }
    public function test_new_cash_requires_active_store_identity_and_keeps_snapshot_after_roster_edits():void {
        $a=$this->createCashier();
        $foreign = $this->signIn($this->foreign)->postJson('/api/supervisor/cashiers', ['full_name' => 'Other Store Cashier'])->assertOk()->json('cashier.id');
        $this->ready();$o=Order::findOrFail($this->orderId);$this->travelTo($o->pickup_window_start_at->copy()->addMinutes(5));
        $this->signIn($this->supervisor)->putJson($this->path('cash-payment'),['cashier_name'=>'Free text','evidence_reference'=>'Demo 001','cash_collected'=>true])->assertUnprocessable();
        $payload=['store_cashier_id'=>$a['id'],'evidence_reference'=>'Demo 001','cash_collected'=>true];
        $this->putJson($this->path('cash-payment'),$payload+['amount_centavos'=>1])->assertUnprocessable();
        $this->putJson($this->path('cash-payment'), array_replace($payload, ['store_cashier_id' => $foreign]))->assertUnprocessable();
        $this->putJson($this->path('cash-payment'),$payload)->assertOk()->assertJsonPath('order.pickup.cashier_code',$a['code']);
        $this->putJson($this->path('cash-payment'),$payload)->assertConflict();$this->assertDatabaseCount('order_payments',1);
        $old=(array)DB::table('order_payments')->where('order_id',$this->orderId)->first();
        $this->putJson('/api/supervisor/cashiers/'.$a['id'], [
            'full_name' => 'Renamed Cashier', 'status' => 'inactive', 'expected_version' => 1, 'reason' => 'Left cash duties',
        ])->assertOk()->assertJsonPath('cashier.id', $a['id'])->assertJsonPath('cashier.code', $a['code']);
        $this->assertSame($old,(array)DB::table('order_payments')->where('order_id',$this->orderId)->first());
        $this->assertTrue(app(PaymentEvidence::class)->valid($o->fresh(),(object)$old));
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
        $this->putJson('/api/supervisor/cashiers/'.$a['id'], array_replace($edit, [
            'status' => 'active', 'expected_version' => 2, 'reason' => 'Resumed cash duties',
        ]))->assertOk()->assertJsonPath('cashier.id', $a['id']);
        $this->getJson('/api/supervisor/cashiers?status=active')->assertOk()->assertJsonPath('records.data.0.id', $a['id']);
    }
}
