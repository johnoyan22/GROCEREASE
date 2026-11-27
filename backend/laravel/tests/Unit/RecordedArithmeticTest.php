<?php
namespace Tests\Unit;
use App\Services\{TaxMath,FinancialMoney,FinancialPolicy,IncentiveMath};
use PHPUnit\Framework\TestCase;
class RecordedArithmeticTest extends TestCase {
 public function test_known_inclusive_exclusive_and_mixed_basket_values():void {
  $tax=TaxMath::line(11200,'vatable');$this->assertSame(1200,$tax['vat_centavos']);$this->assertSame(10000,$tax['taxable_base_centavos']);
  $this->assertSame(11200,TaxMath::retail(10000,'exclusive','vatable'));$this->assertSame(11200,TaxMath::retail(11200,'inclusive','vatable'));
  $sum=TaxMath::sum([$tax,TaxMath::line(5000,'exempt')]);$this->assertSame(16200,$sum['gross_centavos']);$this->assertSame(1200,$sum['vat_centavos']);$this->assertSame(5000,$sum['exempt_centavos']);
  $this->assertNotSame(TaxMath::line(50,'exempt'),TaxMath::line(50,'zero_rated'));
 }
 public function test_line_rounding_and_tax_conservation_at_boundaries():void {
  $this->assertSame(0,TaxMath::line(4,'vatable')['vat_centavos']);$this->assertSame(1,TaxMath::line(5,'vatable')['vat_centavos']);
  foreach([0,1,4,5,50,112,11200,FinancialMoney::MAX] as $n)foreach(TaxMath::CLASSES as $class){$a=TaxMath::line($n,$class);$this->assertSame($n,array_sum(array_diff_key($a,['gross_centavos'=>true])));}
  $this->expectException(\InvalidArgumentException::class);TaxMath::retail(FinancialMoney::MAX,'exclusive','vatable');
 }
 public function test_unknown_classes_and_non_vat_are_not_assumed_exempt():void {
  $this->assertFalse(TaxMath::compatible('non_vat','exempt'));$this->assertFalse(TaxMath::compatible('unconfigured','non_vat'));$this->assertTrue(TaxMath::compatible('non_vat','non_vat'));
  $this->expectException(\InvalidArgumentException::class);TaxMath::line(100,'unknown');
 }
 public function test_odd_centavo_rewards_and_fixed_role_shares_conserve_the_order_reward():void {
  $this->assertSame(['picking'=>501,'packing'=>500],IncentiveMath::split(1001));
  foreach([0,1,2,999,1001,FinancialMoney::MAX] as $n){$s=IncentiveMath::split($n);$this->assertSame($n,array_sum($s));$this->assertLessThanOrEqual(1,$s['picking']-$s['packing']);}
 }
 public function test_fee_off_rate_cap_half_up_and_exact_money_values():void {
  $p=new FinancialPolicy;$this->assertSame(0,$p->fee(['fee_enabled'=>false],11200));
  $policy=['fee_enabled'=>true,'rate_bps'=>100,'cap_centavos'=>null];$this->assertSame(0,$p->fee($policy,49));$this->assertSame(1,$p->fee($policy,50));$this->assertSame(112,$p->fee($policy,11200));
  $policy['cap_centavos']=75;$this->assertSame(75,$p->fee($policy,11200));$policy['cap_centavos']=0;$this->assertSame(0,$p->fee($policy,FinancialMoney::MAX));
  $this->assertSame(11200,FinancialMoney::parse('112.00'));$this->assertSame('PHP -0.01',FinancialMoney::format(-1));
 }
 public function test_csv_text_formulas_are_escaped_but_negative_money_stays_numeric():void {
  $csv=new \App\Services\Reports\ReportCsv;
  foreach(['=SUM(1,2)','+1','-1','@SUM(A1)',"\t=1","  =1","\u{FEFF}=1"] as $s)$this->assertSame("'".$s,$csv->cell($s));
  $this->assertSame('-1.01',$csv->cell(-101,'money'));$this->assertSame('Piñata',$csv->cell('Piñata'));$this->assertSame('0.01',$csv->cell(1,'money'));
 }
}
