import { useEffect, useState } from 'react';
import { getReportStores } from '../../services/api';
import SearchableRecordPicker from '../SearchableRecordPicker';

async function loadActiveStores({ q, page, signal }) {
  const result = await getReportStores({ q, page, status: 'active', signal });
  return { ...result.stores, data: result.stores.data.map(store => ({ id: store.store_id, label: store.store_name })) };
}

export function ActiveStorePicker({ selected, onSelect, label = 'Choose an active store' }) {
  return <SearchableRecordPicker label={label} selected={selected} onSelect={onSelect} load={loadActiveStores} emptyLabel="Choose a store" />;
}

export default function ReportStorePicker(props) {
  return props.activeOnly ? <ActiveRoleStorePicker {...props} /> : <ReportStoreFilter {...props} />;
}

function ActiveRoleStorePicker({ value, onChange, label }) {
  const [store, setStore] = useState(null);
  const selected = value ? store?.id === Number(value) ? store : { id: value, label: 'Store #' + value } : null;
  return <ActiveStorePicker label={label} selected={selected} onSelect={record => { setStore(record); onChange(String(record.id)); }} />;
}

function ReportStoreFilter({ value, onChange, activeOnly = false, label = 'Report store' }) {
  const [q, setQ] = useState(''), [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ key: '', data: null, error: '' }), [chosen, setChosen] = useState('');
  const key = q+':'+page+':'+revision+':'+activeOnly, loading = result.key !== key, records = loading ? null : result.data?.stores;
  useEffect(() => {
    let active = true; const controller = new AbortController();
    getReportStores({ q, page, status: activeOnly ? 'active' : undefined, signal: controller.signal }).then(data => {
      if (!Array.isArray(data.stores?.data)) throw new Error('Store options are unavailable.');
      if (active) setResult({ key, data, error: '' });
    }).catch(error => { if (active && error.name !== 'AbortError') setResult({ key, data: null, error: error.message }); });
    return () => { active = false; controller.abort(); };
  }, [q, page, revision, key, activeOnly]);
  return <div className="space-y-2 text-sm">
    <label>{label}<input aria-label="Find report store" type="search" maxLength={80} value={q} onChange={event => { setQ(event.target.value); setPage(1); }} className="mt-1 w-full rounded-lg border p-2.5" /></label>
    <select aria-label={label} required={activeOnly} value={value} disabled={loading} onChange={event => { setChosen(event.target.selectedOptions[0].textContent); onChange(event.target.value); }} className="w-full rounded-lg border bg-white p-2.5"><option value="">{activeOnly ? 'Choose an active store' : 'All authorized stores, separated'}</option>{value && !records?.data.some(store => String(store.store_id) === String(value)) && <option value={value}>{chosen || 'Store #'+value}</option>}{records?.data.map(store => <option key={store.store_id} value={store.store_id}>{store.store_name}</option>)}</select>
    {loading && <p role="status">Loading stores…</p>}{!loading && result.error && <p role="alert">{result.error} <button type="button" onClick={() => setRevision(v => v+1)}>Retry stores</button></p>}
    {records && <div className="flex flex-wrap gap-2 text-xs"><button type="button" disabled={page <= 1} onClick={() => setPage(p => p-1)}>Previous stores</button><span>Page {records.current_page} of {records.last_page}</span><button type="button" disabled={page >= records.last_page} onClick={() => setPage(p => p+1)}>Next stores</button></div>}
  </div>;
}
