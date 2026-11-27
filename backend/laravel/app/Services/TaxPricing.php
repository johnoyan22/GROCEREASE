<?php
namespace App\Services;
use App\Models\StoreInventory;
use Illuminate\Support\Facades\DB;

class TaxPricing
{
 public function profile(string $seller):?object {return DB::table('seller_tax_profiles')->where('seller_key',$seller)->where('effective_on','<=',now('Asia/Manila')->format('Y-m-d'))->orderByDesc('effective_on')->orderByDesc('id')->first();}
 public function variant(StoreInventory $i):string {return hash('sha256',json_encode([$i->product_id,$i->product->sku,$i->product->size,$i->product->selling_unit]));}
 public function decimal(int $n):string{return intdiv($n,100).'.'.str_pad((string)($n%100),2,'0',STR_PAD_LEFT);}
 public function status(StoreInventory $i):array {
  $profile=$this->profile('store:'.$i->store_id);$tax=DB::table('product_tax_versions')->where('store_inventory_id',$i->store_inventory_id)->orderByDesc('id')->first();
  $price=FinancialMoney::parse($i->selling_price,'price',true);
  $ready=$profile&&$tax&&(int)$tax->profile_id===(int)$profile->id&&(int)$tax->store_id===$i->store_id&&TaxMath::compatible($profile->registration,$tax->classification)&&(int)$tax->retail_centavos===$price&&hash_equals($tax->variant_hash,$this->variant($i));
  return ['tax_ready'=>(bool)$ready,'tax_classification'=>$ready?$tax->classification:'unconfigured','tax_rate_bps'=>$ready&&$tax->classification==='vatable'?TaxMath::VAT_BPS:0,'tax_version'=>$tax?(int)$tax->id:0,'profile'=>$profile,'version'=>$tax];
 }
 private function publicProfile(object $p):array {return ['id'=>(int)$p->id,'seller_name'=>$p->seller_name,'registration'=>$p->registration,'effective_on'=>$p->effective_on,'accounting_context'=>$p->accounting_context];}
 public function line(StoreInventory $i,int $gross):array {
  $s=$this->status($i);abort_unless($s['tax_ready'],422,'Price setup for '.$i->product->product_name.' is pending. Refresh your cart or contact the store.');
  return TaxMath::line($gross,$s['tax_classification'])+['classification'=>$s['tax_classification'],'rate_bps'=>$s['tax_rate_bps'],'profile'=>$this->publicProfile($s['profile']),'price_version'=>$s['tax_version'],'price_basis'=>$s['version']->price_basis,'input_unit_centavos'=>(int)$s['version']->input_centavos,'retail_unit_centavos'=>(int)$s['version']->retail_centavos,'rounding'=>'half_up_per_extended_line'];
 }
 public function summary(array $lines,int $fee):array {
  $merchandise=TaxMath::sum($lines);$platform=null;
  if($fee>0){$p=$this->profile('platform');abort_unless($p&&TaxMath::compatible($p->registration,$p->fee_classification??''),422,'The platform fee price setup is pending. Please contact the store.');$platform=TaxMath::line($fee,$p->fee_classification)+['classification'=>$p->fee_classification,'profile'=>$this->publicProfile($p),'price_basis'=>'inclusive','rounding'=>'half_up_per_extended_line'];}
  return ['version'=>1,'merchandise'=>$merchandise,'seller_profile'=>$lines[0]['profile']??null,'platform_fee'=>$platform,'total_centavos'=>StockCost::add($merchandise['gross_centavos'],$fee),'rounding'=>'half_up_per_extended_line'];
 }
}
