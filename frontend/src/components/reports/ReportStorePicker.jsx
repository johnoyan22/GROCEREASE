import { useEffect, useState } from 'react';
import { getReportStores } from '../../services/api';

export default function ReportStorePicker({ value, onChange }) {
  const [q, setQ] = useState(''), [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ key: '', data: null, error: '' }), [chosen, setChosen] = useState('');
  const key = q+':'+page+':'+revision, loading = result.key !== key, records = loading ? null : result.data?.stores;
  useEffect(() => {
    let active = true; const controller = new AbortController();
    getReportStores({ q, page, signal: controller.signal }).then(data => {
      if (!Array.isArray(data.stores?.data)) throw new Error('Store options are unavailable.');
      if (active) setResult({ key, data, error: '' });
    }).catch(error => { if (active && error.name !== 'AbortError') setResult({ key, data: null, error: error.message }); });
    return () => { active = false; controller.abort(); };
  }, [q, page, revision, key]);
  return <div className="space-y-2 text-sm">
    <label>Find store<input aria-label="Find report store" type="search" maxLength={80} value={q} onChange={event => { setQ(event.target.value); setPage(1); }} className="mt-1 w-full rounded-lg border p-2.5" /></label>
    <label>Store<select aria-label="Report store" value={value} disabled={loading} onChange={event => { setChosen(event.target.selectedOptions[0].textContent); onChange(event.target.value); }} className="mt-1 w-full rounded-lg border bg-white p-2.5"><option value="">All authorized stores, separated</option>{value && !records?.data.some(store => String(store.store_id) === String(value)) && <option value={value}>{chosen || 'Store #'+value}</option>}{records?.data.map(store => <option key={store.store_id} value={store.store_id}>{store.store_name}</option>)}</select></label>
    {loading && <p role="status">Loading stores…</p>}{!loading && result.error && <p role="alert">{result.error} <button type="button" onClick={() => setRevision(v => v+1)}>Retry stores</button></p>}
    {records && <div className="flex flex-wrap gap-2 text-xs"><button type="button" disabled={page <= 1} onClick={() => setPage(p => p-1)}>Previous stores</button><span>Page {records.current_page} of {records.last_page}</span><button type="button" disabled={page >= records.last_page} onClick={() => setPage(p => p+1)}>Next stores</button></div>}
  </div>;
}
