import { useEffect, useState } from 'react';
import { getIncentiveResource } from '../../services/api';

export default function CashierPicker({ storeId, value, onChange, disabled }) {
  const [q,setQ]=useState(''),[page,setPage]=useState(1),[revision,setRevision]=useState(0),[result,setResult]=useState(null);
  const key=storeId+':'+q+':'+page+':'+revision;
  useEffect(()=>{const controller=new AbortController();getIncentiveResource('/supervisor/cashiers',{q,page,status:'active'},{signal:controller.signal}).then(data=>{if(Number(data.store_id)!==Number(storeId))throw new Error('Store assignment changed. Close pickup and refresh Orders.');if(!controller.signal.aborted)setResult({key,data});}).catch(error=>{if(!controller.signal.aborted)setResult({key,error:error.message});});return()=>controller.abort();},[key,q,page,storeId]);
  const current=result?.key===key?result:null;
  return <div className="space-y-2"><label className="block">Find cashier<input type="search" value={q} disabled={disabled} maxLength={80} onChange={e=>{setQ(e.target.value);setPage(1);onChange('');}} className="mt-1 w-full rounded-lg border p-2" /></label>
    {!current&&<p role="status">Loading cashiers...</p>}{current?.error&&<p role="alert">{current.error} <button type="button" onClick={()=>{onChange('');setRevision(v=>v+1);}}>Retry</button></p>}
    {current?.data&&<><label className="block">Cashier<select aria-label="Cashier" required disabled={disabled} value={value} onChange={e=>onChange(e.target.value)} className="mt-1 w-full rounded-lg border p-2"><option value="">Select cashier</option>{current.data.records.data.map(c=><option key={c.id} value={c.id}>{c.full_name} · {c.code}</option>)}</select></label>
      {current.data.records.total===0&&<p>No active matching cashier. <a href="/supervisor/workers?cashiers=1" className="text-green-800 underline">Manage cashiers</a></p>}
      {current.data.records.last_page>1&&<div className="flex gap-3"><button type="button" disabled={disabled||page<=1} onClick={()=>{setPage(p=>p-1);onChange('');}}>Previous cashiers</button><button type="button" disabled={disabled||page>=current.data.records.last_page} onClick={()=>{setPage(p=>p+1);onChange('');}}>Next cashiers</button></div>}</>}
  </div>;
}
