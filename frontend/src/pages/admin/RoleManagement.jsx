import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import useIncentiveResource from '../../hooks/useIncentiveResource';
import { saveRoleAssignment } from '../../services/api';
import ReportStorePicker from '../../components/reports/ReportStorePicker';

const field='mt-1 w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm';
const button='rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
const pageButton='rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';

function RoleAssignmentDialog({ form, roles, busy, error, onChange, onClose, onSave }) {
 const ref=useRef(null), id=useId();
 useEffect(()=>{const dialog=ref.current;dialog.showModal();return()=>dialog.close();},[]);
 return <dialog ref={ref} aria-labelledby={id+'-title'} onCancel={event=>{event.preventDefault();if(!busy)onClose();}} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 backdrop:bg-black/40">
  <header className="mb-4 flex items-center justify-between gap-3"><h2 id={id+'-title'} className="text-lg font-semibold">Assign role: {form.email}</h2><button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50">Close</button></header>
  {error&&<p role="alert" className="mb-3 text-sm text-red-800">{error}</p>}
  <form onSubmit={onSave} className="space-y-3"><fieldset disabled={busy} className="space-y-3">
   <label className="block text-sm">Login role<select aria-label="Role" value={form.role} onChange={event=>onChange('role',event.target.value)} className={field}>{roles.map(role=><option key={role.slug} value={role.slug}>{role.name}</option>)}</select></label>
   {['inventory_worker','supervisor'].includes(form.role)&&<><ReportStorePicker activeOnly label="Choose an active store" value={String(form.store_id||'')} onChange={value=>onChange('store_id',value)}/><label className="flex items-start gap-2 text-sm"><input required type="checkbox" checked={form.approve_staff} onChange={event=>onChange('approve_staff',event.target.checked)}/>Approve this staff role for the selected active store</label></>}
   <label className="block text-sm">Reason<input required minLength={3} maxLength={500} value={form.reason} onChange={event=>onChange('reason',event.target.value)} className={field}/></label>
   <div className="flex justify-end gap-3 border-t border-gray-100 pt-4"><button disabled={busy||(['inventory_worker','supervisor'].includes(form.role)&&(!form.store_id||!form.approve_staff))} className={button}>Save assignment</button><button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm">Cancel</button></div>
  </fieldset></form>
 </dialog>;
}

export default function RoleManagement() {
 const [role,setRole]=useState('shopper'),[q,setQ]=useState(''),[page,setPage]=useState(1),[status,setStatus]=useState('all'),[revision,setRevision]=useState(0);
 const [form,setForm]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const result=useIncentiveResource('/admin/roles',{role,q,page,status},revision),data=result.data;
 const change=(key,value)=>setForm(f=>({...f,[key]:value,...(key==='role'?{approve_staff:false,store_id:''}:{})}));
 async function save(e){e.preventDefault();if(busy)return;setBusy(true);setError('');try{const staff=['inventory_worker','supervisor'].includes(form.role);await saveRoleAssignment(form.id,{role:form.role,expected_version:form.role_version,reason:form.reason,...(staff?{store_id:Number(form.store_id),approve_staff:form.approve_staff}:{})});setForm(null);setNotice('Role updated. The changed account must sign in again.');setRevision(v=>v+1);}catch(f){setError(f.message);setRevision(v=>v+1);}finally{setBusy(false);}}
 return <main className="max-w-7xl space-y-5"><h1 className="text-2xl font-bold">Role Management</h1>
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{data?.roles.map(r=><button key={r.slug} onClick={()=>{setRole(r.slug);setPage(1);setForm(null);}} className={'rounded-xl border bg-white p-4 text-left '+(role===r.slug?'border-green-700':'border-gray-200')}><span className="block font-semibold">{r.name}</span><span>{r.count} accounts · {r.active_count} active</span></button>)}</div>
  <p className="text-sm text-gray-600">Four built-in login roles. Cashiers, pickers and packers are separate personnel records.</p>
  <div className="flex gap-4 text-sm"><Link to="/admin/staff" className="text-green-800 underline">Staff approval and store placement</Link><Link to="/admin/accounts" className="text-green-800 underline">Account activation</Link></div>
  <div className="flex flex-wrap gap-3"><label className="min-w-56 flex-1 text-sm">Search account<input type="search" maxLength={80} value={q} onChange={e=>{setQ(e.target.value);setPage(1);}} className={field}/></label><label className="text-sm">Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}} className={field}>{['all','active','inactive'].map(v=><option key={v}>{v}</option>)}</select></label></div>
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{result.loading&&<p role="status">Loading accounts...</p>}{result.error&&<p role="alert">{result.error} <button onClick={()=>setRevision(v=>v+1)}>Retry</button></p>}
  {form&&<RoleAssignmentDialog form={form} roles={data?.roles ?? []} busy={busy} error={error} onChange={change} onClose={()=>setForm(null)} onSave={save}/>}
  {data&&<><div className="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table className="w-full min-w-[650px] text-left text-sm"><caption className="sr-only">Login accounts, assigned roles, approval status, store and management actions</caption><thead><tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">{['Account','Role','Status','Staff approval','Store','Action'].map(h=><th key={h} scope="col" className="p-3 font-semibold">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{data.records.data.map(u=><tr key={u.id} className="align-top hover:bg-slate-50/70"><td className="p-3"><p className="font-semibold text-slate-800">{u.name}</p><p className="break-all text-xs text-slate-500">{u.email}</p></td><td className="p-3 capitalize">{u.role.replaceAll('_',' ')}</td><td className="p-3">{u.status}</td><td className="p-3">{['supervisor','inventory_worker'].includes(u.role)?u.staff_approved?'Approved':'Pending':'—'}</td><td className="p-3">{u.store_name||'—'}</td><td className="p-3"><button disabled={busy||u.id===data.actor_id} onClick={()=>{setError('');setForm({...u,reason:'',approve_staff:false});}} className="rounded-lg border border-green-700 px-3 py-2 text-xs font-semibold text-green-800 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-40">Assign role</button></td></tr>)}{data.records.data.length===0&&<tr><td colSpan={6} className="p-8 text-center text-slate-500">No matching accounts.</td></tr>}</tbody></table></div><div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600"><span>Page {page} of {data.records.last_page} · {data.records.total} accounts</span><div className="flex gap-2"><button type="button" disabled={page<=1} onClick={()=>setPage(p=>p-1)} className={pageButton}>Previous</button><button type="button" disabled={page>=data.records.last_page} onClick={()=>setPage(p=>p+1)} className={pageButton}>Next</button></div></div>
  <section className="rounded-xl border border-gray-200 bg-white p-4"><h2 className="font-semibold">Capabilities (read only)</h2>{data.roles.map(r=><div key={r.slug} className="mt-3"><h3 className="font-semibold">{r.name}</h3><ul className="ml-5 list-disc">{r.capabilities.map(c=><li key={c}>{c}</li>)}</ul></div>)}</section></>}
 </main>;
}
