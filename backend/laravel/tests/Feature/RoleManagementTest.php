<?php
namespace Tests\Feature;
use App\Models\{Role,User};
use Illuminate\Support\Facades\DB;
use Tests\Support\TransactionTestCase;
class RoleManagementTest extends TransactionTestCase {
 public function test_search_pagination_and_counts_remain_database_backed_without_cashier_accounts():void {
  $shopperRole=Role::where('slug','shopper')->firstOrFail()->role_id;
  for($i=0;$i<18;$i++) User::factory()->create(['role_id'=>$shopperRole,'email'=>sprintf('paged-demo-%02d@example.test',$i)]);
  $count=User::count();
  $this->signIn($this->admin)->postJson('/api/admin/cashiers',['store_id'=>$this->store->store_id,'full_name'=>'Personnel Only Example','status'=>'active','reason'=>'Verify personnel counts'])->assertOk();
  $this->assertSame($count,User::count());
  $r=$this->getJson('/api/admin/roles?role=shopper&q=paged-demo&page=1')->assertOk()->assertJsonPath('records.total',18)->assertJsonCount(15,'records.data')->json();
  $this->assertSame($count,array_sum(array_column($r['roles'],'count')));
  $this->getJson('/api/admin/roles?role=shopper&q=paged-demo&page=2')->assertOk()->assertJsonCount(3,'records.data');
  $this->getJson('/api/admin/roles?role=shopper&q=paged-demo-17')->assertOk()->assertJsonCount(1,'records.data');
 }
 public function test_real_counts_role_changes_and_immediate_access_recheck():void {
  $this->signIn($this->admin)->getJson('/api/admin/roles?role=supervisor')->assertOk()->assertJsonCount(4,'roles')->assertJsonPath('records.total',2);
  $path='/api/admin/roles/accounts/'.$this->supervisor->id;
  $in=['role'=>'shopper','reason'=>'Personnel role reassignment','expected_version'=>0];
  $this->putJson($path,$in+['role_id'=>1])->assertUnprocessable();
  $this->putJson($path,$in)->assertOk();$this->assertDatabaseCount('role_assignment_changes',1);
  $this->assertDatabaseMissing('staff_store_assignments',['user_id'=>$this->supervisor->id]);
  // Reuse the stale authenticated model: the protected request must re-resolve its current DB role.
  $this->signIn($this->supervisor)->getJson('/api/supervisor/cashiers')->assertForbidden();
  $this->signIn($this->admin)->putJson($path,['role'=>'inventory_worker','reason'=>'Approve new assigned staff','expected_version'=>0,'store_id'=>$this->store->store_id,'approve_staff'=>true])->assertConflict();
  $this->putJson($path,['role'=>'inventory_worker','reason'=>'Explicit assigned staff approval','expected_version'=>1,'store_id'=>$this->store->store_id,'approve_staff'=>true])->assertOk();
  $this->assertTrue(User::with('role')->find($this->supervisor->id)->isApprovedStaff());
  $this->assertDatabaseHas('staff_store_assignments',['user_id'=>$this->supervisor->id,'store_id'=>$this->store->store_id]);
 }
 public function test_self_last_admin_unknown_roles_and_unapproved_staff_are_protected():void {
  $this->signIn($this->admin)->putJson('/api/admin/roles/accounts/'.$this->admin->id,['role'=>'shopper','reason'=>'Cannot remove self','expected_version'=>0])->assertUnprocessable();
  $this->assertSame(1,User::whereHas('role',fn($q)=>$q->where('slug','admin'))->where('account_status','active')->count());
  $path='/api/admin/roles/accounts/'.$this->other->id;
  $this->putJson($path,['role'=>'cashier','reason'=>'No cashier accounts','expected_version'=>0])->assertUnprocessable();
  $this->putJson($path,['role'=>'supervisor','reason'=>'Missing explicit approval','expected_version'=>0])->assertUnprocessable();
  $this->assertSame('shopper',User::with('role')->find($this->other->id)->role->slug);
  $this->signIn($this->supervisor)->getJson('/api/admin/roles')->assertForbidden();
  $this->assertSame(4,Role::count());$this->assertSame(0,DB::table('role_assignment_changes')->count());
 }
}
