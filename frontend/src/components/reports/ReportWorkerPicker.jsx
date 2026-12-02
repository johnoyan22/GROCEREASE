import { useEffect, useState } from 'react';
import { getReportWorkers } from '../../services/api';

export default function ReportWorkerPicker({ role, store, mode, demo, value, onChange }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ key: '', data: null, error: '' });
  const key = JSON.stringify([role, store, mode, demo, search, page, revision]);
  const loading = Boolean(store) && result.key !== key;
  const records = loading ? null : result.data?.records;
  const error = loading ? '' : result.error;
  const [chosen, setChosen] = useState('');

  useEffect(() => {
    if (!store) return undefined;
    const controller = new AbortController();
    let active = true;
    getReportWorkers(role, store, { q: search, page, mode: demo ? undefined : mode, signal: controller.signal }).then(data => {
      if (!data.records || !Array.isArray(data.records.data)) throw new Error('Worker options are unavailable.');
      if (active) setResult({ key, data, error: '' });
    }).catch(failure => {
      if (active && failure.name !== 'AbortError') setResult({ key, data: null, error: failure.message });
    });
    return () => { active = false; controller.abort(); };
  }, [role, store, mode, demo, search, page, revision, key]);

  return <div className="space-y-2 text-sm">
    <label>Find worker<input type="search" maxLength="80" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} className="mt-1 w-full rounded-lg border p-2.5" /></label>
    <label>Worker<select aria-label="Report worker" value={value} disabled={!store || loading} onChange={event => { setChosen(event.target.selectedOptions[0].textContent); onChange(event.target.value); }} className="w-full rounded-lg border bg-white p-2.5">
      <option value="">All workers</option>
      {value && !records?.data.some(worker => String(worker.worker_id) === String(value)) && <option value={value}>{chosen || `Worker #${value}`}</option>}
      {records?.data.map(worker => <option key={worker.worker_id} value={worker.worker_id}>{worker.full_name} · {worker.work_type.replaceAll('_', ' ')}{worker.status === 'inactive' ? ' (inactive)' : ''}</option>)}
    </select></label>
    {!store && <p className="text-xs text-gray-600">Select a store to choose a worker.</p>}
    {loading && <p role="status">Loading workers...</p>}
    {error && <p role="alert" className="text-xs text-red-800">{error} <button type="button" onClick={() => setRevision(value => value + 1)} className="underline">Retry</button></p>}
    {records && <div className="flex flex-wrap gap-2 text-xs"><button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous workers</button><span>Page {records.current_page} of {records.last_page}</span><button type="button" disabled={page >= records.last_page} onClick={() => setPage(value => value + 1)}>Next workers</button></div>}
  </div>;
}
