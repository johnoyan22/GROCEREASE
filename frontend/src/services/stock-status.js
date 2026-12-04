export function stockStatus(product) {
  const physical = Number(product.hard_stock_qty);
  if (physical === 0) return 'out_of_stock';
  return product.low_stock_threshold != null && physical <= Number(product.low_stock_threshold)
    ? 'low_stock'
    : 'in_stock';
}
