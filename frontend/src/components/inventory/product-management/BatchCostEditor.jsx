import { useEffect, useRef, useState } from 'react';
import { getBatchCost, updateBatchCost } from '../../../services/api';
import { createCheckoutKey } from '../../../services/checkout';
import { formatCentavos } from '../../../services/money';
import { phpInput } from '../../../services/financial';

const amount = value => value == null ? 'Unknown' : formatCentavos(value);

export default function BatchCostEditor({ batch, onSaved }) {
  const [open, setOpen] = useState(false), [cost, setCost] = useState(batch.unit_purchase_cost_centavos == null ? '' : phpInput(batch.unit_purchase_cost_centavos));
  const [reason, setReason] = useState(''), [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ key: '', data: null, error: '' }), [pending, setPending] = useState(false), [uncertain, setUncertain] = useState(false), [error, setError] = useState('');
  const submission = useRef(null), busy = useRef(false), key = open+':'+page+':'+revision;
  useEffect(() => {
    if (!open) return;
    let active = true; const controller = new AbortController();
    getBatchCost(batch.id, { page, signal: controller.signal }).then(data => {
      if (!data.batch || !Array.isArray(data.history?.data)) throw new Error('Cost history response is incomplete.');
      if (active) { setResult({ key, data, error: '' }); setCost(data.batch.unit_purchase_cost_centavos == null ? '' : phpInput(data.batch.unit_purchase_cost_centavos)); }
    }).catch(failure => { if (active && failure.name !== 'AbortError') setResult({ key, data: null, error: failure.message }); });
    return () => { active = false; controller.abort(); };
  }, [open, page, revision, key, batch.id]);
  const loading = result.key !== key, data = loading ? null : result.data;
  async function submit(event) {
    event.preventDefault(); if (busy.current || !data) return;
    busy.current = true; setPending(true); setError('');
    submission.current ??= { unit_purchase_cost: cost === '' ? null : cost, expected_cost_version: data.batch.cost_version, reason, operation_id: createCheckoutKey() };
    try { const response = await updateBatchCost(batch.id, submission.current); submission.current = null; setUncertain(false); setOpen(false); onSaved(response.message); }
    catch (failure) {
      setError(Object.values(failure.errors ?? {}).flat().join(' ') || failure.message);
      setUncertain(!failure.status || failure.status >= 500);
      if (failure.status && failure.status < 500) submission.current = null;
    } finally { busy.current = false; setPending(false); }
  }
  return <div className="mt-3 space-y-2">
    <button type="button" className="rounded border px-2 py-2 font-semibold text-green-800" disabled={pending || uncertain} onClick={() => setOpen(value => !value)}>{open ? 'Close cost history' : 'Record / Correct cost'}</button>
    {open && <div className="min-w-60 space-y-3">
      {loading && <p role="status">Loading cost history…</p>}
      {!loading && result.error && <p role="alert">{result.error} <button type="button" onClick={() => setRevision(value => value+1)}>Retry cost history</button></p>}
      {data && <><form onSubmit={submit} className="space-y-3"><p>Current v{data.batch.cost_version}: {amount(data.batch.unit_purchase_cost_centavos)}</p>
        <fieldset disabled={pending || uncertain} className="space-y-3">
          <label className="block">Unit purchase cost (PHP)<input aria-label={'Correct unit cost '+batch.id} type="text" inputMode="decimal" maxLength={11} value={cost} onChange={event => { setCost(event.target.value); submission.current = null; }} className="mt-1 w-full rounded border p-2" /></label>
          <p>Blank means unknown; 0.00 is a known zero. Changes apply to future handovers only.</p>
          <label className="block">Correction reason<textarea aria-label={'Cost correction reason '+batch.id} required minLength={3} maxLength={500} rows={2} value={reason} onChange={event => { setReason(event.target.value); submission.current = null; }} className="mt-1 w-full rounded border p-2" /></label>
        </fieldset>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {uncertain && <p>Outcome uncertain. Retry the same cost change before editing.</p>}
        <div className="flex flex-wrap gap-2"><button disabled={pending} className="rounded bg-green-700 p-2 text-white">{pending ? 'Saving…' : uncertain ? 'Retry same cost change' : 'Save batch cost'}</button>
          {!uncertain && <button disabled={pending} type="button" onClick={() => { setError(''); setRevision(value => value+1); }} className="rounded border p-2">Reload latest cost</button>}</div>
      </form><ul className="space-y-2">{data.history.data.map(change => <li key={change.version} className="border-t pt-2">v{change.version}: {amount(change.previous_cost_centavos)} → {amount(change.unit_purchase_cost_centavos)}<p className="whitespace-pre-wrap break-words">{change.reason}</p><p>User #{change.actor_id} · {change.created_at} UTC</p></li>)}</ul>
        {data.history.data.length === 0 && <p>No recorded cost changes.</p>}
        <div className="flex gap-2"><button type="button" disabled={page <= 1 || pending || uncertain} onClick={() => setPage(value => value-1)}>Previous costs</button><span>Page {data.history.current_page} of {data.history.last_page}</span><button type="button" disabled={page >= data.history.last_page || pending || uncertain} onClick={() => setPage(value => value+1)}>Next costs</button></div>
      </>}
    </div>}
  </div>;
}
