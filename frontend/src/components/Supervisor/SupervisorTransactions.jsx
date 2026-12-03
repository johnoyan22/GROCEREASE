import StatusBadge from '../StatusBadge';
import { useEffect, useState } from 'react';
import { getTransactionRecords } from '../../services/api';
import { databaseDate, philippineDay } from '../../services/dates';
import { recordPage } from '../../services/inventory-records';
import InventoryPageHeader from '../inventory/shared/InventoryPageHeader';
import RecordPager from '../inventory/shared/RecordPager';
import { OrderDocumentDialog } from '../orders/OrderReceipt';

const money=new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
export default function SupervisorTransactions() {
  const [state,setState]=useState({loading:true,rows:[],error:''}),[revision,setRevision]=useState(0);
  const [search,setSearch]=useState(''),[from,setFrom]=useState(''),[until,setUntil]=useState(''),[page,setPage]=useState(1),[receipt,setReceipt]=useState(null);
  useEffect(()=>{let active=true;const controller=new AbortController();
    getTransactionRecords('supervisor',{signal:controller.signal}).then(result=>{if(active)setState({loading:false,rows:result.transactions,error:''});}).catch(error=>{if(active&&error.name!=='AbortError')setState({loading:false,rows:[],error:error.message});});
    return()=>{active=false;controller.abort();};
  },[revision]);
  function refresh(){setState({loading:true,rows:[],error:''});setRevision(value=>value+1);}
  const filtered=state.rows.filter(row=>{const day=philippineDay(row.confirmed_at);return (!from||day>=from)&&(!until||day<=until)&&[row.order_id,row.order_reference,row.shopper_name,row.payment_method].join(' ').toLowerCase().includes(search.trim().toLowerCase());});
  const meta=recordPage(filtered.length,page),rows=filtered.slice(meta.from-1,meta.to);
  return <div><InventoryPageHeader title="Transactions" description="Confirmed payments and physical handovers."><button type="button" onClick={refresh} className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm">Refresh transactions</button></InventoryPageHeader>
    <div className="mb-4 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_180px]"><input type="search" aria-label="Search transactions" placeholder="Search order or shopper" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} className="min-w-0 rounded-lg border border-gray-300 bg-white p-2.5 text-sm" /><label className="text-xs">From<input type="date" aria-label="Payment report from date" value={from} onChange={e=>{setFrom(e.target.value);setPage(1);}} className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-2 text-sm" /></label><label className="text-xs">Until<input type="date" aria-label="Payment report until date" min={from} value={until} onChange={e=>{setUntil(e.target.value);setPage(1);}} className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-2 text-sm" /></label></div>
    {state.loading&&<p role="status">Loading transactions...</p>}{state.error&&<p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {!state.loading&&!state.error&&<section className="overflow-hidden rounded-xl border border-gray-200 bg-white"><div className="overflow-x-auto"><table className="inventory-records w-full min-w-[900px] text-left text-sm"><thead className="border-b bg-gray-50 text-xs text-gray-600"><tr>{['Order / shopper','Confirmed (PH)','Payment','Groceries','Service fee','Paid','Handover / refund','Receipt'].map(label=><th key={label} scope="col" className="px-3 py-3 font-semibold">{label}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{rows.map(row=><tr key={row.transaction_id} className="align-top"><td className="max-w-48 break-words px-3 py-3"><p className="text-xs font-semibold">{row.order_reference||'GE-ORD-'+String(row.order_id).padStart(8,'0')}</p><p className="mt-1">{row.shopper_name}</p></td><td className="px-3 py-3 text-xs">{databaseDate(row.confirmed_at)?.toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'})}</td><td className="px-3 py-3 text-xs">{row.payment_method==='cash_on_pickup'?'Cash on pickup':row.payment_method}<div className="mt-1"><StatusBadge status={row.payment_status} /></div></td>{['subtotal_centavos','service_fee_centavos','amount_centavos'].map(key=><td key={key} className="px-3 py-3 text-right tabular-nums">{money.format(row[key]/100)}</td>)}<td className="px-3 py-3 text-xs"><StatusBadge status={row.handed_over_at ? 'completed' : 'pending'} label={row.handed_over_at ? 'Recorded' : undefined} /><p className="mt-1">{row.refund_status.replaceAll('_',' ')}</p></td><td className="px-3 py-3">{row.status==='completed'&&row.handed_over_at&&<button type="button" onClick={()=>setReceipt(row.order_id)} className="rounded-lg border border-gray-300 px-3 py-2 text-xs">View Receipt</button>}</td></tr>)}</tbody></table></div>{!rows.length&&<p className="p-6 text-sm text-gray-600">No confirmed transactions match this view.</p>}<RecordPager meta={meta} noun="transactions" onChange={setPage} /></section>}
    {receipt&&<OrderDocumentDialog orderId={receipt} role="supervisor" onClose={()=>setReceipt(null)} />}
  </div>;
}
