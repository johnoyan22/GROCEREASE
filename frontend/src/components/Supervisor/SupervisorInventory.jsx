import { useState } from 'react';
import useStoreInventory from '../../hooks/useStoreInventory';
import InventoryPageHeader from '../inventory/shared/InventoryPageHeader';
import InventorySearchSelect from '../inventory/shared/InventorySearchSelect';
import InventoryProductTable from '../inventory/product-management/InventoryProductTable';
import InventoryLoadState from '../inventory/shared/InventoryLoadState';

export function SupervisorInventory() {
  const { store, inventory, loading, error, reload } = useStoreInventory();
  const [search, setSearch] = useState('');
  const [status,setStatus]=useState(''), [category,setCategory]=useState(''), [notice,setNotice]=useState('');
  const categories=[...new Set(inventory.map(item=>item.category))].filter(Boolean).sort();
  const filtered = inventory.filter((item) =>
    [item.product_name, item.sku, item.barcode, item.category, item.size]
      .join(' ').toLowerCase().includes(search.toLowerCase()) && (!status||item.status===status) && (!category||item.category===category)
  );

  return (
    <div>
      <InventoryPageHeader title="Store Products" description="Manage selling prices and reorder levels in product details." />
      {notice&&<p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
      <InventoryLoadState loading={loading} error={error} onRetry={reload} />
      {!loading && !error && store && (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(180px,1fr)_180px_150px_auto]">
            <input aria-label="Search store products" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search your store products..." className="flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm" />
            <InventorySearchSelect label="Product category" value={category} onChange={setCategory} emptyLabel="All categories" options={categories.map(name=>({value:name,label:name}))} />
            <select aria-label="Product status" value={status} onChange={e=>setStatus(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
            <button type="button" onClick={reload} className="rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm">Refresh</button>
          </div>
          <InventoryProductTable products={filtered} filterKey={[search,status,category].join(':')} supervisor onReload={message=>{setNotice(message);reload();}} />
        </>
      )}
    </div>
  );
}
