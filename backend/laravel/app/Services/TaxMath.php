<?php
namespace App\Services;

final class TaxMath
{
 public const VAT_BPS=1200;
 public const CLASSES=['vatable','exempt','zero_rated','non_vat'];
 public static function retail(int $input,string $basis,string $class):int {
  if($input<0||$input>FinancialMoney::MAX||!in_array($basis,['inclusive','exclusive'],true)||!in_array($class,self::CLASSES,true))throw new \InvalidArgumentException('Invalid supported tax input.');
  $retail=$class==='vatable'&&$basis==='exclusive'?intdiv($input*112+50,100):$input;
  if($retail>FinancialMoney::MAX)throw new \InvalidArgumentException('Inclusive price exceeds supported centavos.');return $retail;
 }
 public static function line(int $gross,string $class):array {
  if($gross<0||$gross>FinancialMoney::MAX||!in_array($class,self::CLASSES,true))throw new \InvalidArgumentException('Invalid line tax classification or amount.');
  // Half up once per extended line, in integer centavos. Groups sum those accepted lines.
  $vat=$class==='vatable'?intdiv($gross*12+56,112):0;
  return ['gross_centavos'=>$gross,'taxable_base_centavos'=>$class==='vatable'?$gross-$vat:0,'vat_centavos'=>$vat,'exempt_centavos'=>$class==='exempt'?$gross:0,'zero_rated_centavos'=>$class==='zero_rated'?$gross:0,'non_vat_centavos'=>$class==='non_vat'?$gross:0];
 }
 public static function sum(array $lines):array {
  $sum=array_fill_keys(array_keys(self::line(0,'non_vat')),0);
  foreach($lines as $line)foreach($sum as $key=>$_)$sum[$key]=StockCost::add($sum[$key],$line[$key]);return $sum;
 }
 public static function compatible(string $registration,string $class):bool {return $registration==='vat_registered'?in_array($class,['vatable','exempt','zero_rated'],true):($registration==='non_vat'&&$class==='non_vat');}
}
