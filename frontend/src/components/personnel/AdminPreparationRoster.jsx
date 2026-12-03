import { useState } from 'react';
import useIncentiveResource from '../../hooks/useIncentiveResource';
import { savePreparationPersonnel } from '../../services/api';
import { workerRole } from '../../services/worker-incentives';
import RecordTable from '../admin/RecordTable';
import RecordPager from '../inventory/shared/RecordPager';
import ReportStorePicker from '../reports/ReportStorePicker';
import SupervisorDialog from '../Supervisor/SupervisorDialog';

const field = 'mt-1 w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm';
const primary = 'rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';

export default function AdminPreparationRoster() {
  const [query, setQuery] = useState({ q: '', status: 'all', store_id: '', page: 1 });
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const result = useIncentiveResource('/admin/preparation-personnel', query, revision);
  const records = result.data?.records;
  const change = (name, value) => setQuery(current => ({ ...current, page: 1, [name]: value }));
  const changeForm = (name, value) => setForm(current => ({ ...current, [name]: value }));
  function open(record) { setForm({ ...record, original_work_type: record.work_type }); setError(''); setNotice(''); }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await savePreparationPersonnel(form.store_id, form.worker_id, {
        full_name: form.full_name.trim(), work_type: form.work_type,
        ...(form.worker_id ? { status: form.status } : {}),
      });
      setNotice(data.message);
      setForm(null);
      setRevision(value => value + 1);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <section className="min-w-0 space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Picker/Packers</h2><button type="button" className={primary} onClick={() => open({ full_name: '', work_type: 'picker_packer', store_id: query.store_id })}>Add Picker/Packer</button></header>
    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
      <label className="text-sm">Search name or store<input type="search" maxLength={80} value={query.q} onChange={e => change('q', e.target.value)} className={field} /></label>
      <ReportStorePicker value={query.store_id} onChange={value => change('store_id', value)} />
      <label className="text-sm">Status<select value={query.status} onChange={e => change('status', e.target.value)} className={field}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
    </div>
    {notice && <p role="status">{notice}</p>}
    {result.loading && <p role="status">Loading store personnel...</p>}
    {result.error && <p role="alert">{result.error} <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>Retry</button></p>}
    {records && <><RecordTable columns={['Name', 'Personnel type', 'Assigned store', 'Status', 'Actions']} caption="Picker/Packer personnel">
      {records.data.map(person => <tr key={person.worker_id}><td className="max-w-60 break-words font-semibold">{person.full_name}</td><td>{workerRole(person.work_type)}</td><td className="max-w-60 break-words">{person.store_name}</td><td className="capitalize">{person.status}</td><td><button type="button" className="text-green-800 underline" onClick={() => open(person)}>Edit</button></td></tr>)}
      {records.data.length === 0 && <tr><td colSpan={5}>No matching personnel.</td></tr>}
    </RecordTable><RecordPager meta={records} noun="personnel" onChange={value => change('page', value)} /></>}
    {form && <SupervisorDialog title={form.worker_id ? 'Edit Picker/Packer' : 'Add Picker/Packer'} busy={busy} onClose={() => setForm(null)}>
      <form onSubmit={save} className="space-y-3">
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <fieldset disabled={busy} className="space-y-3">
          <label className="block text-sm">Full name<input required maxLength={150} className={field} value={form.full_name} onChange={e => changeForm('full_name', e.target.value)} /></label>
          {form.worker_id ? <p className="text-sm">Assigned store · {form.store_name}</p> : <ReportStorePicker activeOnly value={String(form.store_id)} onChange={value => changeForm('store_id', value)} />}
          {form.worker_id && form.original_work_type !== 'picker_packer' && <label className="flex gap-2 text-sm"><input type="checkbox" checked={form.work_type === 'picker_packer'} onChange={e => changeForm('work_type', e.target.checked ? 'picker_packer' : form.original_work_type)} />Set personnel type to Picker/Packer</label>}
          {form.worker_id && <label className="block text-sm">Status<select className={field} value={form.status} onChange={e => changeForm('status', e.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>}
          <button className={primary} disabled={busy || !form.store_id}>Save personnel record</button>
        </fieldset>
      </form>
    </SupervisorDialog>}
  </section>;
}
