import { useState } from 'react';
import { Link } from 'react-router-dom';
import InventoryLayout from '../../components/inventory/layout/InventoryLayout';
import InventoryProductTable from '../../components/inventory/product-management/InventoryProductTable';
import InventoryPageHeader from '../../components/inventory/shared/InventoryPageHeader';
import InventorySearchSelect from '../../components/inventory/shared/InventorySearchSelect';
import StockReceiptModal from '../../components/inventory/stock-management/StockReceiptModal';
import InventoryLoadState from '../../components/inventory/shared/InventoryLoadState';
import useStoreInventory from '../../hooks/useStoreInventory';
import { stockStatus } from '../../services/stock-status';

function StockManagement() {
  const { store, inventory, loading, error, reload } = useStoreInventory();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [receiving, setReceiving] = useState(null);
  const [notice, setNotice] = useState('');
  const categories = [...new Set(inventory.map((item) => item.category).filter(Boolean))].sort();
  const filtered = inventory.filter((item) => {
    const text = [item.product_name, item.sku, item.barcode, item.size].join(' ').toLowerCase();
    return text.includes(search.toLowerCase()) && (!category || item.category === category) && (!status || stockStatus(item) === status);
  });

  return (
    <InventoryLayout activePage="Stock Management">
      <InventoryPageHeader title="Stock Management" description="View quantities and approved batches. Available stock excludes reservations, expired and on-hold batches.">
        <button type="button" onClick={reload} className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm">Refresh</button>
      </InventoryPageHeader>
      {notice && <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice} <Link to="/inventory/verifications?section=addition" className="font-semibold underline">View stock additions</Link></p>}
      <InventoryLoadState loading={loading} error={error} onRetry={reload} />
      {store && (
        <>
          <section aria-label="Stock filters" className="mb-4 grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.6fr)_minmax(150px,1fr)_minmax(130px,1fr)_auto]">
            <input aria-label="Search stock" type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search product, SKU or barcode" className="min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm" />
            <InventorySearchSelect label="Stock category" value={category} onChange={setCategory} options={categories.map(value=>({value,label:value}))} emptyLabel="All Categories" />
            <select aria-label="Stock status" value={status} onChange={e=>setStatus(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"><option value="">All stock statuses</option><option value="in_stock">In stock</option><option value="low_stock">Low stock</option><option value="out_of_stock">Out of stock</option></select>
            <button type="button" onClick={()=>{setSearch('');setCategory('');setStatus('');}} className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm">Clear</button>
          </section>
          <InventoryProductTable products={filtered} stock filterKey={JSON.stringify([search,category,status])} onReceive={setReceiving} />
        </>
      )}
      {receiving && <StockReceiptModal product={receiving} onClose={() => setReceiving(null)} onSaved={setNotice} />}
    </InventoryLayout>
  );
}

export default StockManagement;
