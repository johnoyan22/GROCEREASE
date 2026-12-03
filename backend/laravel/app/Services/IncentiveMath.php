<?php
namespace App\Services;
final class IncentiveMath {
 public static function nextCredit(int $equivalentCentavos, int $credits, int $posted): int {
  // Round the cumulative total down to whole centavos and award the difference.
  // The remainder carries across days for this worker and rule, with no drift.
  $position = $posted % $credits;
  return intdiv(($position + 1) * $equivalentCentavos, $credits) - intdiv($position * $equivalentCentavos, $credits);
 }
 public static function split(int $amount):array {
  if($amount<0||$amount>FinancialMoney::MAX)throw new \InvalidArgumentException('Reward is outside the supported centavo range.');
  return ['picking'=>intdiv($amount+1,2),'packing'=>intdiv($amount,2)];
 }
}
