import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, RefreshCw } from 'lucide-react';
import StoreLogo from '../../components/StoreLogo';
import StoreActionDialog from '../../components/admin/StoreActionDialog';
import StorePickupSettings from '../../components/admin/StorePickupSettings';
import RecordTable from '../../components/admin/RecordTable';
import RecordPager from '../../components/inventory/shared/RecordPager';
import useAdminStores from '../../hooks/useAdminStores';
import { createAdminStore, updateAdminStore, updateAdminStoreStatus } from '../../services/api';

export default function StoreManagement() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const { stores, summary, pagination, accountingMode, loading, error, errorStatus, reload } = useAdminStores({ q: search, status, page });
  const [action, setAction] = useState(null);
  const [success, setSuccess] = useState('');
  const [pickupStore, setPickupStore] = useState(null);
  function openAction(mode, store) {
    setSuccess('');
    setAction({ mode, store });
  }

  async function saveStore(details) {
    const result = action.mode === 'create'
      ? await createAdminStore(details)
      : action.mode === 'edit'
        ? await updateAdminStore(action.store.store_id, details)
        : await updateAdminStoreStatus(action.store.store_id, details.status);
    if (action.mode === 'create') { setSearch(''); setStatus('all'); setPage(1); }
    setSuccess(result.message || 'Store changes saved.');
    setAction(null);
    reload();
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold text-slate-900">Store Management</h1><p className="mt-1 text-sm text-slate-500">Register stores, update their details, and manage active status.</p></div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/staff" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium">Manage staff</Link>
          <button type="button" disabled={loading || Boolean(action)} onClick={() => { setSuccess(''); reload(); }} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium disabled:opacity-50"><RefreshCw size={16} /> Refresh</button>
          <button type="button" disabled={loading || Boolean(error) || Boolean(action)} onClick={() => openAction('create')} className="flex items-center gap-2 rounded-xl bg-[#0E5C2F] px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"><Plus size={16} /> Create Store</button>
        </div>
      </div>
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{success}</p>}
      {loading && <p role="status" className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading stores...</p>}
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p>{error}</p>{errorStatus === 401 ? <Link to="/login" className="mt-2 inline-block underline">Sign in again</Link> : <button type="button" onClick={reload} className="mt-2 font-semibold underline">Retry</button>}</div>}
      {!loading && !error && <>
        <div className="grid gap-4 sm:grid-cols-3">{[['Registered stores', summary.registered], ['Active stores', summary.active], ['Inactive stores', summary.inactive]].map(([label, count]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-800">{count}</p></div>)}</div>
        <p className="text-xs text-slate-500">Subscription status reflects the current {accountingMode === 'test' ? 'Test / Sandbox' : 'Actual'} accounting mode.</p>
        <section aria-label="Registered stores" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-3 border-b border-slate-100 p-5 sm:grid-cols-[minmax(180px,1fr)_180px_auto]">
            <input aria-label="Search stores" type="search" maxLength="80" placeholder="Search store name, address, or ID" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm" />
            <select aria-label="Filter store status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
            <button type="button" onClick={() => { setSearch(''); setStatus('all'); setPage(1); }} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm">Clear</button>
          </div>
          <RecordTable columns={['Store', 'Branch / location', 'Status', 'Actions']} caption="Store records" minWidth={600}>
                {stores.map((store) => <tr key={store.store_id} className="hover:bg-slate-50/70">
                  <td className="py-4 pr-4"><div className="flex items-center gap-3"><StoreLogo store={store} className="h-10 w-10" /><div className="min-w-0"><p className="max-w-64 break-words font-semibold">{store.store_name}</p><p className="mt-1 text-xs text-slate-400">Store #{store.store_id}</p></div></div></td>
                  <td className="max-w-72 break-words py-4 pr-4 text-slate-600">{store.address}<p className="mt-1 text-xs">{store.location_ready ? 'Map location confirmed' : 'Location needed for nearby discovery'}{store.is_demo ? ' · Demo store' : ''}</p></td>
                  <td className="py-4 pr-4"><span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${store.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{store.status === 'active' ? 'Active' : 'Inactive'}</span></td>
                  <td><div className="flex flex-wrap gap-2"><button type="button" onClick={() => setPickupStore(store)} className="rounded-lg border border-green-700 px-3 py-2 text-xs text-green-800">View details</button><button type="button" onClick={() => openAction('edit', store)} aria-label={`Edit ${store.store_name} (store ${store.store_id})`} className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold">Edit</button><button type="button" onClick={() => openAction('status', store)} aria-label={`${store.status === 'active' ? 'Deactivate' : 'Reactivate'} ${store.store_name} (store ${store.store_id})`} className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold">{store.status === 'active' ? 'Deactivate' : 'Reactivate'}</button></div></td>
                </tr>)}
                {stores.length === 0 && <tr><td colSpan={4} className="text-slate-600">{summary.registered === 0 ? 'No stores registered yet. Create the first store.' : 'No stores match your filters.'}</td></tr>}
          </RecordTable>
          <RecordPager meta={pagination} noun="stores" onChange={setPage} />
        </section>
      </>}
      {action && <StoreActionDialog action={action} onClose={() => setAction(null)} onSave={saveStore} />}
      {pickupStore && <StorePickupSettings store={pickupStore} onClose={function () { setPickupStore(null); }} />}
    </div>
  );
}
