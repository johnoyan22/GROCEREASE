<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\{Role,User,Store,StaffStoreAssignment};
use App\Services\FinancialLedger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;

class RoleManagementController extends Controller
{
 public const CAPABILITIES=[
  'shopper'=>['Browse active store products','Manage own cart and orders','Pay and present own pickup credentials'],
  'inventory_worker'=>['Assigned-store inventory and categories','Request stock receipts/corrections','Prepare assigned-store orders; no financial reports'],
  'supervisor'=>['Approved assigned-store personnel and fulfillment','Approve stock requests and verify handover','Assigned-store sales/tax reference reports and incentive monitoring'],
  'admin'=>['Account approvals, built-in roles and store placement','Authorized store reports','Subscription, incentive funding and recorded payments'],
 ];
 private function json(array $data){return response()->json($data)->header('Cache-Control','no-store, private');}
 public function index(Request $r) {
  return DB::transaction(function()use($r){
   app(FinancialLedger::class)->admin($r->user()->id);
   abort_if(array_diff(array_keys($r->all()),['role','q','page','status']),422);
   $in=$r->validate(['role'=>['sometimes',Rule::in(array_keys(self::CAPABILITIES))],'q'=>['nullable','string','max:80'],'page'=>['sometimes','integer','between:1,100000'],'status'=>['sometimes',Rule::in(['all','active','inactive'])]]);
   $roles=Role::whereIn('slug',array_keys(self::CAPABILITIES))->orderBy('role_id')->get()->map(fn($role)=>['slug'=>$role->slug,'name'=>$role->name,'count'=>User::where('role_id',$role->role_id)->count(),'active_count'=>User::where(['role_id'=>$role->role_id,'account_status'=>'active'])->count(),'capabilities'=>self::CAPABILITIES[$role->slug]]);
   $q=User::with(['role','profile','staffStoreAssignment.store'])->whereHas('role',fn($q)=>$q->where('slug',$in['role']??'shopper'));
   if(($in['status']??'all')!=='all')$q->where('account_status',$in['status']);
   if(!empty($in['q']))$q->where(fn($q)=>$q->where('email','like','%'.$in['q'].'%')->orWhereHas('profile',fn($p)=>$p->where('first_name','like','%'.$in['q'].'%')->orWhere('last_name','like','%'.$in['q'].'%')));
   $rows=$q->orderBy('id')->paginate(15);$rows->getCollection()->transform(fn($u)=>['id'=>$u->id,'email'=>$u->email,'name'=>trim(($u->profile?->first_name??'').' '.($u->profile?->last_name??'')),'role'=>$u->role->slug,'role_version'=>(int)$u->role_version,'status'=>$u->account_status,'staff_approved'=>$u->isApprovedStaff(),'store_id'=>$u->staffStoreAssignment?->store_id,'store_name'=>$u->staffStoreAssignment?->store?->store_name]);
   return $this->json(['roles'=>$roles,'records'=>$rows,'actor_id'=>$r->user()->id]);
  });
 }
 public function update(Request $r,int $user) {
  abort_if(array_diff(array_keys($r->all()),['role','reason','expected_version','store_id','approve_staff']),422);
  $in=$r->validate(['role'=>['required',Rule::in(array_keys(self::CAPABILITIES))],'reason'=>['required','string','min:3','max:500','regex:/\S/u'],'expected_version'=>['required','integer','min:0'],'store_id'=>['nullable','integer','exists:stores,store_id'],'approve_staff'=>['sometimes','boolean']]);
  return DB::transaction(function()use($r,$user,$in){
   // Same Admin-row lock ordering as account activation. Cross-demotion cannot remove both Admins.
   $admins=User::whereHas('role',fn($q)=>$q->where('slug','admin'))->orderBy('id')->lockForUpdate()->get();
   $actor=$admins->firstWhere('id',$r->user()->id);abort_unless($actor&&$actor->account_status==='active',403);
   abort_if($actor->id===$user,422,'Use another active Admin for role changes. Your current account cannot change its own role.');
   $target=User::with('role')->whereKey($user)->lockForUpdate()->firstOrFail();
   abort_unless((int)$target->role_version===(int)$in['expected_version'],409,'This account role changed. Refresh before saving.');
   abort_if($target->role->slug==='admin'&&$target->account_status==='active'&&$in['role']!=='admin'&&$admins->where('account_status','active')->count()<=1,409,'Keep at least one active Admin.');
   abort_if($target->role->slug===$in['role'],422,'The role is already current. Use existing Staff Management or account controls for approval and placement changes.');
   $placement=StaffStoreAssignment::where('user_id',$user)->lockForUpdate()->first();
   $before=['role'=>$target->role->slug,'role_id'=>$target->role_id,'staff_approved_at'=>$target->staff_approved_at?->toIso8601String(),'staff_approved_by_user_id'=>$target->staff_approved_by_user_id,'placement'=>$placement?->toArray(),'version'=>(int)$target->role_version];
   $staff=in_array($in['role'],User::STAFF_ROLES,true);
   if($staff) {
    abort_unless(($in['approve_staff']??false)===true&&!empty($in['store_id']),422,'Explicitly approve this staff role and select an active store.');
    Store::active()->whereKey($in['store_id'])->lockForUpdate()->firstOrFail();
    StaffStoreAssignment::updateOrCreate(['user_id'=>$user],['store_id'=>$in['store_id'],'assigned_by_user_id'=>$actor->id]);
   }else {abort_if(!empty($in['store_id'])||($in['approve_staff']??false),422,'Only staff roles have store placement.');$placement?->delete();}
   $target->forceFill(['role_id'=>Role::where('slug',$in['role'])->firstOrFail()->role_id,'staff_approved_at'=>$staff?now():null,'staff_approved_by_user_id'=>$staff?$actor->id:null,'role_version'=>$target->role_version+1])->save();
   DB::table('role_assignment_changes')->insert(['user_id'=>$user,'actor_id'=>$actor->id,'before'=>json_encode($before),'after'=>json_encode(['role'=>$in['role'],'store_id'=>$staff?$in['store_id']:null,'version'=>$target->role_version]),'reason'=>trim($in['reason']),'created_at'=>now()]);
   if(Schema::hasTable('sessions'))DB::table('sessions')->where('user_id',$user)->delete();
   if(Schema::hasTable('personal_access_tokens'))DB::table('personal_access_tokens')->where('tokenable_type',$target->getMorphClass())->where('tokenable_id',$user)->delete();
   return $this->json(['message'=>'Role changed. The account must sign in again.','role'=>$in['role'],'version'=>(int)$target->role_version]);
  },3);
 }
}
