import StatusBadge from '../../components/StatusBadge';
import LegacyAccountingHistory from '../../components/LegacyAccountingHistory';
import { channelLabel, providerLabel } from '../../services/payments';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StoreSearch } from '../../components/worker-incentives/WorkerIncentiveWorkspace';
import useBackgroundRefresh from '../../hooks/useBackgroundRefresh';
import RecordTable from '../../components/admin/RecordTable';
import RecordPager from '../../components/inventory/shared/RecordPager';
import { Link, useSearchParams } from 'react-router-dom';
import { getFinancialBill, getFinancialOptions, getFinancialWorkspace, postFinancial } from '../../services/api';
import { financialKey, financialPayload, phpInput } from '../../services/financial';
import { formatCentavos as money } from '../../services/money';
import { formatManilaDate as viewDate } from '../../services/dates';

const field = 'mt-1 w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm';
const primary = 'rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50';
const at = value => value ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(new Date(value.replace(' ', 'T') + (/Z|[+]\d\d:\d\d$/.test(value) ? '' : 'Z'))) : '-';
const titles = { record_subscription: 'Record subscription payment', allocate_receipt: 'Allocate funds', markup: 'Save markup', agreement: 'Save agreement', bill: 'Add billing record', payment: 'Record payment', verify: 'Verify payment', reverse_payment: 'Reverse payment',
  contribute: 'Contribute funds', void_bill: 'Void bill', return_contribution: 'Return contribution', policy: 'Save financial settings' };

function Dialog({ title, busy, close, children }) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) close(); }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl border border-gray-200 p-5 backdrop:bg-black/40">
    <header className="mb-4 flex items-center justify-between gap-4"><h2 className="text-lg font-semibold">{title}</h2><button type="button" aria-label="Close dialog" disabled={busy} onClick={close} className={secondary}>Close</button></header>{children}
  </dialog>;
}
function Pages({ records, onPage, disabled }) {
  return <RecordPager meta={records} onChange={onPage} disabled={disabled} />;
}
function Table({ columns, rows, render }) {
  return <RecordTable columns={columns}>{rows.length ? rows.map(render) : <tr><td colSpan={columns.length}>No matching records in this store.</td></tr>}</RecordTable>;
}

