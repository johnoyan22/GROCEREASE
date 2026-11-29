import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import useInventoryRequests from '../../../hooks/useInventoryRequests';
import InventoryPageHeader from '../shared/InventoryPageHeader';
import RecordPager from '../shared/RecordPager';
import { recordPage } from '../../../services/inventory-records';
import { databaseDate } from '../../../services/dates';
import { formatCentavos } from '../../../services/money';

const stamp=value=>databaseDate(value)?.toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}) || 'Not recorded';
const statusClass={pending:'bg-amber-50 text-amber-900',approved:'bg-green-50 text-green-800',rejected:'bg-red-50 text-red-700'};
function RequestDetails({ row, addition, onClose }) {
  const dialog=useRef(null);
  useEffect(()=>{const element=dialog.current, previous=document.activeElement;element.showModal();return()=>{element.close();if(previous?.isConnected)previous.focus({preventScroll:true});};},[]);
  return <dialog ref={dialog} aria-labelledby="inventory-request-title" onCancel={e=>{e.preventDefault();onClose();}} className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 text-gray-800 backdrop:bg-black/40">
    <div className="flex items-start justify-between gap-3"><h2 id="inventory-request-title" className="text-lg font-bold">{addition?'Stock addition':'Count correction'} #{row.id}</h2><button type="button" onClick={onClose} className="rounded-lg border px-3 py-2 text-sm">Close</button></div>
    <h3 className="mt-4 break-words font-semibold">{row.product_name} {row.size}</h3><p className="mt-1 break-all text-xs text-gray-500">{row.sku}</p>
    <dl className="mt-4 space-y-3 text-sm"><div><dt className="text-gray-500">Status</dt><dd className="font-semibold capitalize">{row.status}</dd></div>
      {!addition&&<div><dt className="text-gray-500">Batch</dt><dd>{row.is_legacy?'Historical whole-product correction':row.batch_no}</dd></div>}
      <div><dt className="text-gray-500">Received / expiry</dt><dd>{row.received_date || 'Unknown'} / {row.expiry_date || 'Unknown or not applicable'}</dd></div>
      <div><dt className="text-gray-500">{addition?'Quantity to add':'Recorded → requested'}</dt><dd className="font-semibold">{addition?row.quantity:row.is_legacy?`${row.observed_hard_stock_qty} → ${row.requested_hard_stock_qty}`:`${row.observed_remaining_quantity} → ${row.requested_remaining_quantity}`} {row.selling_unit || 'units'}</dd></div>
      {!addition&&!row.is_legacy&&<div><dt className="text-gray-500">Current remaining / allocated</dt><dd>{row.current_remaining_quantity} / {row.current_allocated_quantity} · Allocated at submission: {row.observed_allocated_quantity}</dd></div>}
      <div><dt className="text-gray-500">{addition?'Description':'Reason'}</dt><dd className="mt-1 whitespace-pre-wrap break-words">{addition?row.description:row.reason}</dd></div>
      {addition&&<div><dt className="text-gray-500">Unit purchase cost</dt><dd>{row.unit_purchase_cost_centavos==null?'Not recorded':formatCentavos(row.unit_purchase_cost_centavos)}</dd></div>}
      <div><dt className="text-gray-500">Submitted</dt><dd>{stamp(row.created_at)} (PH) · {row.requested_by_name || 'User #'+row.requested_by_user_id}</dd></div>
      {row.decided_at&&<div><dt className="text-gray-500">Decision</dt><dd>{stamp(row.decided_at)} (PH) · {row.decided_by_name || 'User #'+row.decided_by_user_id}<p className="mt-1 whitespace-pre-wrap break-words">{row.decision_note}</p></dd></div>}
    </dl>
    {!addition&&row.is_stale&&<p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Stock changed after submission. Ask your Supervisor to reject this request, then submit a fresh count.</p>}
    {!addition&&row.status==='pending'&&row.reconciliation_required&&<p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Reconciliation required: this count conflicts with reserved stock. Approval is blocked; orders and reservations remain unchanged.</p>}
  </dialog>;
}

