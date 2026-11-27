<?php
namespace App\Services;
final class IncentiveMath {
 public static function split(int $amount):array {
  if($amount<0||$amount>FinancialMoney::MAX)throw new \InvalidArgumentException('Reward is outside the supported centavo range.');
  return ['picking'=>intdiv($amount+1,2),'packing'=>intdiv($amount,2)];
 }
}