export default function FinancialSetup() {
  const [params, setParams] = useSearchParams();
  const requestedStore = /^[1-9][0-9]*$/.test(params.get('store') ?? '') ? params.get('store') : '';
  const [options, setOptions] = useState(null), [store, setStore] = useState(''), [selectedMode, setSelectedMode] = useState('actual');
  const mode = options?.accounting_context === 'demo' ? options.accounting_mode : selectedMode;
  const [tab, setTab] = useState('subscriptions'), [history, setHistory] = useState(false), [page, setPage] = useState(1);
  const [status, setStatus] = useState('all'), [from, setFrom] = useState(''), [until, setUntil] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null), [loading, setLoading] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0), [modal, setModal] = useState(null), [form, setForm] = useState({}), [formError, setFormError] = useState(''), [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(null), [uncertain, setUncertain] = useState(false);
  const refreshBalances = useCallback(() => setReload(n => n + 1), []);
  useBackgroundRefresh(refreshBalances, Boolean(store && !modal));
  const posting = useRef(false), requestKey = useRef(null);
  useEffect(() => {
    if (options) return;
    const controller = new AbortController();
    getFinancialOptions({ signal: controller.signal }).then(result => {
      setOptions(result); setSelectedMode(result.accounting_mode); setStore(requestedStore || String(result.stores[0]?.store_id ?? ''));
    })
      .catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    return () => controller.abort();
  }, [options, reload, requestedStore]);
  useEffect(() => {
    if (!store || !options) return;
    const controller = new AbortController(); let current = true;
    const filters = { ...(options.accounting_context === 'demo' ? {} : { mode }), section: history ? 'history' : tab, page };
    if (tab === 'subscriptions' && !history) { filters.status = status; if (from) filters.from = from; if (until) filters.until = until; if (search.trim()) filters.q = search.trim(); }
    getFinancialWorkspace(store, filters, { signal: controller.signal }).then(result => { if (current) { setData(result); setError(''); } })
      .catch(e => { if (current && e.name !== 'AbortError') { setData(null); setError(e.message); } })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; controller.abort(); };
  }, [store, options, mode, tab, history, page, status, from, until, search, reload]);
  function refresh() { setData(null); setError(''); setLoading(true); setReload(n => n + 1); }
  function scopeChange(setter, value) { setData(null); setLoading(Boolean(store)); setError(''); setNotice(''); setModal(null); setDetails(null); setPage(1); setter(value); }
  function filterBills(setter, value) { setLoading(true); setError(''); setPage(1); setter(value); }
  function open(action, values = {}) { setDetails(null); setUncertain(false); setFormError(''); requestKey.current = null; setForm({ reason: '', ...values }); setModal(action); }
  function change(name, value) { if (uncertain) return; requestKey.current = null; setForm(v => ({ ...v, [name]: value })); }
  async function save(event) {
    event.preventDefault(); if (posting.current) return;
    posting.current = true; setBusy(true); setFormError('');
    try {
      requestKey.current ??= financialKey();
      const payload = financialPayload(modal, form, mode, requestKey.current);
      if (options.accounting_context === 'demo') delete payload.mode;
      await postFinancial(store, modal, payload);
      setUncertain(false); setModal(null); setNotice('Financial record saved.'); refresh();
    } catch (e) { setUncertain(!e.status || e.status >= 500); setFormError([e.message, ...Object.values(e.errors ?? {}).flat()].filter((v, i, a) => a.indexOf(v) === i).join(' ')); }
    finally { posting.current = false; setBusy(false); }
  }
  async function viewBill(id, next = 1) {
    setBusy(true); setFormError(''); setModal('details'); setDetails(null);
    try { setDetails(await getFinancialBill(store, id, options.accounting_context === 'demo' ? undefined : mode, next)); }
    catch (e) { setFormError(e.message); }
    finally { setBusy(false); }
  }
  function editPolicy() {
    const p = data.policy;
    open('policy', { expected_version: p.version, fee_enabled: p.fee_enabled, rate_percent: String(p.rate_bps / 100), cap: p.cap_centavos === null ? '' : phpInput(p.cap_centavos),
      approval_note: p.approval_note ?? '', digital_enabled: p.digital_enabled, digital_methods: p.digital_methods });
  }
  const rows = data?.records?.data ?? [], agreement = data?.agreement;
  const openBills = data?.open_bills ?? rows.filter(row => row.status !== 'voided' && !row.payment_id);
  const billingStart = agreement?.starts_on > options?.today ? agreement.starts_on : options?.today;
  const selectedBill = openBills.find(row => String(row.id) === form.bill_id) ?? form.row_bill;
  const label = (text, name, type = 'text', props = {}) => <label className="block text-sm">{text}<input required name={name} type={type} value={form[name] ?? ''} onChange={e => change(name, e.target.value)} className={field} {...props} /></label>;
  const paymentAction = (action, payment) => open(action, { id: payment.id, expected_version: payment.version, amount: '', allocation: '', initial_rate: '', source_amount: payment.unallocated_centavos });
  function editAgreement() {
    open('agreement', { amount: agreement ? phpInput(agreement.amount_centavos) : '', period: agreement?.period ?? 'monthly',
      starts_on: agreement?.starts_on ?? options.today, status: agreement?.status ?? 'active', expected_version: agreement?.version ?? 0 });
  }
  function recordSubscription(row) {
    const bill = row ?? (openBills.length === 1 ? openBills[0] : null);
    open('record_subscription', { bill_id: bill ? String(bill.id) : '', row_bill: row,
      billing_choice: bill ? String(bill.id) : openBills.length ? '' : 'new',
      amount: phpInput(bill?.amount_centavos ?? agreement?.amount_centavos ?? 0),
      coverage_from: billingStart, due_on: bill?.due_on ?? billingStart, expected_version: agreement?.version ?? 0,
      paid_on: options.today, method: 'cash', evidence: '', received_and_verified: false });
  }
  function chooseBill(value) {
    const bill = openBills.find(row => String(row.id) === value);
    change('billing_choice', value); change('bill_id', bill ? value : '');
    change('amount', phpInput(bill?.amount_centavos ?? agreement?.amount_centavos ?? 0));
    change('due_on', bill?.due_on ?? billingStart);
  }
  return <div className="max-w-7xl space-y-5">
    <h1 className="text-2xl font-bold">Financial Setup</h1>
    <StoreSearch selected={store} label={options?.stores.find(s => String(s.store_id) === store)?.store_name} choose={value => { if (!busy && !uncertain) { const next = new URLSearchParams(params); value ? next.set('store',value) : next.delete('store'); setParams(next); scopeChange(setStore,value); } }} />
    {options?.accounting_context === 'demo'
      ? <p className="text-sm text-gray-600">Deployment accounting mode: {mode === 'test' ? 'Test / Sandbox' : 'Actual'}</p>
      : options && <label className="block max-w-xs text-sm">Accounting mode<select aria-label="Accounting mode" value={mode} onChange={event => scopeChange(setSelectedMode, event.target.value)} className={field}><option value="actual">Actual</option><option value="test">Test / Sandbox</option></select></label>}
    <button type="button" disabled={busy || !store} onClick={() => scopeChange(setHistory,!history)} className={secondary}>{history ? 'Back to workspace' : 'View history'}</button>
    <nav aria-label="Financial sections" className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">{[['subscriptions','Subscriptions'],['funding','Incentive Funding'],['settings','Settings']].map(([key, name]) => <button key={key} type="button" aria-current={!history && tab === key ? 'page' : undefined} disabled={busy} onClick={() => { if (history || tab !== key) { setHistory(false); scopeChange(setTab, key); } }} className={!history && tab === key ? primary : secondary}>{name}</button>)}</nav>

    {store && !history && tab === 'subscriptions' && <section aria-label="Subscription filters" className="space-y-4 rounded-xl border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Subscription billing</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!data || loading} onClick={() => agreement ? open('agreement_details') : editAgreement()} className={secondary}>{agreement ? 'View agreement' : 'Set agreement'}</button>
          <button type="button" disabled={loading || (agreement?.status !== 'active' && !openBills.length)} onClick={() => recordSubscription()} className={primary}>Record subscription payment</button>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">Search bills<input type="search" maxLength={80} value={search} onChange={e => filterBills(setSearch, e.target.value)} className={field} placeholder="Bill number or date" /></label>
        <label className="text-sm">Bill status<select value={status} onChange={e => filterBills(setStatus, e.target.value)} className={field}>{Object.entries({all:'All statuses',pending:'Pending',partial:'Partially paid',paid:'Paid',overdue:'Overdue',voided:'Voided'}).map(([v,label]) => <option key={v} value={v}>{label}</option>)}</select></label>
        <label className="text-sm">Due from<input type="date" value={from} onChange={e => filterBills(setFrom, e.target.value)} className={field} /></label>
        <label className="text-sm">Due until<input type="date" min={from} value={until} onChange={e => filterBills(setUntil, e.target.value)} className={field} /></label>
        <button type="button" disabled={loading || agreement?.status !== 'active'} onClick={() => open('bill', { coverage_from: options.today, due_on: options.today, expected_version: agreement.version })} className={secondary}>+ Add billing record</button>
      </div>
    </section>}
    {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
    {error && <p role="alert" className="text-sm text-red-800">{error} <button type="button" onClick={refresh} className={secondary}>Retry</button></p>}
    {!options && !error && <p role="status">Loading stores...</p>}{options?.stores.length === 0 && <p>Add a store before configuring financial records.</p>}
    {store && !error && (loading || !data) && <p role="status">Loading financial records...</p>}
    {data && !loading && <section className="rounded-xl border border-gray-200 bg-white p-4">
      {history ? <><h2 className="mb-3 font-semibold">History</h2><Table columns={['Date (PH)','Action','Record','Admin','Reason']} rows={rows} render={r => <tr key={r.id}>{[at(r.created_at),r.action.replaceAll('_',' '),r.entity,r.actor,r.reason].map((v,i) => <td key={i} className="max-w-xs break-words px-3 py-3">{v}</td>)}</tr>} /></> : tab === 'subscriptions' ? <>
        <p className="mb-3 text-sm">Available for settlement: {money(data.incentive_rule?.available_for_settlement_centavos ?? 0)} · Earned but unpaid: {money(data.earned_unpaid_centavos ?? 0)}</p>
        <Table columns={['Billing period','Due date',{ title: 'Amount due', numeric: true },{ title: 'Amount paid', numeric: true },'Status','Actions']} rows={rows} render={r => <tr key={r.id}><td>{viewDate(r.coverage_from)} to {viewDate(r.coverage_until)}<p className="text-xs text-gray-500">Bill #{r.id}</p></td><td className="whitespace-nowrap">{viewDate(r.due_on)}</td><td className="whitespace-nowrap text-right tabular-nums">{money(r.amount_centavos)}</td><td className="whitespace-nowrap text-right tabular-nums">{money(r.payment_amount_centavos ?? 0)}</td><td><StatusBadge status={r.status} />{r.payment_id && !r.verified_at && <span className="block text-xs">Unverified entry</span>}</td><td><div className="flex flex-wrap gap-2"><button type="button" onClick={() => viewBill(r.id)} className={secondary}>Details</button>{r.status !== 'voided' && !r.payment_id && <button type="button" onClick={() => recordSubscription(r)} className={secondary}>Record subscription payment</button>}</div></td></tr>} />
      </> : tab === 'funding' ? <>
        <h2 className="font-semibold">Incentive Funding</h2><dl className="my-4 flex flex-wrap gap-6">{[['Net funded',data.budget.net_funded_centavos],['Available for settlement',data.incentive_rule?.available_for_settlement_centavos ?? 0],['Earned but unpaid',data.earned_unpaid_centavos ?? 0],['Unallocated to plans',data.budget.available_centavos],['Reserved',data.budget.reserved_centavos],['Net recorded disbursements',data.budget.disbursed_centavos ?? 0]].map(([name,value]) => <div key={name}><dt className="text-sm text-gray-600">{name}</dt><dd className="font-semibold">{money(value)}</dd></div>)}</dl>

        <Table columns={['Movement','Date (PH)','Type','Amount','Source / link','Admin','Actions']} rows={rows} render={r => <tr key={r.id}><td className="px-3 py-3">#{r.id}</td><td className="px-3 py-3">{at(r.created_at)}</td><td className="px-3 py-3">{r.kind.replaceAll('_',' ')}</td><td className="px-3 py-3">{money(r.amount_centavos)}</td><td className="px-3 py-3">{r.payment_id ? `Receipt #${r.payment_id}` : ''}{r.related_id ? ` | Movement #${r.related_id}` : ''}<p className="mt-1 max-w-xs text-xs">{r.reason}</p></td><td className="px-3 py-3">{r.actor}</td><td className="px-3 py-3">{r.kind === 'contribution' && !r.returned_by && <button type="button" onClick={() => open('return_contribution', { id: r.id, source_amount: r.amount_centavos })} className={secondary}>Return in full</button>}</td></tr>} />
      </> : <div className="space-y-5">
        <section><h2 className="font-semibold">Configure Service Charge</h2><p className="mt-2 text-sm">{data.policy.fee_enabled ? `${data.policy.rate_bps / 100}% of groceries, rounded half up${data.policy.cap_centavos === null ? '' : ', capped at '+money(data.policy.cap_centavos)}` : 'OFF - no service charge.'} | Policy {data.policy.version}</p>{data.policy.approval_note && <p className="mt-1 text-sm">Reference: {data.policy.approval_note}</p>}</section>
        <section><h2 className="font-semibold">Configure Product Markup</h2><p className="my-2 text-sm">Suggested markup: {data.markup?.rate_bps == null ? 'Not set' : data.markup.rate_bps / 100 + '%'}</p><button type="button" className={secondary} onClick={() => open('markup', {expected_version:data.markup?.version ?? 0,markup_percent:data.markup?.rate_bps == null ? '' : String(data.markup.rate_bps / 100),approval_note:data.markup?.approval_note ?? ''})}>Edit suggested markup</button></section>
        <section><h2 className="font-semibold">Configure Payment Rules</h2><p className="mt-2 text-sm">Digital checkout: {data.gateway.available ? providerLabel(data.gateway.provider ?? 'paymongo')+' - '+data.gateway.channels.map(channelLabel).join(', ') : (data.gateway.reason ?? 'Unavailable')}.</p><details className="mt-2 text-sm"><summary className="cursor-pointer">{data.gateway.provider === 'xendit' ? 'Xendit Test Mode settings' : 'Provider details'}</summary>{data.gateway.configuration_status && <p className="mt-1 text-sm">{data.gateway.configuration_status}</p>}{data.gateway.policy_warning && <p role="status" className="mt-1 text-sm text-amber-900">{data.gateway.policy_warning}</p>}{data.gateway.provider === 'xendit' && <p className="mt-1 break-all text-sm">Webhook: <code>/api/payments/xendit/test/{store}/webhook</code></p>}</details><Link to="/admin/cop" className="mt-2 inline-block text-sm text-green-800 underline">COP Management</Link></section>
        <button type="button" onClick={editPolicy} className={primary}>Edit service charge and payment rules</button></div>}
      {data.records && <Pages records={data.records} disabled={loading} onPage={next => scopeChange(setPage,next)} />}
    </section>}
    <LegacyAccountingHistory data={data?.legacy} onPage={next=>scopeChange(setPage,next)} />
    {modal && <Dialog key={modal} title={modal === 'details' ? `Billing record #${details?.bill.id ?? ''}` : modal === 'agreement_details' ? 'Subscription agreement' : titles[modal]} busy={busy || uncertain} close={() => { setModal(null); setDetails(null); }}>
      {formError && <div className="mb-3 text-sm text-red-800"><p role="alert">{formError}</p><button type="button" disabled={busy || uncertain} onClick={() => { setModal(null); refresh(); }} className={secondary}>Reload latest records</button></div>}
      {modal === 'agreement_details' ? <div className="space-y-3 text-sm"><dl className="space-y-2"><div><dt className="font-semibold">Agreed amount</dt><dd>{money(agreement.amount_centavos)}</dd></div><div><dt className="font-semibold">Billing frequency</dt><dd className="capitalize">{agreement.period}</dd></div><div><dt className="font-semibold">Starts on</dt><dd>{viewDate(agreement.starts_on)}</dd></div>{agreement.created_at && <div><dt className="font-semibold">Agreement recorded</dt><dd>{at(agreement.created_at)}</dd></div>}</dl><button type="button" className={primary} onClick={editAgreement}>Edit agreement</button></div> :
      modal === 'details' ? <>{busy && <p>Loading payments...</p>}{details && <><p className="mb-4 text-sm">{viewDate(details.bill.coverage_from)} to {viewDate(details.bill.coverage_until)} | Amount due {money(details.bill.amount_centavos)}</p>{details.void && <p className="mb-3 text-sm">Voided: {details.void.reason}</p>}{!details.void && !(details.has_active_payment ?? details.payments.data.some(p=>!p.reversed_at)) && <button type="button" className={secondary} onClick={() => open('void_bill', {id:details.bill.id})}>Void bill</button>}{details.payments.data.length === 0 && <p className="text-sm">No payment entries.</p>}
        {details.payments.data.map(p => <article key={p.id} className="mb-3 space-y-2 border-t border-gray-200 py-3 text-sm"><h3 className="font-semibold">Receipt #{p.id} | {money(p.amount_centavos)} | {p.reversed_at ? 'Reversed' : p.verified_at ? 'Verified (Admin attestation)' : 'Unverified'}</h3><p>{p.paid_on} | {p.method.replaceAll('_',' ')} | Entered by {p.actor}</p><p className="break-words">Evidence: {p.evidence}</p>{p.verification_reason && <p>Verification: {p.verification_reason}</p>}{p.reversal_reason && <p>Reversal: {p.reversal_reason}</p>}
          {!p.reversed_at && <><p>Available subscription proceeds: {money(p.unallocated_centavos)}</p><div className="flex flex-wrap items-center gap-2">{!p.verified_at ? <button type="button" onClick={() => paymentAction('verify',p)} className={primary}>Verify payment</button> : <Link to={'/admin/worker-incentives?store='+store+'&tab=rules'} className="text-green-800 underline">Allocate proceeds in Worker Incentives</Link>}<button type="button" onClick={() => paymentAction('reverse_payment',p)} className={secondary}>Reverse payment</button></div></>}
        </article>)}<Pages records={details.payments} onPage={next => viewBill(details.bill.id,next)} disabled={busy} /></>}</> : <form onSubmit={save} className="space-y-4"><fieldset disabled={busy || uncertain} className="space-y-4">
        {modal === 'record_subscription' && <>
          {!form.row_bill && openBills.length > 0 && <label className="block text-sm">Billing record<select required className={field} value={form.billing_choice} onChange={e=>chooseBill(e.target.value)}>
            <option value="">Choose an open bill</option>{agreement?.status === 'active' && <option value="new">New billing record</option>}
            {openBills.map(r => <option key={r.id} value={r.id}>#{r.id} · {viewDate(r.coverage_from)} to {viewDate(r.coverage_until)} · {money(r.amount_centavos)}</option>)}</select></label>}
          {selectedBill && <p className="text-sm">Bill #{selectedBill.id} · {viewDate(selectedBill.coverage_from)} to {viewDate(selectedBill.coverage_until)} · Amount due {money(selectedBill.amount_centavos)}</p>}
          {label('Amount paid (₱)','amount','text',{inputMode:'decimal',maxLength:11})}
          {label('Date paid','paid_on','date',{max:options.today})}
          {label('Due date','due_on','date',{readOnly:!!selectedBill})}
          {form.billing_choice === 'new' && label('Coverage starts','coverage_from','date',{min:agreement?.starts_on})}
          <label className="block text-sm">Method<select value={form.method} onChange={e => change('method',e.target.value)} className={field}>{['cash','bank_transfer','other'].map(v => <option key={v} value={v}>{v.replaceAll('_',' ')}</option>)}</select></label>
          {label('Receipt reference','evidence','text',{minLength:3,maxLength:300})}
          <label className="flex items-start gap-2 text-sm"><input required type="checkbox" checked={form.received_and_verified} onChange={e=>change('received_and_verified',e.target.checked)} />I verified the receipt and confirm this amount was received.</label>
        </>}
        {modal === 'markup' && <>{label('Suggested markup (%)','markup_percent','number',{min:0,max:1000,step:'0.01',required:false})}{label('Store approval / reference','approval_note','text',{required:form.markup_percent !== '',maxLength:500})}</>}
        {modal === 'agreement' && <>{label('Agreed amount (PHP)','amount','text',{ inputMode:'decimal', maxLength:11 })}<label className="block text-sm">Period<select value={form.period} onChange={e => change('period',e.target.value)} className={field}><option value="monthly">Monthly</option><option value="annual">Annual</option></select></label>{label('Start date','starts_on','date')}<label className="block text-sm">Status<select value={form.status} onChange={e => change('status',e.target.value)} className={field}><option value="active">Active</option><option value="inactive">Inactive</option></select></label><p className="text-sm">Changes apply to future bills.</p></>}
        {modal === 'bill' && <>{label('Coverage starts','coverage_from','date')}{label('Due date','due_on','date')}<p className="text-sm">Full {agreement?.period} coverage and {money(agreement?.amount_centavos)} will be snapshotted from the current agreement.</p></>}
        {modal === 'payment' && <>{label('Full settlement (PHP)','amount','text',{ inputMode:'decimal', readOnly:true })}{label('Payment date','paid_on','date',{ max:options.today })}<label className="block text-sm">Method<select value={form.method} onChange={e => change('method',e.target.value)} className={field}>{['bank_transfer','cash','other'].map(v => <option key={v} value={v}>{v.replaceAll('_',' ')}</option>)}</select></label>{label('Private evidence / unique reference','evidence','text',{ minLength:3,maxLength:300 })}<p className="text-sm">Creates an unverified entry. No automatic collection occurs.</p></>}
        {modal === 'contribute' && <><p className="text-sm">Receipt #{form.id} | Unallocated: {money(form.source_amount)}</p>{label('Contribution (PHP)','amount','text',{ inputMode:'decimal',maxLength:11 })}</>}
        {modal === 'verify' && <p className="text-sm">Confirm you checked the evidence and full receipt amount. This is an Admin attestation, not provider confirmation.</p>}
        {modal === 'reverse_payment' && <p className="text-sm">Reverse receipt #{form.id} and return its unreserved supporting contributions atomically. Reserved funding may block this correction. This does not issue a bank refund.</p>}
        {modal === 'void_bill' && <p className="text-sm">Void bill #{form.id}. Its amount and history remain recorded.</p>}
        {modal === 'return_contribution' && <p className="text-sm">Return {money(form.source_amount)} from movement #{form.id} to the source receipt's unallocated amount. This does not move bank funds.</p>}
        {modal === 'policy' && <><h3 className="font-semibold">Configure Service Charge</h3><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.fee_enabled} onChange={e => change('fee_enabled',e.target.checked)} />Enable service charge</label>{label('Rate (%)','rate_percent','number',{ min:0,max:100,step:'0.01' })}{label('Maximum fee (PHP, optional)','cap','text',{ required:false,inputMode:'decimal',maxLength:11 })}{label('Store approval / reference','approval_note','text',{ required:form.fee_enabled,maxLength:500 })}
          <h3 className="font-semibold">Configure Payment Rules</h3><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.digital_enabled} onChange={e => change('digital_enabled',e.target.checked)} />Allow new digital checkout when a merchant is configured</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.digital_methods === null} onChange={e => change('digital_methods',e.target.checked ? null : [])} />Use server-configured merchant methods</label>
          {form.digital_methods !== null && <fieldset className="space-y-2"><legend className="mb-2 text-sm">Allowed configured methods</legend>{data?.merchant_methods.length ? data.merchant_methods.map(method => <label key={method} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.digital_methods.includes(method)} onChange={e => change('digital_methods',e.target.checked ? [...form.digital_methods,method] : form.digital_methods.filter(m => m !== method))} />{channelLabel(method)}</label>) : <p className="text-sm">No merchant capabilities configured. Select the default above to preserve future server configuration.</p>}</fieldset>}</>}
        {!['agreement','record_subscription'].includes(modal) && <label className="block text-sm">{modal === 'verify' ? 'Verification attestation / reason' : 'Reason'}<textarea required minLength={3} maxLength={500} value={form.reason} onChange={e => change('reason',e.target.value)} className={field} rows={2} /></label>}</fieldset><button className={primary} disabled={busy}>{busy ? 'Saving...' : uncertain ? 'Retry same request' : titles[modal]}</button>{uncertain && <p role="status" className="text-sm">Retry the same request to confirm the result.</p>}</form>}
    </Dialog>}
  </div>;
}
