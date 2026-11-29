import { useState } from 'react';
import InventoryLayout from '../../components/inventory/layout/InventoryLayout';
import InventoryProductTable from '../../components/inventory/product-management/InventoryProductTable';
import InventoryPageHeader from '../../components/inventory/shared/InventoryPageHeader';
import InventorySearchSelect from '../../components/inventory/shared/InventorySearchSelect';
import ProductFormModal from '../../components/inventory/product-management/ProductFormModal';
import InventoryLoadState from '../../components/inventory/shared/InventoryLoadState';
import useStoreInventory from '../../hooks/useStoreInventory';
import { createStoreProduct, updateStoreProduct } from '../../services/api';

function ProductManagement() {
  const { store, inventory, loading, error, reload } = useStoreInventory();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [success, setSuccess] = useState('');

  const categories = [...new Set(inventory.map((item) => item.category).filter(Boolean))].sort();
  const filtered = inventory.filter((item) => {
    const text = [item.product_name, item.sku, item.barcode, item.category, item.size].join(' ').toLowerCase();
    return text.includes(search.toLowerCase()) && (!category || item.category === category) && (!status || item.status === status);
  });

  function openForm(product = null) {
    setEditing(product);
    setSuccess('');
    setFormOpen(true);
  }

  async function saveProduct(details) {
    const result = editing
      ? await updateStoreProduct(editing.store_inventory_id, details)
      : await createStoreProduct(details);
    setFormOpen(false);
    setEditing(null);
    setSuccess(result.message);
    reload();
  }

  return (
    <InventoryLayout activePage="Product Management">
      <InventoryPageHeader title="Product Management" description="Manage product details, selling prices and availability.">
        <button type="button" onClick={reload} className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm">Refresh</button>
        <button type="button" disabled={!store || loading || !!error} onClick={()=>openForm()} className="rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">+ Add New Product</button>
      </InventoryPageHeader>
      {success && <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{success}</p>}
      <InventoryLoadState loading={loading} error={error} onRetry={reload} />
      {!loading && !error && store && (
        <>
          <section aria-label="Product filters" className="mb-4 grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.6fr)_minmax(150px,1fr)_minmax(130px,1fr)_auto]">
            <input aria-label="Search store products" type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search product, SKU or barcode" className="min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm" />
            <InventorySearchSelect label="Product category" value={category} onChange={setCategory} options={categories.map(value=>({value,label:value}))} emptyLabel="All Categories" />
            <select aria-label="Offering status" value={status} onChange={e=>setStatus(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"><option value="">All Statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
            <button type="button" onClick={()=>{setSearch('');setCategory('');setStatus('');}} className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm">Clear</button>
          </section>
          <InventoryProductTable products={filtered} filterKey={JSON.stringify([search,category,status])} onEdit={openForm} />
        </>
      )}
      {formOpen && <ProductFormModal key={editing?.store_inventory_id ?? 'new'} product={editing} storeName={store?.store_name} onClose={() => setFormOpen(false)} onSave={saveProduct} />}
    </InventoryLayout>
  );
}

export default ProductManagement;