export default function InventoryStockRequests({ section, onSectionChange }) {
  const requests=useInventoryRequests(), location=useLocation(), data=requests.data;
  const scope=location.key+':'+section;
  const [filters,setFilters]=useState({scope,search:'',status:'',page:1}), [selected,setSelected]=useState(null);
  const current=filters.scope===scope?filters:{scope,search:'',status:'',page:1};
  const addition=section==='addition', source=(addition?data?.receipts:data?.adjustments)??[];
  const rows=source.filter(row=>[row.id,row.product_name,row.sku,row.batch_no,row.reason,row.description,row.requested_by_name].join(' ').toLowerCase().includes(current.search.toLowerCase())&&(!current.status||row.status===current.status));
  const meta=recordPage(rows.length,current.page);
  const detail=selected?.scope===scope&&selected.store===data?.store?.store_id?source.find(row=>row.id===selected.id):null;
  function filter(name,value){setFilters({...current,[name]:value,page:1});}
  function selectSection(next) {
    if(next===section)return;
    setFilters({scope:'',search:'',status:'',page:1});setSelected(null);onSectionChange(next);
  }
  return <div><InventoryPageHeader title="Stock Requests" description="Track submitted additions and batch count corrections."><button type="button" onClick={requests.reload} className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm">Refresh</button></InventoryPageHeader>
    <div role="tablist" aria-label="Stock request sections" onKeyDown={event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?'addition':event.key==='End'?'correction':section==='addition'?'correction':'addition';selectSection(next);document.getElementById('request-tab-'+next)?.focus();}}} className="mb-4 flex flex-wrap gap-2 border-b border-gray-200">{[['addition','Stock Additions'],['correction','Count Corrections']].map(([value,label])=><button key={value} id={'request-tab-'+value} type="button" role="tab" tabIndex={section===value?0:-1} aria-selected={section===value} aria-controls={'request-panel-'+value} onClick={()=>selectSection(value)} className={'border-b-2 px-4 py-3 text-sm font-semibold '+(section===value?'border-green-700 text-green-800':'border-transparent text-gray-600 hover:text-green-800')}>{label}</button>)}</div>
    <section role="tabpanel" id={'request-panel-'+section} aria-labelledby={'request-tab-'+section}>
      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]"><input type="search" aria-label={addition?'Search stock additions':'Search correction requests'} value={current.search} onChange={e=>filter('search',e.target.value)} placeholder="Search request, product, SKU or batch" className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm" /><select aria-label={addition?'Addition status':'Correction status'} value={current.status} onChange={e=>filter('status',e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"><option value="">All statuses</option>{['pending','approved','rejected'].map(value=><option key={value} value={value}>{value[0].toUpperCase()+value.slice(1)}</option>)}</select></div>
      {requests.loading&&<p role="status" className="p-5 text-sm text-gray-600">Loading stock requests...</p>}
      {data?.error&&<p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">{data.error} <button type="button" onClick={requests.reload} className="font-semibold underline">Retry requests</button></p>}
      {data?.store&&<section className="overflow-hidden rounded-xl border border-gray-200 bg-white"><div className="overflow-x-auto"><table className="inventory-records w-full min-w-[900px] table-fixed text-left text-sm"><thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600"><tr>{['Request','Product / SKU',addition?'Quantity':'Batch No.',addition?'Received / Expiry':'Recorded → Requested','Status','Submitted (PH)','Actions'].map((label,index)=><th key={label} scope="col" className={'px-3 py-3 font-semibold '+(index===1?'w-[24%] ':'')+(label==='Quantity'||label==='Recorded → Requested'?'text-right':'')}>{label}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{rows.slice(meta.from?meta.from-1:0,meta.to).map(row=><tr key={row.id} className="align-top hover:bg-gray-50/60"><td className="px-3 py-3 font-semibold">#{row.id}</td><td className="px-3 py-3"><p className="break-words font-semibold">{row.product_name}</p><p className="mt-1 break-all text-xs text-gray-500">{row.sku}</p></td><td className={'px-3 py-3 '+(addition?'text-right tabular-nums':'text-xs font-semibold')}>{addition?<>{row.quantity}<span className="mt-1 block text-xs text-gray-500">{row.selling_unit || 'units'}</span></>:row.is_legacy?'Historical':row.batch_no}</td><td className={'px-3 py-3 text-xs '+(!addition?'text-right tabular-nums':'')}>{addition?<>{row.received_date || 'Unknown'}<span className="mt-1 block text-gray-500">{row.expiry_date || 'Not applicable'}</span></>:<>{row.is_legacy?row.observed_hard_stock_qty:row.observed_remaining_quantity} → {row.is_legacy?row.requested_hard_stock_qty:row.requested_remaining_quantity}<span className="mt-1 block text-gray-500">{row.quantity_change>0?'+':''}{row.quantity_change} {row.selling_unit || 'units'}</span></>}</td><td className="px-3 py-3"><span className={'inline-block rounded-md px-2 py-1 text-xs font-semibold capitalize '+(statusClass[row.status]||'bg-gray-100')}>{row.status}</span>{row.is_stale&&<span className="mt-1 block text-xs text-amber-800">Recount needed</span>}{row.reconciliation_required&&<span className="mt-1 block text-xs text-amber-800">Reservation conflict</span>}</td><td className="px-3 py-3 text-xs text-gray-600">{stamp(row.created_at)}</td><td className="px-3 py-3"><button type="button" aria-label={'View '+(addition?'addition':'correction')+' request #'+row.id} onClick={()=>setSelected({scope,store:data.store.store_id,id:row.id})} className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold">View Details</button></td></tr>)}</tbody></table></div>{!rows.length&&<p className="p-6 text-sm text-gray-600">No matching {addition?'stock additions':'correction requests'}.</p>}<RecordPager meta={meta} noun="requests" onChange={page=>setFilters({...current,page})} /></section>}
    </section>{detail&&<RequestDetails row={detail} addition={addition} onClose={()=>setSelected(null)} />}
  </div>;
}
