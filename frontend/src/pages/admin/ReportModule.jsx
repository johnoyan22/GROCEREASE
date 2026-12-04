import { useEffect, useId, useRef, useState } from 'react';
import RecordTable from '../../components/admin/RecordTable';
import RecordPager from '../../components/inventory/shared/RecordPager';
import RecordsSkeleton from '../../components/RecordsSkeleton';
import ReportsWorkspace from '../../components/reports/ReportsWorkspace';
import StatusBadge from '../../components/StatusBadge';
import useAdminStores from '../../hooks/useAdminStores';

const action = 'min-h-11 rounded-lg border border-green-700 bg-white px-3 py-2 text-sm font-semibold text-green-800 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-700';

function ReportDialog({ scope, onClose }) {
  const ref = useRef(null);
  const title = useId();
  useEffect(() => {
    const element = ref.current;
    const trigger = document.activeElement;
    element.showModal();
    return () => { element.close(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); };
  }, []);

  return <dialog ref={ref} aria-labelledby={title} onCancel={event => { event.preventDefault(); onClose(); }}
    className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-5xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 shadow-xl backdrop:bg-black/40 sm:p-6">
    <header className="mb-4 flex items-start justify-between gap-4">
      <div className="min-w-0"><h2 id={title} className="text-lg font-bold">{scope.storeId ? 'Generate Report' : 'General Reports'}</h2>
        {scope.storeId && <p className="mt-1 break-words text-sm text-gray-700">{scope.storeName}</p>}</div>
      <button type="button" onClick={onClose} className={action}>Close</button>
    </header>
    <ReportsWorkspace role="admin" adminScope={scope} />
  </dialog>;
}

export default function ReportModule() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [scope, setScope] = useState(null);
  const { stores, pagination, loading, error, reload } = useAdminStores({ q: search, page });

  return <div className="mx-auto max-w-7xl space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Reports</h1>
      <button type="button" onClick={() => setScope({})} className={action}>General Reports</button>
    </header>
    <section aria-labelledby="report-stores-title" className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-gray-100 p-4">
        <h2 id="report-stores-title" className="font-semibold">Registered Supermarkets</h2>
        <label className="w-full text-sm sm:max-w-xs">Search supermarkets<input type="search" value={search} maxLength={80}
          onChange={event => { setSearch(event.target.value); setPage(1); }} className="mt-1 w-full rounded-lg border border-gray-300 p-2.5" /></label>
      </div>
      {loading && <RecordsSkeleton label="Loading supermarkets..." />}
      {error && <p role="alert" className="p-4 text-sm text-red-700">{error} <button type="button" onClick={reload} className="underline">Retry</button></p>}
      {pagination && <>
        <RecordTable columns={['Store', 'Branch / location', 'Status', 'Actions']} caption="Registered supermarkets" minWidth={580}>
          {stores.map(store => <tr key={store.store_id}>
            <td><p className="max-w-64 break-words font-semibold">{store.store_name}</p><p className="text-xs text-slate-500">Store #{store.store_id}</p></td>
            <td className="max-w-72 break-words">{store.address}</td>
            <td><StatusBadge status={store.status} /></td>
            <td><button type="button" aria-label={`Generate Report for ${store.store_name} (store ${store.store_id})`}
              onClick={() => setScope({ storeId: store.store_id, storeName: store.store_name })} className={action}>Generate Report</button></td>
          </tr>)}
          {stores.length === 0 && <tr><td colSpan={4}>No supermarkets match your search.</td></tr>}
        </RecordTable>
        <RecordPager meta={pagination} noun="supermarkets" onChange={setPage} />
      </>}
    </section>
    {scope && <ReportDialog scope={scope} onClose={() => setScope(null)} />}
  </div>;
}
