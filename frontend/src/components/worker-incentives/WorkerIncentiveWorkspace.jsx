import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import useIncentiveResource from '../../hooks/useIncentiveResource';
import useModalFocus from '../../hooks/useModalFocus';
import { downloadReportPdf, generateReport, getIncentiveResource, postWorkerIncentive } from '../../services/api';
import { createCheckoutKey } from '../../services/checkout';
import { phpInput } from '../../services/financial';
import { formatCentavos as money } from '../../services/money';
import { creditLabel, incentivePayload, incentiveStatus, workerRole } from '../../services/worker-incentives';

const field = 'mt-1 w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm';
const button = 'min-h-11 rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50';
const primary = 'min-h-11 rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
const at = value => value ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(new Date(value.includes('T') ? value : value.replace(' ', 'T')+'Z')) : '—';
const todayPH = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const titles = { plan: 'Create inactive plan', rules: 'Save allocation rules', allocate: 'Allocate approved funding', return_unused: 'Return unused capacity', payment: 'Record payment already made', correct_payment: 'Correct / review payment record' };

function Pages({ records, onPage, disabled = false }) {
  return records && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"><span>{records.total} records · Page {records.current_page} of {records.last_page}</span><div className="flex gap-2"><button className={button} type="button" disabled={disabled || records.current_page <= 1} onClick={() => onPage(records.current_page - 1)}>Previous</button><button className={button} type="button" disabled={disabled || records.current_page >= records.last_page} onClick={() => onPage(records.current_page + 1)}>Next</button></div></div>;
}
function State({ result, retry }) {
  return result.loading ? <p role="status" className="py-6 text-sm">Loading incentive records…</p> : result.error ? <p role="alert" className="py-4 text-sm text-red-700">{result.error} <button type="button" className="underline" onClick={retry}>Retry</button></p> : null;
}
function Table({ columns, rows, render }) {
  return rows.length ? <div className="max-w-full overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-gray-300"><tr>{columns.map(c => <th className="px-3 py-3 font-semibold" key={c} scope="col">{c}</th>)}</tr></thead><tbody className="divide-y divide-gray-200">{rows.map(render)}</tbody></table></div> : <p className="py-8 text-sm text-gray-600">No matching incentive records. Rewards appear only for newly funded, eligible orders.</p>;
}
function Dialog({ title, blocked = false, close, children }) {
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; const previous = document.activeElement; el.showModal(); return () => { el.close(); if (previous?.isConnected) previous.focus(); }; }, []);
  useModalFocus(ref, () => { if (!blocked) close(); });
  return <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); if (!blocked) close(); }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 backdrop:bg-black/40 sm:p-6"><header className="mb-5 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{title}</h2><button type="button" disabled={blocked} aria-label="Close dialog" className={button} onClick={close}>Close</button></header>{children}</dialog>;
}
function StoreSearch({ selected, label, choose }) {
  const [q, setQ] = useState(''), [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const result = useIncentiveResource('/admin/worker-incentives/options', { q, page }, revision);
  const records = result.data?.stores;
  return <section aria-label="Select incentive store" className="rounded-xl border border-gray-200 bg-white p-4"><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Find store<input type="search" maxLength={80} value={q} onChange={e => { setQ(e.target.value); setPage(1); }} className={field} /></label><label className="text-sm">Store<select aria-label="Store" value={selected} onChange={e => choose(e.target.value)} className={field} disabled={result.loading}><option value="">Select a store</option>{selected && !records?.data.some(s => String(s.store_id) === selected) && <option value={selected}>{label || 'Selected store #'+selected}</option>}{records?.data.map(s => <option key={s.store_id} value={s.store_id}>{s.store_name}{s.status === 'inactive' ? ' (inactive)' : ''}</option>)}</select></label></div><State result={result} retry={() => setRevision(v => v + 1)} /><Pages records={records} onPage={setPage} disabled={result.loading} /></section>;
}
function WorkerChooser({ base, mode, value, onChange }) {
  const [q, setQ] = useState(''), [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const result = useIncentiveResource(base, { mode, section: 'workers', q, page }, revision);
  const records = result.data?.records;
  return <div className="space-y-2"><label className="block text-sm">Find worker<input type="search" maxLength={80} value={q} onChange={e => { setQ(e.target.value); setPage(1); }} className={field} /></label><label className="block text-sm">Worker<select aria-label="Worker" value={value} className={field} onChange={e => onChange(e.target.value)} disabled={result.loading}><option value="">All / select worker</option>{value && !records?.data.some(w => String(w.worker_id) === String(value)) && <option value={value}>Worker #{value}</option>}{records?.data.map(w => <option key={w.worker_id} value={w.worker_id}>{w.full_name} · {workerRole(w.work_type)}{w.status === 'inactive' ? ' (inactive)' : ''}</option>)}</select></label><State result={result} retry={() => setRevision(v => v + 1)} /><Pages records={records} onPage={setPage} disabled={result.loading} /></div>;
}
function UnpaidEntries({ base, mode, worker, selected, change }) {
  const [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const result = useIncentiveResource(worker ? base+'/workers/'+worker : null, { mode, page, settlement: 'unpaid' }, revision);
  return worker ? <section className="space-y-3 rounded-lg border border-gray-200 p-3"><h3 className="font-semibold">Select unpaid earnings</h3><State result={result} retry={() => setRevision(v => v + 1)} />{result.data?.records.data.map(e => <label key={e.id} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={Boolean(selected[e.id])} onChange={event => change(e, event.target.checked)} />{e.order_reference} · {workerRole(e.role)} · {creditLabel(e.credit_units)} credit · {money(e.amount_centavos)}</label>)}{result.data?.records.data.length === 0 && <p className="text-sm">No unpaid earnings for this worker.</p>}<Pages records={result.data?.records} onPage={setPage} /></section> : null;
}

function ActionForm({ action, seed, store, mode, base, close, saved, today }) {
  const [form, setForm] = useState({ ...seed, reason: '', name: seed.name ?? '', rate: seed.latest_rate_centavos !== undefined ? phpInput(seed.latest_rate_centavos) : '',
    effective_on: today, expected_version: seed.version, amount: '', worker_id: '', earning_ids: [], paid_on: today, method: 'cash', reference: '', already_paid: false,
    kind: 'review_external_payment', confirm_no_payment_made: false });
  const [selected, setSelected] = useState({}), [pending, setPending] = useState(false), [uncertain, setUncertain] = useState(false), [error, setError] = useState('');
  const busy = useRef(false), key = useRef(null);
  function change(name, value) { if (pending || uncertain) return; key.current = null; setError(''); setForm(current => ({ ...current, [name]: value })); }
  function select(entry, checked) {
    if (pending || uncertain) return;
    const next = { ...selected }; if (checked) next[entry.id] = entry; else delete next[entry.id];
    setSelected(next); change('earning_ids', Object.keys(next));
  }
  async function submit(event) {
    event.preventDefault(); if (busy.current) return;
    busy.current = true; setPending(true); setError('');
    try {
      key.current ??= createCheckoutKey();
      const result = await postWorkerIncentive(store, action, incentivePayload(action, form, mode, key.current));
      setUncertain(false); saved(result.result);
    } catch (failure) { setUncertain(!failure.status || failure.status >= 500); setError(Object.values(failure.errors ?? {}).flat().join(' ') || failure.message); }
    finally { busy.current = false; setPending(false); }
  }
  const input = (name, label, type = 'text', extra = {}) => <label className="block text-sm">{label}<input required type={type} value={form[name] ?? ''} onChange={e => change(name, e.target.value)} className={field} {...extra} /></label>;
  return <Dialog title={titles[action]} blocked={pending || uncertain} close={close}><form onSubmit={submit} className="space-y-4"><p className="text-sm font-semibold">{mode === 'test' ? 'TEST / SANDBOX' : 'Actual'} records</p>
    <fieldset disabled={pending || uncertain} className="space-y-4">
      {action === 'plan' && input('name', 'Plan name', 'text', { maxLength: 100 })}
      {['plan', 'rules'].includes(action) && <>{input('rate', 'Incentive per full order credit (PHP)', 'text', { inputMode: 'decimal', maxLength: 11 })}{input('effective_on', 'Rate effective date', 'date', { min: today })}{action === 'rules' && <label className="block text-sm">Status<select value={form.status} onChange={e => change('status', e.target.value)} className={field}>{['inactive', 'active', 'closed'].map(status => <option key={status} value={status}>{incentiveStatus(status)}</option>)}</select></label>}<p className="text-xs text-gray-600">New plans start inactive. Status changes apply now; future rates apply from their effective date. Existing commitments keep their saved rate.</p></>}
      {['allocate', 'return_unused'].includes(action) && <><p className="text-sm">{seed.name} · Uncommitted capacity: {money(seed.capacity_centavos)}</p>{input('amount', 'Amount (PHP)', 'text', { inputMode: 'decimal', maxLength: 11 })}<p className="text-xs text-gray-600">{action === 'allocate' ? 'Reserves verified available funding from Financial Setup.' : 'Only unused capacity can return to available funding. Earned and committed amounts stay protected.'}</p></>}
      {action === 'payment' && <><p className="text-sm">Record an external payment already made. GrocerEase does not send money.</p><WorkerChooser base={base} mode={mode} value={form.worker_id} onChange={value => { change('worker_id', value); change('earning_ids', []); setSelected({}); }} /><UnpaidEntries key={form.worker_id} base={base} mode={mode} worker={form.worker_id} selected={selected} change={select} /><p className="font-semibold">{Object.keys(selected).length} selected · {money(Object.values(selected).reduce((sum,e) => sum + Number(e.amount_centavos), 0))}</p>{input('paid_on', 'External payment date', 'date', { max: today })}<label className="block text-sm">Offline method<select className={field} value={form.method} onChange={e => change('method', e.target.value)}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="other">Other offline method</option></select></label>{input('reference', 'Private payment reference', 'text', { minLength: 3, maxLength: 300 })}<label className="flex items-start gap-3 text-sm"><input required type="checkbox" checked={form.already_paid} onChange={e => change('already_paid', e.target.checked)} />I confirm this payment was already made outside GrocerEase.</label></>}
      {action === 'correct_payment' && <><label className="block text-sm">Correction / review<select value={form.kind} onChange={e => change('kind', e.target.value)} className={field}><option value="review_external_payment">Flag an external payment for review</option><option value="record_error_no_payment">Correct a mistaken record: no payment was made</option></select></label>{form.kind === 'record_error_no_payment' && <label className="flex gap-3 text-sm"><input required type="checkbox" checked={form.confirm_no_payment_made} onChange={e => change('confirm_no_payment_made', e.target.checked)} />No external payment was made. This corrects the record and is not recovery of money already paid.</label>}</>}
      <label className="block text-sm">Reason<textarea required minLength={3} maxLength={500} rows={3} value={form.reason} onChange={e => change('reason', e.target.value)} className={field} /></label>
    </fieldset>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{uncertain && <p className="text-sm">The result is uncertain. Retry this same request before changing details.</p>}
    <button disabled={pending || (action === 'payment' && form.earning_ids.length === 0)} className={primary}>{pending ? 'Saving…' : uncertain ? 'Retry same request' : titles[action]}</button>
  </form></Dialog>;
}

function Details({ base, mode, detail, role, close, edit }) {
  const [page, setPage] = useState(1), [revision, setRevision] = useState(0), [privateEvidence, setPrivateEvidence] = useState(null), [evidenceError, setEvidenceError] = useState('');
  const [evidencePending, setEvidencePending] = useState(false);
  const path = detail.type === 'worker' ? base+'/workers/'+detail.id : detail.type === 'plan' ? base+'/plans/'+detail.id : base+'/records/'+detail.type+'/'+detail.id;
  const result = useIncentiveResource(path, { mode, page }, revision); const data = result.data;
  async function evidence() {
    if (evidencePending) return; setEvidencePending(true); setEvidenceError('');
    try { const response = await getIncentiveResource(base+'/payments/'+detail.id+'/evidence', { mode }); setPrivateEvidence(response); }
    catch (failure) { setEvidenceError(failure.message); } finally { setEvidencePending(false); }
  }
  return <Dialog title={detail.type === 'worker' ? 'Worker incentive details' : detail.type === 'plan' ? 'Rule version history' : 'Incentive record details'} close={close}>
    <State result={result} retry={() => setRevision(v => v + 1)} />
    {data && <div className="space-y-4"><p className="text-sm font-semibold">{mode === 'test' ? 'TEST / SANDBOX' : 'Actual'} records</p>
      {data.worker && <><h3 className="font-semibold">{data.worker.full_name} · {workerRole(data.worker.work_type)}{data.worker.status === 'inactive' ? ' (inactive)' : ''}</h3><p className="text-sm">Period earned {money(data.worker.earned_centavos)} · Current unpaid {money(data.worker.unpaid_centavos)} · Current net paid {money(data.worker.paid_centavos)}</p></>}
      {data.plan && <p className="font-semibold">{data.plan.name} · {incentiveStatus(data.plan.status)}</p>}
      {data.record && <><p className="font-semibold">{data.record.order_id ? 'Order #'+data.record.order_id : 'Payment record #'+data.record.id} · {incentiveStatus(data.record.status)}</p><p>{money(data.record.amount_centavos)}{data.record.worker_name ? ' · '+data.record.worker_name : ''}</p></>}
      {data.reason && <p className="text-sm">{data.reason}</p>}
      {data.contributions?.map(c => <p key={c.role} className="text-sm">{workerRole(c.role)}: {c.worker_name} · {at(c.verified_at)}</p>)}
      {data.events?.map((e,i) => <p key={i} className="text-xs text-gray-600">{incentiveStatus(e.event)} · {at(e.created_at)} · {e.reason}</p>)}
      {data.records && <><Table columns={detail.type === 'plan' ? ['Version', 'Rate / credit', 'Effective', 'Status', 'Reason'] : ['Order', 'Role', 'Credits', 'Amount', 'Status / date']} rows={data.records.data} render={r => <tr key={r.id ?? r.order_id+':'+r.role}>
        {detail.type === 'plan' ? <><td className="p-3">v{r.version}</td><td className="p-3">{money(r.rate_centavos)}</td><td className="p-3">{r.effective_on}</td><td className="p-3">{incentiveStatus(r.status)}</td><td className="p-3">{r.reason}</td></> : <><td className="p-3">{r.order_reference || 'Order #'+r.order_id}{r.rule_version && <p className="text-xs">Rule v{r.rule_version}</p>}</td><td className="p-3">{workerRole(r.role)}</td><td className="p-3">{creditLabel(r.credit_units)}</td><td className="p-3">{money(r.amount_centavos)}</td><td className="p-3">{r.payment_id || r.active_earning_id ? 'Payment recorded' : 'Earned / unpaid'}{r.earned_at && <p className="text-xs">{at(r.earned_at)}</p>}</td></>}
      </tr>} /><Pages records={data.records} onPage={setPage} /></>}
      {role === 'admin' && detail.type === 'payment' && <div className="space-y-3"><button type="button" className={button} disabled={evidencePending} onClick={evidence}>View private payment reference</button>{evidenceError && <p role="alert" className="text-sm text-red-700">{evidenceError}</p>}{privateEvidence && <div className="break-words rounded-lg border border-gray-200 p-3 text-sm"><p>{privateEvidence.reference}</p><p>{privateEvidence.reason}</p></div>}<div><button type="button" className={button} disabled={Boolean(data.correction)} onClick={() => edit({ action: 'correct_payment', seed: { id: Number(detail.id) } })}>Correct / review record</button></div></div>}
    </div>}
  </Dialog>;
}

export default function WorkerIncentiveWorkspace({ role }) {
  const admin = role === 'admin'; const [params, setParams] = useSearchParams();
  const store = admin && /^\d+$/.test(params.get('store') ?? '') ? params.get('store') : '';
  const mode = params.get('mode') === 'actual' ? 'actual' : 'test';
  const tab = params.get('tab') === 'records' ? 'records' : admin ? 'plans' : 'workers';
  const base = admin ? (store ? '/admin/worker-incentives/stores/'+store : null) : '/supervisor/worker-incentives';
  const [filters, setFilters] = useState(() => ({ q: '', page: 1, from: todayPH().slice(0,8)+'01', until: todayPH(), worker_id: '', worker_status: 'all', settlement: 'all', type: 'all', status: 'all' }));
  const [revision, setRevision] = useState(0), [form, setForm] = useState(null), [notice, setNotice] = useState(''), [exporting, setExporting] = useState(false), [exportError, setExportError] = useState('');
  const query = tab === 'plans' ? { mode, section: tab, q: filters.q, page: filters.page } : { mode, section: tab, ...filters };
  const result = useIncentiveResource(base, query, revision); const data = result.data;
  const malformed = data && !Array.isArray(data.records?.data); const view = malformed ? { ...result, error: 'The incentive response is incomplete. Please retry.' } : result;
  let detail = null;
  if (/^\d+$/.test(params.get('worker') ?? '')) detail = { type: 'worker', id: params.get('worker') };
  if (admin && /^\d+$/.test(params.get('plan') ?? '')) detail = { type: 'plan', id: params.get('plan') };
  if (['commitment', 'earning', 'payment'].includes(params.get('record_type')) && /^\d+$/.test(params.get('record') ?? '')) detail = { type: params.get('record_type'), id: params.get('record') };
  function scope(values, replace = false) {
    const next = new URLSearchParams(params); ['worker','record','record_type','plan'].forEach(k => next.delete(k));
    for (const [key, value] of Object.entries(values)) value ? next.set(key, value) : next.delete(key);
    setParams(next, { replace }); setForm(null); setNotice(''); setFilters(current => ({ ...current, page: 1, q: '', worker_id: '', status: 'all' }));
  }
  function change(name, value) { setFilters(current => ({ ...current, [name]: value, page: name === 'page' ? value : 1 })); setExportError(''); }
  function open(type, id) { const next = new URLSearchParams(params); ['worker','record','record_type','plan'].forEach(k => next.delete(k)); if (type === 'worker' || type === 'plan') next.set(type, id); else { next.set('record_type', type); next.set('record', id); } setParams(next); }
  function closeDetail() { const next = new URLSearchParams(params); ['worker','record','record_type','plan'].forEach(k => next.delete(k)); setParams(next, { replace: true }); }
  function edit(value) { closeDetail(); setForm(value); }
  async function exportPdf() {
    if (exporting) return; setExporting(true); setExportError('');
    try {
      const response = await generateReport({ type: 'worker_incentives', mode, from: filters.from, until: filters.until,
        ...(admin ? { store_id: Number(store) } : {}), ...(filters.worker_id ? { worker_id: Number(filters.worker_id) } : {}), ...(tab === 'workers' ? { search: filters.q, worker_status: filters.worker_status, settlement: filters.settlement } : {}) });
      const pdf = await downloadReportPdf(response.report.id); const url = URL.createObjectURL(pdf.blob); const link = document.createElement('a'); link.href = url; link.download = pdf.filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) { setExportError(failure.message); } finally { setExporting(false); }
  }
  const rows = data?.records?.data ?? [];
  return <main className="mx-auto min-w-0 max-w-7xl space-y-5">
    <header><h1 className="text-2xl font-bold">Worker Tip Incentive Management</h1><p className="mt-2 text-sm text-gray-600">GrocerEase-funded incentives for verified completed orders. Shopper tips are not collected.</p></header>
    {admin && <StoreSearch selected={store} label={data?.store.store_name} choose={value => scope({ store: value })} />}
    <div className="flex flex-wrap items-end justify-between gap-3"><p className="font-semibold">{data?.store.store_name ?? (admin ? 'Choose a store' : 'Your assigned store')}</p><label className="text-sm">Record mode<select aria-label="Record mode" value={mode} onChange={e => scope({ mode: e.target.value })} className={field}><option value="test">TEST / SANDBOX</option><option value="actual">Actual</option></select></label></div>
    <nav aria-label="Incentive sections" className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">{[[admin ? 'plans' : 'workers', admin ? 'Allocation Rules' : 'Earned Incentives'], ['records','Incentive Records']].map(([key,label]) => <button type="button" key={key} aria-current={tab === key ? 'page' : undefined} className={tab === key ? primary : button} onClick={() => scope({ tab: key })}>{label}</button>)}</nav>
    {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
    {base && <>
      <div className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4"><label className="text-sm">{tab === 'plans' ? 'Search plans' : tab === 'workers' ? 'Search workers' : 'Search worker / order'}<input type="search" maxLength={80} value={filters.q} onChange={e => change('q', e.target.value)} className={field} /></label>{tab !== 'plans' && <><label className="text-sm">From<input type="date" value={filters.from} onChange={e => change('from', e.target.value)} className={field} /></label><label className="text-sm">Until<input type="date" min={filters.from} value={filters.until} onChange={e => change('until', e.target.value)} className={field} /></label></>}<div className="flex items-end"><button type="button" className={button} onClick={() => setRevision(v => v + 1)}>Refresh</button></div>
        {tab === 'records' && <><WorkerChooser base={base} mode={mode} value={filters.worker_id} onChange={value => change('worker_id', value)} /><label className="text-sm">Record type<select className={field} value={filters.type} onChange={e => change('type', e.target.value)}>{[['all','All records'],['commitment','Commitments'],['earning','Earnings'],['payment','Recorded payments']].map(([v,label]) => <option key={v} value={v}>{label}</option>)}</select></label><label className="text-sm">Record status<select className={field} value={filters.status} onChange={e => change('status', e.target.value)}>{['all','not_included','committed','earned','earned_unpaid','earned_paid','payment_recorded','released','requires_review','corrected'].map(v => <option key={v} value={v}>{v === 'all' ? 'All statuses' : incentiveStatus(v)}</option>)}</select></label></>}
        {tab === 'workers' && <><label className="text-sm">Worker status<select className={field} value={filters.worker_status} onChange={e => change('worker_status', e.target.value)}>{['all','active','inactive'].map(v => <option key={v} value={v}>{v === 'all' ? 'All workers' : v}</option>)}</select></label><label className="text-sm">Settlement<select className={field} value={filters.settlement} onChange={e => change('settlement', e.target.value)}><option value="all">All balances</option><option value="unpaid">Has unpaid earnings</option><option value="paid">Has recorded payments</option></select></label></>}
      </div>
      {admin && tab === 'plans' && <div className="space-y-3"><button type="button" className={primary} onClick={() => setForm({ action: 'plan', seed: {} })}>+ Create inactive plan</button><p className="text-sm">One combined worker earns one full credit; separate picker and packer receive half each. Picking receives any odd centavo.</p><Link to="/admin/financial" className="text-sm text-green-800 underline">Manage approved funding in Financial Setup</Link></div>}
      {data?.budget && !view.error && <p className="text-sm">Available funding {money(data.budget.available_centavos)} · Reserved {money(data.budget.reserved_centavos)} · Net recorded disbursements {money(data.budget.disbursed_centavos)} · Net approved funding {money(data.budget.net_funded_centavos)}</p>}
      {data?.summary && !view.error && <div className="flex flex-wrap gap-x-6 gap-y-2 border-y border-gray-200 py-3 text-sm"><span>Period earned: <strong>{money(data.summary.earned_centavos)}</strong></span><span>Current unpaid: <strong>{money(data.summary.unpaid_centavos)}</strong></span><span>Current net paid: <strong>{money(data.summary.paid_centavos)}</strong></span></div>}
      {tab !== 'plans' && <div className="flex flex-wrap gap-3">{admin && <button type="button" className={primary} onClick={() => setForm({ action: 'payment', seed: {} })}>Record payment already made</button>}<button type="button" className={button} disabled={exporting || view.loading || !data || !filters.from || !filters.until} onClick={exportPdf}>{exporting ? 'Generating…' : 'Worker summary PDF'}</button><p className="self-center text-xs text-gray-600">Summary uses the selected worker and dates. History type/status filters apply to the records table.</p></div>}
      {exportError && <p role="alert" className="text-sm text-red-700">{exportError}</p>}<State result={view} retry={() => setRevision(v => v + 1)} />
      {!view.loading && !view.error && data && <section className="min-w-0 rounded-xl border border-gray-200 bg-white p-3 sm:p-5">
        {tab === 'plans' ? <Table columns={['Plan / status','Rate / effective date','Approved allocation','Uncommitted capacity','Committed, not earned','Earned / current unpaid','Actions']} rows={rows} render={p => <tr key={p.id}><td className="p-3"><strong>{p.name}</strong><p>{incentiveStatus(p.status)} · v{p.version}</p></td><td className="p-3">{money(p.latest_rate_centavos)}<p className="text-xs">From {p.latest_effective_on}</p><p className="text-xs">Current rate: {p.current_rate_centavos === null ? 'Not started' : money(p.current_rate_centavos)}</p></td><td className="p-3">{money(p.allocated_centavos)}</td><td className="p-3">{money(p.capacity_centavos)}</td><td className="p-3">{money(p.committed_centavos)}</td><td className="p-3">{money(p.earned_centavos)} / {money(p.unpaid_centavos)}</td><td className="p-3"><div className="flex flex-wrap gap-2">{p.status !== 'closed' && <><button type="button" className={button} onClick={() => setForm({ action: 'rules', seed: p })}>Edit rules</button><button type="button" className={button} onClick={() => setForm({ action: 'allocate', seed: p })}>Allocate funds</button></>}<button type="button" className={button} disabled={Number(p.capacity_centavos) <= 0} onClick={() => setForm({ action: 'return_unused', seed: p })}>Return unused</button><button type="button" className={button} onClick={() => open('plan', p.id)}>Versions</button></div></td></tr>} />
          : tab === 'workers' ? <Table columns={['Worker','Role','Orders Contributed','Credits','Earned (period)','Unpaid (current)','Paid (current net)','Actions']} rows={rows} render={w => <tr key={w.worker_id}><td className="p-3 font-semibold">{w.full_name}{w.status === 'inactive' && <p className="text-xs font-normal">Inactive</p>}</td><td className="p-3">{workerRole(w.work_type)}</td><td className="p-3">{w.orders_contributed}</td><td className="p-3">{creditLabel(w.credit_units)}</td><td className="p-3">{money(w.earned_centavos)}</td><td className="p-3">{money(w.unpaid_centavos)}</td><td className="p-3">{money(w.paid_centavos)}</td><td className="p-3"><button type="button" className={button} onClick={() => open('worker', w.worker_id)}>View Details</button></td></tr>} />
          : <Table columns={['Record / order','Type','Worker / role','Date (PH)','Credits','Amount','Status','Actions']} rows={rows} render={r => <tr key={r.type+':'+r.id}><td className="p-3">{r.reference}</td><td className="p-3 capitalize">{r.type}</td><td className="p-3">{r.worker_name || 'Order commitment'}{r.role && <p className="text-xs">{workerRole(r.role)}</p>}</td><td className="p-3">{at(r.occurred_at)}</td><td className="p-3">{r.type === 'earning' ? creditLabel(r.credit_units) : '—'}</td><td className="p-3">{money(r.amount_centavos)}</td><td className="p-3">{incentiveStatus(r.status)}</td><td className="p-3"><button type="button" className={button} onClick={() => open(r.type, r.id)}>View Details</button></td></tr>} />}
        <Pages records={data.records} onPage={page => change('page', page)} />
      </section>}
    </>}
    {base && detail && !form && <Details key={mode+':'+base+':'+detail.type+':'+detail.id} base={base} mode={mode} detail={detail} role={role} close={closeDetail} edit={edit} />}
    {base && form && admin && <ActionForm key={form.action+':'+(form.seed.id ?? '')+':'+base+':'+mode} {...form} store={store} mode={mode} base={base} close={() => setForm(null)} today={data?.today ?? todayPH()} saved={() => { setForm(null); setNotice('Incentive record saved. No funds were transferred by GrocerEase.'); setRevision(v => v + 1); }} />}
  </main>;
}
