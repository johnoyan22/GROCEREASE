import RecordTable from '../admin/RecordTable';
import StatusBadge from '../StatusBadge';
import RecordPager from '../inventory/shared/RecordPager';
import { useState } from 'react';
import useIncentiveResource from '../../hooks/useIncentiveResource';
import { saveCashier } from '../../services/api';
import ReportStorePicker from '../reports/ReportStorePicker';

const field='mt-1 w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm';
const button='rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
export default function CashierRoster({ role='supervisor', embedded=false, expectedStoreId=null, showAddButton=!embedded }) {
  const admin=role==='admin';
  const [store,setStore]=useState(''),[q,setQ]=useState(''),[status,setStatus]=useState('all'),[page,setPage]=useState(1),[revision,setRevision]=useState(0);
  const [form,setForm]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const result=useIncentiveResource('/'+role+'/cashiers',{...(admin&&store?{store_id:store}:{}),q,status,page},revision);
  const storeChanged=!admin && expectedStoreId!==null && result.data && Number(result.data.store_id)!==Number(expectedStoreId);
  const records=storeChanged?null:result.data?.records;
  const change=(name,value)=>setForm(f=>({...f,[name]:value}));
  async function save(event) {
    event.preventDefault();if(busy)return;setBusy(true);setError('');
    const body = { full_name: form.full_name.trim() };
    if (form.id) Object.assign(body, { status: form.status, reason: form.reason, expected_version: form.version });
    if (admin) body.store_id = Number(form.store_id);
    try {await saveCashier(role,form.id,body);setForm(null);setNotice('Cashier saved.');setRevision(v=>v+1);}
    catch(e){setError(e.message+' Check the roster before repeating an uncertain creation.');setRevision(v=>v+1);}finally{setBusy(false);}
  }
  return <section className="mx-auto max-w-7xl space-y-4">{!embedded && <h1 className="text-2xl font-bold">Cashier Personnel</h1>}{embedded && <h2 className="text-lg font-semibold">Cashiers</h2>}<p className="text-sm text-gray-600">Store cash collection personnel. Cashiers have no login.</p>
    {admin&&<ReportStorePicker value={store} onChange={v=>{setStore(v);setPage(1);setForm(null);}} />}
    <div className="flex flex-wrap items-end gap-3"><label className="min-w-56 flex-1 text-sm">Search name or code<input type="search" maxLength={80} value={q} onChange={e=>{setQ(e.target.value);setPage(1);}} className={field}/></label><label className="text-sm">Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}} className={field}>{['all','active','inactive'].map(v=><option key={v}>{v}</option>)}</select></label><button type="button" disabled={result.loading} onClick={()=>setRevision(v=>v+1)} className={field}>Refresh cashiers</button>{!admin && showAddButton && <button type="button" className={button} disabled={busy||result.loading||!result.data||storeChanged} onClick={()=>{setError('');setNotice('');setRevision(v=>v+1);setForm({full_name:''});}}>+ Add Cashier</button>}</div>
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{storeChanged&&<p role="alert">Your store assignment changed. Refresh Store Workers before managing cashiers.</p>}{result.loading&&<p role="status">Loading cashiers...</p>}{result.error&&<p role="alert">{result.error} <button onClick={()=>setRevision(v=>v+1)}>Retry</button></p>}
    {form && !storeChanged && <form onSubmit={save} className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
      <h2 className="font-semibold">{form.id ? 'Edit cashier' : 'Add cashier'}</h2>
      <fieldset disabled={busy || result.loading || !result.data} className="space-y-3">
        <label className="block text-sm">Full name<input required maxLength={150} value={form.full_name} onChange={e=>change('full_name',e.target.value)} className={field}/></label>
        {form.id && <>
          {admin && <ReportStorePicker activeOnly label="Choose an active store" value={String(form.store_id)} onChange={v=>change('store_id',v)} />}
          <label className="block text-sm">Status<select value={form.status} onChange={e=>change('status',e.target.value)} className={field}><option>active</option><option>inactive</option></select></label>
          <label className="block text-sm">Reason<input required minLength={3} maxLength={500} value={form.reason} onChange={e=>change('reason',e.target.value)} className={field}/></label>
        </>}
        <div className="flex gap-3"><button className={button} disabled={!form.full_name.trim() || (admin && !form.store_id)}>Save cashier</button><button type="button" onClick={()=>setForm(null)}>Cancel</button></div>
      </fieldset>
    </form>}
    {records && <><RecordTable columns={['Name','Personnel type','Assigned store','Status','Actions']} caption="Cashier personnel">
      {records.data.map(c => <tr key={c.id}>
        <td className="max-w-60 break-words font-semibold">{c.full_name}<p className="break-all text-xs font-normal text-gray-500">{c.code}</p></td>
        <td>Cashier</td><td className="max-w-60 break-words">{c.store_name}</td>
        <td><StatusBadge status={c.status} />{c.superseded_at && <p className="mt-1 text-xs text-gray-600">Reassigned</p>}</td>
        <td><button type="button" disabled={busy || Boolean(c.superseded_at)} className="text-green-800 underline disabled:opacity-40" onClick={() => { setError(''); setForm({ ...c, reason: '' }); }}>Edit</button></td>
      </tr>)}
      {records.data.length === 0 && <tr><td colSpan={5}>No matching cashiers.</td></tr>}
    </RecordTable><RecordPager meta={records} noun="cashiers" onChange={setPage} /></>}
  </section>;
}
