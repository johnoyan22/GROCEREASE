import StatusBadge from '../../StatusBadge';
import { useState } from 'react';
import ProductImage from '../../ProductImage';
import ProductDetailsModal from './ProductDetailsModal';
import RecordPager from '../shared/RecordPager';
import { recordPage } from '../../../services/inventory-records';
import { sellingUnits } from '../../../services/product-units';
import { stockStatus } from '../../../services/stock-status';
import { formatManilaDate } from '../../../services/dates';

const money=new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
function receivedDates(product) {
  if(Array.isArray(product.expiry_received_dates))return product.expiry_received_dates.map(date=>date ? formatManilaDate(date) : 'Unknown').join(', ') || (product.has_unknown_expiry?'Unknown':'—');
  return [...new Set((product.batches??[]).filter(batch=>batch.remaining_quantity>0&&batch.status==='active'&&(product.nearest_expiry?batch.expiry_date===product.nearest_expiry:!batch.expiry_date)).map(batch=>batch.received_date?formatManilaDate(batch.received_date):'Unknown'))].join(', ') || (product.hard_stock_qty>0?'Unknown':'—');
}

export default function InventoryProductTable({ products, filterKey, onEdit, onReceive, stock = false, supervisor = false, onReload }) {
  const [paging,setPaging]=useState({key:filterKey,page:1}), [details,setDetails]=useState(null);
  const meta=recordPage(products.length,paging.key===filterKey?paging.page:1);
  const cells=products.slice((meta.current_page-1)*meta.per_page,meta.current_page*meta.per_page);
  return <section aria-label={stock?'Stock records':'Product records'} className="min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white">
    <div className="overflow-x-auto"><table className="inventory-records w-full min-w-[880px] table-fixed text-left text-sm">
      <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600"><tr><th scope="col" className="w-[25%] px-4 py-3 font-semibold">Product / SKU</th>{(stock?['Physical Stock','Available Stock','Re-order Level','Date Received','Expiry','Stock status','Actions']:['Selling Price','Physical Stock','Available Stock','Category','Product status','Actions']).map(label=><th key={label} scope="col" className={'px-3 py-3 font-semibold '+(['Physical Stock','Available Stock','Re-order Level','Selling Price'].includes(label)?'text-right':'')}>{label}</th>)}</tr></thead>
      <tbody className="divide-y divide-gray-100">{cells.map(product=><tr key={product.store_inventory_id} className="align-top hover:bg-gray-50/60">
        <td className="px-4 py-3"><div className="flex min-w-0 items-start gap-3"><ProductImage product={product} className="h-10 w-10 shrink-0" /><div className="min-w-0"><p className="break-words font-semibold text-gray-900">{product.product_name}</p><p className="mt-1 text-xs text-gray-600">{product.size || 'Size unconfigured'}</p><p className="mt-1 break-all text-xs text-gray-500">{product.sku}</p></div></div></td>
        {!stock&&<td className="px-3 py-3 text-right tabular-nums">{money.format(product.selling_price)}</td>}
        <td className="px-3 py-3 text-right tabular-nums"><span className="font-semibold">{product.hard_stock_qty}</span><span className="mt-1 block text-xs text-gray-500">{sellingUnits(product,product.hard_stock_qty)}</span></td>
        <td className="px-3 py-3 text-right tabular-nums"><span className="font-semibold">{product.available_stock}</span><span className="mt-1 block text-xs text-gray-500">{sellingUnits(product,product.available_stock)}</span></td>
        {stock?<><td className="px-3 py-3 text-right tabular-nums">{product.low_stock_threshold ?? 'Not set'}</td><td className="px-3 py-3 text-xs">{receivedDates(product)}</td><td className="px-3 py-3 text-xs">{product.nearest_expiry ? formatManilaDate(product.nearest_expiry) : 'Not available'}{product.has_unknown_expiry&&<span className="mt-1 block text-amber-800">Unknown dates present</span>}{product.expired_quantity>0&&<span className="mt-1 block text-red-700">{product.expired_quantity} expired</span>}</td></>:<td className="break-words px-3 py-3 text-xs">{product.category}</td>}
        <td className="px-3 py-3"><StatusBadge status={stock ? stockStatus(product) : product.status} /></td>
        <td className="px-3 py-3"><div className="flex flex-col items-start gap-2">
          {onReceive && product.status === 'active' && <button type="button" onClick={()=>onReceive(product)} className="rounded-lg border border-green-700 px-2 py-2 text-xs font-semibold text-green-800">Add stock</button>}
          <button type="button" onClick={()=>setDetails(product)} className="rounded-lg border border-gray-300 px-2 py-2 text-xs font-semibold">{stock ? 'View batches' : 'View Details'}</button>
          {onEdit&&<button type="button" onClick={()=>onEdit(product)} className="rounded-lg border border-green-700 px-2 py-2 text-xs font-semibold text-green-800" aria-label={['Edit product',product.product_name,product.size].filter(Boolean).join(' ')}>Edit product</button>}
        </div></td>
      </tr>)}</tbody>
    </table></div>
    {!products.length&&<p className="p-6 text-sm text-gray-600">No matching store products.</p>}
    <RecordPager meta={meta} noun="products" onChange={page=>setPaging({key:filterKey,page})} />
    {details&&<ProductDetailsModal key={details.store_inventory_id} product={details} supervisor={supervisor} batchesOnly={stock} onClose={()=>setDetails(null)} onSaved={message=>{setDetails(null);onReload?.(message);}} />}
  </section>;
}
