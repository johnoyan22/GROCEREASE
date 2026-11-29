import { useState } from 'react';
import SearchableChoice from './SearchableChoice';
import ShopperProductCard from './ShopperProductCard';

export default function ShopperBrowseProducts({ shopping, search, setSearch, onChooseStore }) {
  const { cart, catalog, changeQuantity, message, recovery, locked, refresh } = shopping;
  const [category,setCategory] = useState(''), [sort,setSort] = useState('name'), [limit,setLimit] = useState(24);
  const categories = [...new Set(catalog.products.map(p=>p.category).filter(Boolean))].sort();
  const products = catalog.products.filter(p => [p.product_name,p.category,p.sku,p.barcode,p.size].join(' ').toLowerCase().includes(search.toLowerCase()) && (!category || p.category===category)).sort((a,b)=>sort==='price_low'?Number(a.selling_price)-Number(b.selling_price):sort==='price_high'?Number(b.selling_price)-Number(a.selling_price):a.product_name.localeCompare(b.product_name));
  return <main className="min-w-0 space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Browse Products</h1><button type="button" disabled={catalog.loading} onClick={refresh} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">Refresh products</button></div>
    {search && <p className="flex flex-wrap items-center gap-2 text-sm">Results for <strong>{search}</strong><button type="button" onClick={()=>setSearch('')} className="text-green-800 underline">Clear search</button></p>}
    {shopping.storeId && <div className="grid items-start gap-3 sm:grid-cols-2"><SearchableChoice label="Product category" options={categories} value={category} onChange={value=>{setCategory(value);setLimit(24);}} /><label className="sr-only" htmlFor="product-sort">Product sort order</label><select id="product-sort" aria-label="Product sort order" value={sort} onChange={e=>setSort(e.target.value)} className="w-full rounded-lg border border-gray-300 bg-white p-3 text-sm"><option value="name">Name</option><option value="price_low">Price: low to high</option><option value="price_high">Price: high to low</option></select></div>}
    {catalog.loading && <p role="status" className="rounded-xl bg-white p-5 text-sm">Loading store products...</p>}
    {catalog.error && <p role="alert" className="rounded-xl border border-red-200 bg-white p-4 text-sm text-red-700">{catalog.error}</p>}
    {recovery.loading && <p role="status" className="text-sm">Checking previous checkout...</p>}
    {(message || recovery.error) && <p role="alert" className="rounded-xl border border-amber-200 p-4 text-sm text-amber-900">{message || recovery.error}</p>}
    {!shopping.storeId && <div className="rounded-xl border border-gray-200 bg-white p-5 text-sm"><p>Choose a store to browse its products.</p><button type="button" onClick={onChooseStore} className="mt-3 rounded-lg bg-green-700 px-4 py-2 font-semibold text-white">Browse stores</button></div>}
    {!catalog.loading && catalog.store && <><p className="text-xs text-gray-600">{products.length} products{category ? ' in '+category : ''}</p>
      <section aria-label="Store products" className="grid min-w-0 grid-cols-1 gap-3 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">{products.slice(0,limit).map(product=><ShopperProductCard key={product.store_inventory_id} product={product} quantity={cart.items.find(i=>i.store_inventory_id===product.store_inventory_id)?.quantity ?? 0} locked={locked || Boolean(catalog.error)} onQuantity={changeQuantity} />)}</section>
      {products.length===0 && <p className="rounded-xl border border-gray-200 bg-white p-5 text-sm">No matching active products in this store.</p>}
      {products.length>limit && <button type="button" onClick={()=>setLimit(n=>n+24)} className="rounded-lg border border-green-700 bg-white px-4 py-3 text-sm text-green-800">Load more products</button>}
      <p className="text-xs text-gray-600">Showing {Math.min(products.length,limit)} of {products.length} products</p>
    </>}
  </main>;
}
