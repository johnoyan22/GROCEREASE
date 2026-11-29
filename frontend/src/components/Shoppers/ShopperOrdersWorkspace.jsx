import { useState } from 'react';
import useOrders from '../../hooks/useOrders';
import ShopperOrderCard from './ShopperOrderCard';

export default function ShopperOrdersWorkspace({ title='My Orders', finalOnly=false, targetOrder }) {
  const orders=useOrders('shopper');
  const [search,setSearch]=useState(()=>/^[1-9][0-9]*$/.test(targetOrder ?? '')?'GE-ORD-'+String(targetOrder).padStart(8,'0'):''), [status,setStatus]=useState(''), [page,setPage]=useState(1), [notice,setNotice]=useState('');
  const rows=orders.orders.filter(o=>(!finalOnly || ['completed','canceled'].includes(o.status)) && (!status || o.status===status) && [o.order_reference,o.order_id,o.store_name].join(' ').toLowerCase().includes(search.toLowerCase()));
  const last=Math.max(1,Math.ceil(rows.length/10)), current=Math.min(page,last);
  function saved(message){setNotice(message);orders.reload();}
  return <section aria-busy={orders.loading} className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">{title}</h1><button type="button" onClick={orders.reload} disabled={orders.loading} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">Refresh orders</button></div>
    {notice && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    {orders.cop && (!orders.cop.allowed || orders.cop.strike_count>0) && <details className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm"><summary className="cursor-pointer font-semibold">Cash on Pickup access</summary><p className="mt-2">{orders.cop.reason}</p><p>Current-cycle strikes: {orders.cop.strike_count} · Lifetime: {orders.cop.lifetime_strike_count ?? orders.cop.strike_count}</p>{orders.cop.disabled_until && <p>Until {new Date(orders.cop.disabled_until).toLocaleString('en-PH',{timeZone:'Asia/Manila'})}</p>}</details>}
    <div className="grid gap-3 sm:grid-cols-[1fr_200px]"><input aria-label="Search orders" type="search" placeholder="Order reference or supermarket" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} className="rounded-lg border border-gray-300 bg-white p-3 text-sm" /><select aria-label="Order status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}} className="rounded-lg border border-gray-300 bg-white p-3 text-sm"><option value="">All statuses</option>{[['waiting','Waiting'],['preparing','Preparing'],['ready_for_pickup','Ready for pickup'],['completed','Completed'],['canceled','Canceled']].map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></div>
    {orders.loading && <p role="status" className="text-sm text-gray-600">Loading orders...</p>}
    {orders.error && <p role="alert" className="rounded-xl border border-red-200 bg-white p-4 text-sm text-red-700">{orders.error} <button type="button" onClick={orders.reload} className="underline">Retry orders</button></p>}
    {!orders.error && <div className="grid min-w-0 gap-4 xl:grid-cols-2">{rows.slice((current-1)*10,current*10).map(order=><ShopperOrderCard key={order.order_id} order={order} onSaved={saved} onFailure={failure=>{if([401,403,404,409].includes(failure.status))orders.reload();}} />)}</div>}
    {!orders.loading && !orders.error && rows.length===0 && <p className="rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-600">No matching orders.</p>}
    {!orders.error && !orders.loading && <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>{rows.length} orders · Page {current} of {last}</span><div className="flex gap-2"><button type="button" disabled={current<=1} onClick={()=>setPage(current-1)} className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-40">Previous orders</button><button type="button" disabled={current>=last} onClick={()=>setPage(current+1)} className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-40">Next orders</button></div></div>}
  </section>;
}
