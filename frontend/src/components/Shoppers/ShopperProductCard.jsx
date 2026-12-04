import ProductImage from '../ProductImage';
import { maximumQuantity } from '../../services/cart';

const money = new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
export default function ShopperProductCard({ product, quantity, locked, onQuantity }) {
  const max = maximumQuantity(product), unavailable = max < 1;
  return <article className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-3 sm:p-4">
    <ProductImage product={product} className="mb-3 h-32 w-full sm:h-40" />
    <h2 className="line-clamp-2 text-sm font-semibold leading-5 text-gray-900" title={product.product_name}>{product.product_name}</h2>
    <p className="mt-1 text-xs text-gray-600">{[product.size,product.selling_unit && 'per '+product.selling_unit].filter(Boolean).join(' · ')}</p>
    <p className="my-2 break-words text-base font-bold text-green-800">{money.format(product.selling_price)}</p>
    {(quantity > 0 && unavailable || product.max_per_order != null) && <p className="text-xs text-gray-600">{quantity > 0 && unavailable ? 'Out of stock. ' : ''}{product.max_per_order != null && 'Limit per order: '+product.max_per_order}</p>}
    <details className="my-3 text-xs text-gray-600"><summary className="cursor-pointer font-semibold">View details</summary><ProductImage product={product} className="my-2 h-24 w-24 border" /><p>{product.product_name}</p><p>Category: {product.category}</p><p>SKU: {product.sku}</p><p>Barcode: {product.barcode || 'Not provided'}</p></details>
    {quantity > 0 ? <div className="mt-auto flex items-center justify-between gap-1 rounded-lg border border-green-700" aria-label={'Quantity for '+product.product_name}>
      <button type="button" aria-label={'Decrease quantity for '+product.product_name} disabled={locked} onClick={()=>onQuantity(product,quantity-1)} className="text-lg text-green-800">−</button><span aria-live="polite" className="font-semibold">{quantity}</span><button type="button" aria-label={'Increase quantity for '+product.product_name} disabled={locked || quantity>=max} onClick={()=>onQuantity(product,quantity+1)} className="text-lg text-green-800 disabled:opacity-40">+</button>
    </div> : <button type="button" disabled={locked || unavailable} onClick={()=>onQuantity(product,1)} className="mt-auto w-full rounded-lg bg-green-700 px-3 py-2.5 text-sm font-semibold text-white disabled:bg-gray-200 disabled:text-gray-600">{unavailable ? 'Out of stock' : 'Add to cart'}</button>}
  </article>;
}
