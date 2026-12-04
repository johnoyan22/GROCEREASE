import { useEffect, useRef, useState } from 'react';
import { downloadReportPdf, downloadReportCsv, generateReport, getReportOptions, getReportPreview } from '../../services/api';
import { formatCentavos } from '../../services/money';
import ReportStorePicker from './ReportStorePicker';
import ReportWorkerPicker from './ReportWorkerPicker';

const field = 'mt-1 w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm';
const button = 'rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
const time = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });
const display = (value, format) => value === null && format === 'money' ? 'Unavailable' : format === 'money' ? formatCentavos(value) : String(value ?? '');

export default function ReportsWorkspace(props) { return <ReportWorkspace key={props.role+':'+(props.initialType ?? '')+':'+(props.adminScope?.storeId ?? '')} {...props} />; }

function ReportWorkspace({ role, initialType, adminScope }) {
  const [options, setOptions] = useState(null), [filters, setFilters] = useState(null);
  const [report, setReport] = useState(null), [reportKey, setReportKey] = useState('');
  const [pages, setPages] = useState({}), [pending, setPending] = useState(false), [exporting, setExporting] = useState(false);
  const [error, setError] = useState(''), [expired, setExpired] = useState(false), [version, setVersion] = useState(0);
  const revision = useRef(0), operation = useRef(null), active = useRef(false), exportBusy = useRef(false);
  useEffect(function () {
    active.current = true;
    const controller = new AbortController();
    getReportOptions({ signal: controller.signal }).then(result => {
      if (!active.current) return;
      const types = result.types?.filter(type => !adminScope || (adminScope.storeId
        ? type.store_scope === 'required' || type.store_scope === 'optional'
        : type.store_scope !== 'required'));
      if (!types?.length) throw new Error('Report options are unavailable.');
      const first = types.some(type => type.id === initialType) ? initialType : types[0].id;
      setOptions({ ...result, types }); setFilters({ type: first, from: result.from, until: result.until, store_id: adminScope?.storeId ?? '', worker_id: '', search: '', status: 'all', account_role: 'all', worker_status: 'all', settlement: 'all', include_profit: false, mode: result.accounting_mode ?? 'actual' });
    }).catch(failure => { if (active.current && failure.name !== 'AbortError') setError(failure.message); });
    return () => { active.current = false; controller.abort(); operation.current?.abort(); };
  }, [adminScope, initialType, role, version]);
  useEffect(function () {
    if (!report) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(report.expires_at) - Date.now()));
    return () => clearTimeout(timer);
  }, [report]);
  const key = JSON.stringify(filters);
  const stale = Boolean(report) && (reportKey !== key || expired);
  const type = options?.types.find(option => option.id === filters?.type);
  const inventory = ['current_stock', 'batches', 'stock_changes', 'availability'].includes(filters?.type);
  const searchable = [...(inventory ? ['current_stock', 'batches', 'stock_changes', 'availability'] : []), 'worker_incentives', 'subscriptions', 'registered_stores', 'user_accounts'].includes(filters?.type);
  const storeScoped = ['financial', 'subscriptions', 'worker_incentives', 'cop'].includes(filters?.type);
  const modeScoped = ['financial', 'subscriptions', 'worker_incentives'].includes(filters?.type);
  const statusOptions = {
    batches: ['all', 'active', 'expired', 'depleted', 'on_hold', 'inactive', 'expiring_30'],
    stock_changes: ['all', 'approved', 'pending', 'rejected'],
    subscriptions: ['all', 'paid', 'partial', 'pending', 'overdue', 'voided'],
    registered_stores: ['all', 'active', 'inactive'],
    user_accounts: ['all', 'active', 'inactive'],
  }[filters?.type] ?? [];
  const searchLabel = inventory ? `Search product / SKU${['batches', 'stock_changes'].includes(filters?.type) ? ' / batch' : ''}`
    : filters?.type === 'subscriptions' ? 'Search store, bill or receipt'
      : filters?.type === 'registered_stores' ? 'Search store name, address or ID'
        : filters?.type === 'user_accounts' ? 'Search name, email or account ID'
          : 'Search worker name';
  function change(name, value) {
    revision.current++; operation.current?.abort(); setPending(false); setError(''); setReportKey('');
    setFilters(current => ({ ...current, [name]: value, ...(name === 'type' ? {
      status: 'all', search: '', worker_id: '', include_profit: false, account_role: 'all', worker_status: 'all', settlement: 'all',
      mode: ['financial', 'subscriptions', 'worker_incentives'].includes(value) ? options.accounting_mode ?? 'actual' : 'all',
      store_id: ['financial', 'subscriptions', 'worker_incentives', 'cop'].includes(value) ? current.store_id : '',
    } : name === 'store_id' ? { worker_id: '' } : {}) }));
  }
  function accessFailure(failure) {
    if ([401, 403, 410].includes(failure.status)) { setReport(null); setReportKey(''); setExpired(true); }
    setError(failure.message);
  }
  async function generate(event) {
    event.preventDefault(); if (pending || !filters) return;
    const current = ++revision.current, controller = new AbortController(); operation.current?.abort(); operation.current = controller;
    const chosenKey = key;
    const body = { type: filters.type,
      ...(type.period ? { from: filters.from, until: filters.until } : {}),
      ...(role === 'admin' && storeScoped && filters.store_id ? { store_id: Number(filters.store_id) } : {}),
      ...(searchable ? { search: filters.search } : {}),
      ...(statusOptions.length ? { status: filters.status } : {}),
      ...(filters.type === 'user_accounts' ? { account_role: filters.account_role } : {}),
      ...(filters.type === 'worker_incentives' ? { worker_status: filters.worker_status, settlement: filters.settlement } : {}),
      ...(filters.type === 'worker_incentives' && filters.worker_id ? { worker_id: Number(filters.worker_id) } : {}),
      ...(modeScoped && options.accounting_context !== 'demo' ? { mode: filters.mode } : {}),
      ...(filters.type === 'daily_sales' ? { include_profit: filters.include_profit } : {}),
    };
    setPending(true); setError('');
    try {
      const result = await generateReport(body, { signal: controller.signal });
      if (!active.current || current !== revision.current) return;
      setReport(result.report); setReportKey(chosenKey); setPages({}); setExpired(false);
    } catch (failure) { if (active.current && current === revision.current && failure.name !== 'AbortError') accessFailure(failure); }
    finally { if (active.current && current === revision.current) setPending(false); }
  }
  async function paginate(section, page) {
    if (!report || stale || pending) return;
    const current = ++revision.current, controller = new AbortController(); operation.current = controller;
    const next = { ...pages, [section]: page }; setPending(true); setError('');
    try {
      const result = await getReportPreview(report.id, next, { signal: controller.signal });
      if (active.current && current === revision.current) { setReport(result.report); setPages(next); }
    } catch (failure) { if (active.current && current === revision.current && failure.name !== 'AbortError') accessFailure(failure); }
    finally { if (active.current && current === revision.current) setPending(false); }
  }
  async function exportReport(format) {
    if (!report || stale || pending || exportBusy.current) return;
    exportBusy.current = true; setExporting(true); setError('');
    const current = revision.current, controller = new AbortController(); operation.current = controller;
    try {
      const { blob, filename } = await (format === 'csv' ? downloadReportCsv : downloadReportPdf)(report.id, { signal: controller.signal });
      if (!active.current || current !== revision.current) return;
      const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) { if (active.current && current === revision.current && failure.name !== 'AbortError') accessFailure(failure); }
    finally { exportBusy.current = false; if (active.current) setExporting(false); }
  }
  function quickPeriod(yesterday = false) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const date = new Date(today+'T12:00:00Z');
    if (yesterday) date.setUTCDate(date.getUTCDate()-1);
    const day = date.toISOString().slice(0, 10);
    revision.current++; operation.current?.abort(); setPending(false); setError(''); setReportKey('');
    setFilters(current => ({ ...current, from: day, until: day }));
  }
  return <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
    {!adminScope && <div><h1 className="text-2xl font-bold">Reports</h1>{options?.store && <p className="mt-2 text-sm font-semibold">{options.store.store_name}</p>}</div>}
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {!options && !error && <p role="status">Loading report options...</p>}
    {!options && error && <button type="button" onClick={() => { setError(''); setVersion(value => value + 1); }} className={button}>Retry report options</button>}
    {options && filters && <form onSubmit={generate} className="rounded-xl border border-gray-200 bg-white p-4">
      <fieldset disabled={exporting} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">Report type<select aria-label="Report type" value={filters.type} onChange={event => change('type', event.target.value)} className={field}>{options.types.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
        {type?.period && <label className="text-sm">From<input aria-label="Report from date" required type="date" value={filters.from} onChange={event => change('from', event.target.value)} className={field} /></label>}
        {type?.period && <label className="text-sm">Until<input aria-label="Report until date" required type="date" min={filters.from} value={filters.until} onChange={event => change('until', event.target.value)} className={field} /></label>}
        {role === 'admin' && storeScoped && !adminScope && <ReportStorePicker value={filters.store_id} onChange={value => change('store_id', value)} />}
        {filters.type === 'worker_incentives' && <ReportWorkerPicker role={role} store={role === 'admin' ? filters.store_id : options.store?.store_id} mode={filters.mode} demo={options.accounting_context === 'demo'} value={filters.worker_id} onChange={value => change('worker_id', value)} />}
        {searchable && <label className="text-sm">{searchLabel}<input aria-label="Report search" type="search" maxLength="100" value={filters.search} onChange={event => change('search', event.target.value)} className={field} /></label>}
        {statusOptions.length > 0 && <label className="text-sm">Status<select aria-label="Report status" value={filters.status} onChange={event => change('status', event.target.value)} className={field}>{statusOptions.map(status => <option key={status} value={status}>{status === 'expiring_30' ? 'Expiring within 30 days' : status.replaceAll('_', ' ')}</option>)}</select></label>}
        {filters.type === 'user_accounts' && <label className="text-sm">Login role<select aria-label="Account role filter" value={filters.account_role} onChange={event => change('account_role', event.target.value)} className={field}>{['all', 'admin', 'supervisor', 'inventory_worker', 'shopper'].map(value => <option key={value} value={value}>{value === 'all' ? 'All roles' : value.replaceAll('_', ' ')}</option>)}</select></label>}
        {filters.type === 'worker_incentives' && <>
          <label className="text-sm">Worker status<select aria-label="Worker status filter" value={filters.worker_status} onChange={event => change('worker_status', event.target.value)} className={field}>{['all', 'active', 'inactive'].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
          <label className="text-sm">Settlement<select aria-label="Incentive settlement filter" value={filters.settlement} onChange={event => change('settlement', event.target.value)} className={field}>{['all', 'unpaid', 'paid'].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        </>}
        {modeScoped && options.accounting_context !== 'demo' && <label className="text-sm">Accounting mode<select aria-label="Accounting mode" value={filters.mode} onChange={event => change('mode', event.target.value)} className={field}><option value="actual">Actual</option><option value="test">Test / Sandbox</option></select></label>}
        {role !== 'admin' && modeScoped && options.accounting_context === 'demo' && <p className="self-end text-sm text-gray-600">Deployment accounting mode: {options.accounting_mode === 'test' ? 'Test / Sandbox' : 'Actual'}</p>}
      </fieldset>
      {filters.type !== 'daily_sales' && <p className="mt-4 text-xs text-gray-600">{type?.period ? 'Philippine dates. Maximum 93 days.' : 'Current snapshot.'}</p>}
      {filters.type === 'daily_sales' && <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" checked={filters.include_profit} disabled={exporting} onChange={event => change('include_profit', event.target.checked)} />Include costs and estimated gross profit</label>}
      {filters.type === 'daily_sales' && <div className="mt-3 flex flex-wrap gap-3"><button type="button" disabled={exporting} onClick={() => quickPeriod()} className="rounded-lg border px-3 py-2 text-sm">Today</button><button type="button" disabled={exporting} onClick={() => quickPeriod(true)} className="rounded-lg border px-3 py-2 text-sm">Yesterday</button></div>}
      <div className="mt-4 flex flex-wrap gap-3"><button disabled={pending || exporting} className={button}>{pending ? 'Loading report...' : 'Generate Report'}</button><button type="button" disabled={!report || stale || pending || exporting} onClick={() => exportReport("pdf")} className="rounded-lg border border-green-700 px-4 py-2.5 text-sm font-semibold text-green-800 disabled:opacity-50">{exporting ? 'Exporting...' : 'Export PDF'}</button><button type="button" disabled={!report || stale || pending || exporting} onClick={() => exportReport('csv')} className="rounded-lg border border-green-700 px-4 py-2.5 text-sm font-semibold text-green-800 disabled:opacity-50">Export CSV</button></div>
    </form>}
    {stale && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{expired ? 'This report expired. Generate again before exporting.' : 'Filters changed. This preview is stale; generate the report again before exporting.'}</p>}
    {report && <section aria-label="Generated report" className="min-w-0 space-y-4 border border-black bg-white p-4 text-black sm:p-5">
      <div className="border-b border-black pb-3">
        <h2 className="text-lg font-bold">{report.title}</h2>
        <p className="mt-1 text-sm">Store: {report.store_label}</p>
        <p className="mt-1 text-xs">{report.filters.from ? 'Date range: '+report.filters.from+' to '+report.filters.until+' (PH)' : 'Current as of: '+time.format(new Date(report.generated_at))+' (PH)'}</p>
        <p className="mt-1 text-xs">Generated by: {report.generated_by} ({report.role.replaceAll('_', ' ')}){report.filters.from ? ' | '+time.format(new Date(report.generated_at))+' (PH)' : ''}</p>
        {Object.entries(report.filters).filter(([name,value]) => ['search', 'status', 'account_role', 'worker_status', 'settlement', 'worker_id'].includes(name) && value && value !== 'all').map(([name,value]) => <p key={name} className="mt-1 text-xs">{name.replaceAll('_', ' ')}: {String(value).replaceAll('_', ' ')}</p>)}
        {report.filters.mode && <p className="mt-1 text-xs">Accounting mode: {({actual:'Actual',test:'Test / Sandbox',legacy:'Legacy / unclassified',all:'All modes'}[report.filters.mode] || report.filters.mode)}</p>}
      </div>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">{report.metrics.filter(metric => metric.visible !== false).map(metric => <div key={metric.label} className="flex flex-wrap gap-x-2 text-sm"><dt className="font-semibold">{metric.label_short ?? metric.label}:</dt><dd>{display(metric.value, metric.format)}</dd></div>)}</dl>
      {report.sections.filter(section => section.visible !== false).map(section => <section key={section.key} className="min-w-0">
        <h3 className="font-semibold">{section.title_short ?? section.title}</h3>
        {section.date_basis && <p className="my-1 text-xs">{section.date_basis}</p>}
        {section.row_count === 0 ? <p className="py-3 text-sm">No matching records.</p> : <>
          <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[580px] border-collapse text-left text-xs"><thead><tr>{section.columns.map(column => <th scope="col" key={column.key} className="border border-black px-2 py-2">{column.label}</th>)}</tr></thead><tbody>{section.rows.map((row,index) => <tr key={index}>{section.columns.map(column => <td key={column.key} className="max-w-xs break-words border border-black px-2 py-2">{display(row[column.key], column.format)}</td>)}</tr>)}</tbody></table></div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs"><p>{section.row_count} rows | Page {section.page} of {section.last_page}</p><div className="flex gap-2"><button type="button" aria-label={'Previous '+section.title+' page'} disabled={section.page <= 1 || pending || stale || exporting} onClick={() => paginate(section.key, section.page-1)} className="rounded border border-black px-3 py-2 disabled:opacity-50">Previous</button><button type="button" aria-label={'Next '+section.title+' page'} disabled={section.page >= section.last_page || pending || stale || exporting} onClick={() => paginate(section.key, section.page+1)} className="rounded border border-black px-3 py-2 disabled:opacity-50">Next</button></div></div>
        </>}
      </section>)}
      {(report.display_notes ?? report.notes).map((note,index) => <p key={index} className="text-xs">{note}</p>)}
    </section>}
  </div>;
}
