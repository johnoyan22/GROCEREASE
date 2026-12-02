import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import useIncentiveResource from '../../hooks/useIncentiveResource';
import useModalFocus from '../../hooks/useModalFocus';
import { getIncentiveResource, postWorkerIncentive } from '../../services/api';
import { createCheckoutKey } from '../../services/checkout';
import { phpInput } from '../../services/financial';
import { formatCentavos as money } from '../../services/money';
import { creditLabel, incentivePayload, incentiveStatus, workerRole, ratePreview } from '../../services/worker-incentives';

const field = 'mt-1 w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm';
const button = 'min-h-11 rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50';
const primary = 'min-h-11 rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
const at = value => value ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(new Date(value.includes('T') ? value : value.replace(' ', 'T')+'Z')) : '—';
const todayPH = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const titles = { configure: 'Save allocation rules', plan: 'Create inactive plan', rules: 'Save allocation rules', allocate: 'Allocate approved funding', return_unused: 'Return unused capacity', payment: 'Record payment already made', correct_payment: 'Correct / review payment record' };

function Pages({ records, onPage, disabled = false }) {
  return records && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"><span>{records.total} records · Page {records.current_page} of {records.last_page}</span><div className="flex gap-2"><button className={button} type="button" disabled={disabled || records.current_page <= 1} onClick={() => onPage(records.current_page - 1)}>Previous</button><button className={button} type="button" disabled={disabled || records.current_page >= records.last_page} onClick={() => onPage(records.current_page + 1)}>Next</button></div></div>;
}
function State({ result, retry }) {
  return result.loading ? <p role="status" className="py-6 text-sm">Loading incentive records…</p> : result.error ? <p role="alert" className="py-4 text-sm text-red-700">{result.error} <button type="button" className="underline" onClick={retry}>Retry</button></p> : null;
}
function Table({ columns, rows, render }) {
  return rows.length ? <div className="max-w-full overflow-x-auto rounded-lg border border-slate-200"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">{columns.map(c => <th className="px-3 py-3 font-semibold" key={c} scope="col">{c}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{rows.map(render)}</tbody></table></div> : <p className="py-8 text-sm text-gray-600">No matching incentive records. Rewards appear only for newly funded, eligible orders.</p>;
}
function Dialog({ title, blocked = false, close, children }) {
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; const previous = document.activeElement; el.showModal(); return () => { el.close(); if (previous?.isConnected) previous.focus(); }; }, []);
  useModalFocus(ref, () => { if (!blocked) close(); });
  return <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); if (!blocked) close(); }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 backdrop:bg-black/40 sm:p-6"><header className="mb-5 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{title}</h2><button type="button" disabled={blocked} aria-label="Close dialog" className={button} onClick={close}>Close</button></header>{children}</dialog>;
}
export function StoreSearch({ selected, label, choose }) {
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
function UnpaidEntries({ base, mode, worker, selected, change, date }) {
  const [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const result = useIncentiveResource(worker ? base+'/workers/'+worker : null, { mode, page, settlement: 'unpaid', ...(date ? { from: date, until: date } : {}) }, revision);
  return worker ? <section className="space-y-3 rounded-lg border border-gray-200 p-3"><h3 className="font-semibold">Select unpaid earnings</h3><State result={result} retry={() => setRevision(v => v + 1)} />{result.data?.records.data.map(e => <label key={e.id} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={Boolean(selected[e.id])} onChange={event => change(e, event.target.checked)} />{e.order_reference} · {workerRole(e.role)} · {creditLabel(e.credit_units)} credit · {money(e.amount_centavos)}</label>)}{result.data?.records.data.length === 0 && <p className="text-sm">No unpaid earnings for this worker.</p>}<Pages records={result.data?.records} onPage={setPage} /></section> : null;
}

function ActionForm({ action, seed, store, mode, base, close, saved, today }) {
  const [form, setForm] = useState({ ...seed, reason: action === 'configure' ? 'Store-approved incentive rule' : '', name: seed.name ?? '', rate: seed.latest_rate_centavos !== undefined ? phpInput(seed.latest_rate_centavos) : '0.50',
    effective_on: today, expected_version: seed.version, amount: '', worker_id: seed.worker_id ?? '', earning_ids: [], paid_on: today, method: 'cash', reference: '', already_paid: false,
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
  return <Dialog title={titles[action]} blocked={pending || uncertain} close={close}><form onSubmit={submit} className="space-y-4">
    <fieldset disabled={pending || uncertain} className="space-y-4">
      {action === 'plan' && input('name', 'Plan name', 'text', { maxLength: 100 })}
      {['configure', 'plan', 'rules'].includes(action) && <>{input('rate', 'Amount per credit (\u20b1)', 'text', { inputMode: 'decimal', maxLength: 11 })}{input('effective_on', 'Effective date', 'date', { min: today })}{action === 'rules' && <label className="block text-sm">Status<select value={form.status} onChange={e => change('status', e.target.value)} className={field}>{['inactive', 'active', 'closed'].map(status => <option key={status} value={status}>{incentiveStatus(status)}</option>)}</select></label>}<p role="status" className="text-sm">3 full credits = {money(ratePreview(form.rate))}</p></>}
      {['allocate', 'return_unused'].includes(action) && <><p className="text-sm">{seed.name} · Uncommitted capacity: {money(seed.capacity_centavos)}</p>{input('amount', 'Amount (PHP)', 'text', { inputMode: 'decimal', maxLength: 11 })}<p className="text-xs text-gray-600">{action === 'allocate' ? 'Reserves verified available funding from Financial Setup.' : 'Only unused capacity can return to available funding. Earned and committed amounts stay protected.'}</p></>}
      {action === 'payment' && <><p className="text-sm">Record an external payment already made. GrocerEase does not send money.</p>{!seed.worker_id && <WorkerChooser base={base} mode={mode} value={form.worker_id} onChange={value => { change('worker_id', value); change('earning_ids', []); setSelected({}); }} />}<UnpaidEntries key={form.worker_id} base={base} mode={mode} worker={form.worker_id} selected={selected} change={select} date={seed.date} /><p className="font-semibold">{Object.keys(selected).length} selected · {money(Object.values(selected).reduce((sum,e) => sum + Number(e.amount_centavos), 0))}</p>{input('paid_on', 'External payment date', 'date', { max: today })}<label className="block text-sm">Offline method<select className={field} value={form.method} onChange={e => change('method', e.target.value)}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="other">Other offline method</option></select></label>{input('reference', 'Private payment reference', 'text', { minLength: 3, maxLength: 300 })}<label className="flex items-start gap-3 text-sm"><input required type="checkbox" checked={form.already_paid} onChange={e => change('already_paid', e.target.checked)} />I confirm this payment was already made outside GrocerEase.</label></>}
      {action === 'correct_payment' && <><label className="block text-sm">Correction / review<select value={form.kind} onChange={e => change('kind', e.target.value)} className={field}><option value="review_external_payment">Flag an external payment for review</option><option value="record_error_no_payment">Correct a mistaken record: no payment was made</option></select></label>{form.kind === 'record_error_no_payment' && <label className="flex gap-3 text-sm"><input required type="checkbox" checked={form.confirm_no_payment_made} onChange={e => change('confirm_no_payment_made', e.target.checked)} />No external payment was made. This corrects the record and is not recovery of money already paid.</label>}</>}
      {action !== 'configure' && <label className="block text-sm">Reason<textarea required minLength={3} maxLength={500} rows={3} value={form.reason} onChange={e => change('reason', e.target.value)} className={field} /></label>}
    </fieldset>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{uncertain && <p className="text-sm">The result is uncertain. Retry this same request before changing details.</p>}
    <button disabled={pending || (action === 'payment' && form.earning_ids.length === 0)} className={primary}>{pending ? 'Saving…' : uncertain ? 'Retry same request' : titles[action]}</button>
  </form></Dialog>;
}

function Details({ base, mode, detail, role, close, edit }) {
  const [page, setPage] = useState(1), [revision, setRevision] = useState(0), [privateEvidence, setPrivateEvidence] = useState(null), [evidenceError, setEvidenceError] = useState('');
  const [evidencePending, setEvidencePending] = useState(false);
  const path = detail.type === 'worker' ? base+'/workers/'+detail.id : detail.type === 'plan' ? base+'/plans/'+detail.id : base+'/records/'+detail.type+'/'+detail.id;
  const result = useIncentiveResource(path, { mode, page, ...(detail.date ? { from: detail.date, until: detail.date } : {}) }, revision); const data = result.data;
  async function evidence() {
    if (evidencePending) return; setEvidencePending(true); setEvidenceError('');
    try { const response = await getIncentiveResource(base+'/payments/'+detail.id+'/evidence', { mode }); setPrivateEvidence(response); }
    catch (failure) { setEvidenceError(failure.message); } finally { setEvidencePending(false); }
  }
  return <Dialog title={detail.type === 'worker' ? 'Worker incentive details' : detail.type === 'plan' ? 'Rule version history' : 'Incentive record details'} close={close}>
    <State result={result} retry={() => setRevision(v => v + 1)} />
    {data && <div className="space-y-4">
      {data.worker && <><h3 className="font-semibold">{data.worker.full_name} · {workerRole(data.worker.work_type)}{data.worker.status === 'inactive' ? ' (inactive)' : ''}</h3><p className="text-sm">{detail.date ?? 'All dates'} · Earned {money(data.worker.earned_centavos)}</p></>}
      {data.plan && <p className="font-semibold">{data.plan.name} · {incentiveStatus(data.plan.status)}</p>}
      {data.record && <><p className="font-semibold">{data.record.order_id ? 'Order #'+data.record.order_id : 'Payment record #'+data.record.id} · {incentiveStatus(data.record.status)}</p><p>{money(data.record.amount_centavos)}{data.record.worker_name ? ' · '+data.record.worker_name : ''}</p></>}
      {data.reason && <p className="text-sm">{data.reason}</p>}
      {data.contributions?.map(c => <p key={c.role} className="text-sm">{workerRole(c.role)}: {c.worker_name} · {at(c.verified_at)}</p>)}
      {data.events?.map((e,i) => <p key={i} className="text-xs text-gray-600">{incentiveStatus(e.event)} · {at(e.created_at)} · {e.reason}</p>)}
      {data.records && <><Table columns={detail.type === 'plan' ? ['Version', 'Rate / credit', 'Effective', 'Status', 'Reason'] : ['Order', 'Role', 'Credits', 'Amount', 'Status / date']} rows={data.records.data} render={r => <tr key={r.id ?? r.order_id+':'+r.role}>
        {detail.type === 'plan' ? <><td className="p-3">v{r.version}</td><td className="p-3">{money(r.rate_centavos)}</td><td className="p-3">{r.effective_on}</td><td className="p-3">{incentiveStatus(r.status)}</td><td className="p-3">{r.reason}</td></> : <><td className="p-3">{r.order_reference || 'Order #'+r.order_id}{r.rule_version && <p className="text-xs">Rule v{r.rule_version}</p>}</td><td className="p-3">{workerRole(r.role)}</td><td className="p-3">{creditLabel(r.credit_units)}</td><td className="p-3">{money(r.amount_centavos)}</td><td className="p-3">{r.payment_id || r.active_earning_id ? 'Paid' : 'Unpaid'}{role === 'admin' && r.payment_id && <button type="button" className="ml-2 underline" onClick={() => edit({ type: 'payment', id: r.payment_id })}>Payment details</button>}{r.earned_at && <p className="text-xs">{at(r.earned_at)}</p>}</td></>}
      </tr>} /><Pages records={data.records} onPage={setPage} /></>}
      {role === 'admin' && detail.type === 'worker' && <button type="button" className={primary} onClick={() => edit({ action: 'payment', seed: { worker_id: Number(detail.id), date: detail.date } })}>Record payment already made</button>}
      {role === 'admin' && detail.type === 'payment' && <div className="space-y-3"><button type="button" className={button} disabled={evidencePending} onClick={evidence}>View private payment reference</button>{evidenceError && <p role="alert" className="text-sm text-red-700">{evidenceError}</p>}{privateEvidence && <div className="break-words rounded-lg border border-gray-200 p-3 text-sm"><p>{privateEvidence.reference}</p><p>{privateEvidence.reason}</p></div>}<div><button type="button" className={button} disabled={Boolean(data.correction)} onClick={() => edit({ action: 'correct_payment', seed: { id: Number(detail.id) } })}>Correct / review record</button></div></div>}
    </div>}
  </Dialog>;
}

function RuleHistory({ base, mode, open, edit }) {
  const [expanded, setExpanded] = useState(false), [page, setPage] = useState(1);
  const result = useIncentiveResource(expanded ? base : null, { mode, section: 'plans', page });
  return <details onToggle={e => setExpanded(e.currentTarget.open)}><summary className="cursor-pointer text-sm">History and corrections</summary>
    <State result={result} retry={() => setExpanded(false)} />
    {result.data?.records.data.map(p => <div key={p.id} className="mt-3 flex flex-wrap items-center gap-2 border-t py-3 text-sm"><span>{p.name} | {incentiveStatus(p.status)} | {money(p.capacity_centavos)} unused</span>
      <button type="button" className={button} onClick={() => open('plan', p.id)}>Versions</button>
      {p.status !== 'closed' && <><button type="button" className={button} onClick={() => edit({ action: 'rules', seed: p })}>Edit status</button><button type="button" className={button} onClick={() => edit({ action: 'allocate', seed: p })}>Allocate available funds</button></>}
      {Number(p.capacity_centavos) > 0 && <button type="button" className={button} onClick={() => edit({ action: 'return_unused', seed: p })}>Return unused</button>}
    </div>)}<Pages records={result.data?.records} onPage={setPage} />
  </details>;
}

export default function WorkerIncentiveWorkspace({ role }) {
  const admin = role === 'admin'; const [params, setParams] = useSearchParams();
  const store = admin && /^\d+$/.test(params.get('store') ?? '') ? params.get('store') : '';
  const mode = 'test', tab = admin && params.get('tab') === 'rules' ? 'allocation_rules' : 'daily';
  const base = admin ? (store ? '/admin/worker-incentives/stores/'+store : null) : '/supervisor/worker-incentives';
  const [filters, setFilters] = useState(() => ({ q: '', page: 1, from: todayPH().slice(0,8)+'01', until: todayPH(), settlement: 'all' }));
  const [revision, setRevision] = useState(0), [form, setForm] = useState(null), [notice, setNotice] = useState('');
  const query = tab === 'allocation_rules' ? { mode, section: tab } : { mode, section: 'daily', ...filters };
  const loaded = useIncentiveResource(base, query, revision), data = loaded.data;
  const result = data && (tab === 'daily' ? !Array.isArray(data.records?.data) : !data.rule)
    ? { ...loaded, error: 'The incentive response is incomplete. Please retry.' } : loaded;
  let detail = null;
  if (/^\d+$/.test(params.get('worker') ?? '')) detail = { type: 'worker', id: params.get('worker'), date: params.get('date') };
  if (admin && /^\d+$/.test(params.get('plan') ?? '')) detail = { type: 'plan', id: params.get('plan') };
  if (['commitment', 'earning', 'payment'].includes(params.get('record_type')) && /^\d+$/.test(params.get('record') ?? '')) detail = { type: params.get('record_type'), id: params.get('record') };
  const clear = next => ['worker','date','record','record_type','plan','mode'].forEach(k => next.delete(k));
  function scope(values) {
    const next = new URLSearchParams(params); clear(next);
    for (const [key,value] of Object.entries(values)) value ? next.set(key,value) : next.delete(key);
    setParams(next); setForm(null); setNotice(''); setFilters(current => ({ ...current, page: 1, q: '' }));
  }
  function change(name,value) { setFilters(current => ({ ...current, [name]: value, page: name === 'page' ? value : 1 })); }
  function open(type,id,date) {
    const next = new URLSearchParams(params); clear(next);
    if (type === 'worker' || type === 'plan') next.set(type,id); else { next.set('record_type',type); next.set('record',id); }
    if (date) next.set('date',date); setParams(next);
  }
  function closeDetail() { const next = new URLSearchParams(params); clear(next); setParams(next,{replace:true}); }
  function edit(value) { if (value.type) { open(value.type,value.id); return; } closeDetail(); setForm(value); }
  const rule = data?.rule, rows = data?.records?.data ?? [];
  return <main className="mx-auto min-w-0 max-w-7xl space-y-5">
    <h1 className="text-2xl font-bold">Worker Incentives</h1>
    {admin && <StoreSearch selected={store} label={data?.store.store_name} choose={value => scope({store:value})} />}
    <p className="font-semibold">{data?.store.store_name ?? (admin ? 'Choose a store' : 'Your assigned store')}</p>
    {admin && <nav aria-label="Incentive sections" className="flex gap-2 border-b pb-3">{[['daily','Earnings'],['allocation_rules','Allocation Rules']].map(([key,label]) => <button type="button" key={key} aria-current={tab === key ? 'page' : undefined} className={tab === key ? primary : button} onClick={() => scope({tab:key === 'daily' ? '' : 'rules'})}>{label}</button>)}</nav>}
    {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
    {base && <>
      {tab === 'daily' && <div className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-sm">Search workers<input type="search" maxLength={80} value={filters.q} onChange={e => change('q',e.target.value)} className={field} /></label>
        <label className="text-sm">From<input type="date" value={filters.from} onChange={e => change('from',e.target.value)} className={field} /></label>
        <label className="text-sm">Until<input type="date" min={filters.from} value={filters.until} onChange={e => change('until',e.target.value)} className={field} /></label>
        <label className="text-sm">Status<select className={field} value={filters.settlement} onChange={e => change('settlement',e.target.value)}>{[['all','All'],['unpaid','Unpaid'],['partial','Partially paid'],['paid','Paid']].map(([v,label]) => <option key={v} value={v}>{label}</option>)}</select></label>
        <button type="button" className={button+' self-end'} onClick={() => setRevision(v => v+1)}>Refresh</button>
      </div>}
      <State result={result} retry={() => setRevision(v => v+1)} />
      {!result.loading && !result.error && data && <section className="min-w-0 space-y-4 rounded-xl border bg-white p-4">
        {tab === 'daily' ? <><h2 className="font-semibold">Worker Earnings</h2>
          <Table columns={['Name','Date','Orders Completed','Credits','Amount Earned','Status']} rows={rows} render={w => <tr key={w.worker_id+':'+w.handover_date}>
            <td className="p-3"><p className="font-semibold">{w.full_name}</p><button type="button" className="mt-1 text-xs text-green-800 underline" onClick={() => open('worker',w.worker_id,w.handover_date)}>View Details</button></td>
            <td className="p-3">{w.handover_date}</td><td className="p-3">{w.orders_completed}</td><td className="p-3">{creditLabel(w.credit_units)}</td><td className="p-3">{money(Number(w.earned_centavos))}</td><td className="p-3">{w.settlement_status}</td>
          </tr>} /><Pages records={data.records} onPage={value => change('page',value)} />
          <p className="text-xs text-gray-600">{data.distinct_orders ?? 0} distinct completed orders</p>
        </> : rule && <>
          <h2 className="font-semibold">Allocation Rules</h2>
          <p className="text-sm">{rule.effective ? money(Number(rule.effective.rate_centavos))+' per credit' : 'No effective rule'}</p>
          {rule.latest && <p className="text-sm">Latest: {money(Number(rule.latest.rate_centavos))} | {rule.latest.effective_on}</p>}
          <button type="button" className={primary} onClick={() => setForm({action:'configure',seed:{expected_plan_id:rule.plan?.id ?? null,version:rule.plan?.version ?? 0,latest_rate_centavos:rule.latest?.rate_centavos ?? 50}})}>Edit allocation rules</button>
          <Link to={'/admin/financial?store='+store} className="ml-3 text-sm text-green-800 underline">Financial Setup</Link>
          <RuleHistory key={revision} base={base} mode={mode} open={open} edit={edit} />
        </>}
      </section>}
    </>}
    {base && detail && !form && <Details key={base+':'+detail.type+':'+detail.id+':'+detail.date} base={base} mode={mode} detail={detail} role={role} close={closeDetail} edit={edit} />}
    {base && form && admin && <ActionForm key={form.action+':'+base} {...form} store={store} mode={mode} base={base} close={() => setForm(null)} today={data?.today ?? todayPH()} saved={() => { setForm(null); setNotice('Saved.'); setRevision(v => v+1); }} />}
  </main>;
}
