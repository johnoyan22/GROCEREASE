<?php
namespace Tests\Support;

use App\Models\StoreInventory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Compatibility fixtures declare a NON-VAT seller/item explicitly; no production defaults or legal inference.
// Tax-specific tests replace this recorded fixture via the real setup APIs or remove it to test unknown setup.
class TaxFixture {
 public static function reprice(StoreInventory $i):void {
  if(!$i->wasChanged('selling_price')||!Schema::hasTable('product_tax_versions'))return;
  $head=DB::table('product_tax_versions')->where('store_inventory_id',$i->store_inventory_id)->orderByDesc('id')->first();
  if(!$head||$head->reason!=='Explicit non-VAT compatibility fixture')return;
  $parts=explode('.',$i->selling_price);$n=(int)$parts[0]*100+(int)str_pad($parts[1]??'',2,'0');$row=(array)$head;unset($row['id']);$row['input_centavos']=$n;$row['retail_centavos']=$n;$row['created_at']=now();DB::table('product_tax_versions')->insert($row);
 }
 public static function inventory(StoreInventory $i):void {
  if(!Schema::hasTable('product_tax_versions')||!DB::table('users')->exists()||DB::table('product_tax_versions')->where('store_inventory_id',$i->store_inventory_id)->exists())return;
  if(str_starts_with($i->product->sku,'GE-DEMO-'))return; // Intentionally unused legacy demo records have no tax history.
  $actor=DB::table('users')->orderBy('id')->value('id');$key='store:'.$i->store_id;
  if(!DB::table('seller_tax_profiles')->where('seller_key','platform')->exists())DB::table('seller_tax_profiles')->insert(['seller_key'=>'platform','seller_name'=>'Isolated non-VAT platform fixture','registration'=>'non_vat','fee_classification'=>'non_vat','effective_on'=>'1900-01-01','basis'=>'Explicit isolated test assumption; not a real registration','actor_id'=>$actor,'accounting_context'=>'demo','created_at'=>now()]);
  $p=DB::table('seller_tax_profiles')->where('seller_key',$key)->orderByDesc('id')->first();
  if(!$p){$id=DB::table('seller_tax_profiles')->insertGetId(['seller_key'=>$key,'store_id'=>$i->store_id,'seller_name'=>'Isolated non-VAT fixture','registration'=>'non_vat','effective_on'=>'1900-01-01','basis'=>'Explicit isolated test assumption; not a real registration','actor_id'=>$actor,'accounting_context'=>'demo','created_at'=>now()]);$p=(object)['id'=>$id,'registration'=>'non_vat'];}
  if($p->registration!=='non_vat')return;
  $parts=explode('.',$i->selling_price);$cents=(int)$parts[0]*100+(int)str_pad($parts[1]??'',2,'0');
  DB::table('product_tax_versions')->insert(['store_id'=>$i->store_id,'store_inventory_id'=>$i->store_inventory_id,'profile_id'=>$p->id,'classification'=>'non_vat','price_basis'=>'inclusive','input_centavos'=>$cents,'retail_centavos'=>$cents,'variant_hash'=>app(\App\Services\TaxPricing::class)->variant($i),'actor_id'=>$actor,'reason'=>'Explicit non-VAT compatibility fixture','created_at'=>now()]);
 }
}
