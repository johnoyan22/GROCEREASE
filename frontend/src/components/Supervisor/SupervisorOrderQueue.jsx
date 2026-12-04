import StatusBadge from '../StatusBadge';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getSupervisorOrders, getSupervisorOrder, lookupOrderReference } from '../../services/api';
import useStorePage from '../../hooks/useStorePage';
import useBackgroundRefresh from '../../hooks/useBackgroundRefresh';
import { databaseDate } from '../../services/dates';
import InventoryPageHeader from '../inventory/shared/InventoryPageHeader';
import RecordPager from '../inventory/shared/RecordPager';
import { OrderCard } from '../orders/OrderWorkspace';
import PickupClaimModal from '../orders/PickupClaimModal';
import { OrderDocumentDialog } from '../orders/OrderReceipt';
import SupervisorDialog from './SupervisorDialog';
import RecordsSkeleton from '../RecordsSkeleton';

import { orderStatusLabels } from '../../services/operational-status';
const stamp=value=>databaseDate(value)?.toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}) || 'Not scheduled';
function OrderDetails({id,storeId,resolutionOnly,revision,onSaved,onClose,onPickup}) {
  const [response,setResponse]=useState(null),[retry,setRetry]=useState(0);
  const refresh = useCallback(() => setRetry(v => v + 1), []);
  useBackgroundRefresh(refresh);
  const key=id+':'+revision+':'+retry;
  useEffect(()=>{const controller=new AbortController();let active=true;
    getSupervisorOrder(id,{signal:controller.signal,resolutionOnly}).then(data=>{
      if(data.store?.store_id!==storeId || data.order?.store_id!==storeId)throw new Error('Your store assignment changed. Refresh this page.');
      if(active)setResponse({id,storeId,key,data,error:''});
    }).catch(error=>{if(active&&error.name!=='AbortError')setResponse(previous => ({
      id, storeId, key, error: error.message,
      data: previous?.id === id && previous.storeId === storeId && ![401,403,404].includes(error.status) ? previous.data : null,
    }));});
    return()=>{active=false;controller.abort();};
  },[id,storeId,resolutionOnly,key]);
  const current=response?.id===id && response.storeId===storeId ? response : null,order=current?.data?.order;
  return <SupervisorDialog title={(resolutionOnly?'Resolution case #':'Order #')+id} wide onClose={onClose}>
    {!current&&<RecordsSkeleton label="Loading order details..." />}
    {current?.error&&<p role="alert" className="text-sm text-red-700">{current.error} <button type="button" onClick={()=>setRetry(v=>v+1)} className="font-semibold underline">Retry details</button></p>}
    {order&&<>{order.status==='completed'&&<p className="mb-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">Already claimed. Pickup cannot be repeated.</p>}
      <OrderCard order={order} role="supervisor" workers={[]} onSaved={onSaved} onFailure={failure=>{if([401,403,404,409].includes(failure.status))setRetry(v=>v+1);}} onOpenPickup={onPickup} />
      {(order.resolution_history?.length>0||order.dispositions?.length>0)&&<section className="mt-4 rounded-xl border border-gray-200 p-4"><h3 className="font-semibold">Resolution history</h3><ol className="mt-3 space-y-3 text-sm">{order.resolution_history?.map(item=><li key={'log'+item.id}><p>{item.action.replaceAll('_',' ')} · {stamp(item.created_at)} (PH)</p><p className="whitespace-pre-wrap break-words text-gray-600">{item.reason}</p></li>)}{order.dispositions?.map(item=><li key={'disposition'+item.id}><p>{item.disposition.replaceAll('_',' ')} · {stamp(item.created_at)} (PH)</p><p className="whitespace-pre-wrap break-words text-gray-600">{item.reason}</p></li>)}</ol></section>}
    </>}
  </SupervisorDialog>;
}

export default function SupervisorOrderQueue({resolutionOnly=false}) {
  const [params,setParams]=useSearchParams();
  const validQueues=['active','all','waiting','preparing','ready','schedule_reviews'];
  const queue=resolutionOnly?'resolutions':validQueues.includes(params.get('queue'))?params.get('queue'):'active';
  const search=params.get('search')||'',status=Object.hasOwn(orderStatusLabels, params.get('status'))?params.get('status'):'';
  const page=/^[1-9][0-9]*$/.test(params.get('page')||'')?Number(params.get('page')):1;
  const caseStatus=['pending','resolved'].includes(params.get('case_status'))?params.get('case_status'):'all';
  const orders=useStorePage(getSupervisorOrders,{queue,search,status,page,case_status:caseStatus},true);
  const [notice,setNotice]=useState(''),[revision,setRevision]=useState(0),[pickup,setPickup]=useState(undefined),[documentOrder,setDocumentOrder]=useState(null),[finding,setFinding]=useState(false);
  const lookupVersion=useRef(0);
  const id=/^[1-9][0-9]*$/.test(params.get('order')||'')?Number(params.get('order')):null;
  function change(name,value){lookupVersion.current++;setFinding(false);const next=new URLSearchParams(params);value?next.set(name,String(value)):next.delete(name);if(name!=='page')next.delete('page');next.delete('order');setParams(next,{replace:name==='search'});}
  function detail(orderId){const next=new URLSearchParams(params);next.set('order',String(orderId));setParams(next);}
  function closeDetails(){const next=new URLSearchParams(params);next.delete('order');setParams(next,{replace:true});}
  function saved(message){setNotice(message);setRevision(v=>v+1);orders.reload();}
  function openPickup(order){closeDetails();setPickup(order);}
  async function findReference(){
    const token=++lookupVersion.current;setFinding(true);setNotice('');
    try{const result=await lookupOrderReference(search.trim());if(token!==lookupVersion.current)return;
      if(result.order?.store_id!==orders.store?.store_id)throw new Error('Your store assignment changed. Refresh orders.');detail(result.order.order_id);
    }catch(error){if(token===lookupVersion.current)setNotice(error.message);}finally{if(token===lookupVersion.current)setFinding(false);}
  }
  const rows=orders.data?.orders??[],meta=orders.data?.pagination;
  return <div><InventoryPageHeader title={resolutionOnly?'Return & Refund':'Orders'} description={resolutionOnly?'Unclaimed pickups and refund review cases supported by the current workflow.':'Prepare orders and confirm pickup using the store’s existing verification flow.'}>
    <button type="button" onClick={orders.reload} className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm">Refresh orders</button>
    {!resolutionOnly&&<button type="button" disabled={!orders.store||orders.loading} onClick={()=>setPickup(null)} className="rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Scan QR / pickup PIN</button>}
  </InventoryPageHeader>
    {notice&&<p role="status" className="mb-4 rounded-lg border border-gray-200 bg-white p-3 text-sm">{notice}</p>}
    <div className="mb-4 grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(200px,1fr)_auto_180px]">
      <input type="search" maxLength={100} aria-label={resolutionOnly?'Search resolution cases':'Search orders'} placeholder="Search order reference or shopper" value={search} onChange={e=>change('search',e.target.value)} className="min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm" />
      {!resolutionOnly&&<button type="button" onClick={findReference} disabled={!search.trim()||finding||!orders.store} className="rounded-lg border border-green-700 bg-white px-3 py-2.5 text-sm text-green-800 disabled:opacity-40">{finding?'Finding...':'Find exact reference'}</button>}
      {resolutionOnly?<select aria-label="Resolution status" value={caseStatus} onChange={e=>change('case_status',e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"><option value="all">All cases</option><option value="pending">Open cases</option><option value="resolved">Resolved history</option></select>:<select aria-label="Order queue" value={queue} onChange={e=>change('queue',e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm">{[['active','Active orders'],['waiting','Waiting'],['preparing','Preparing'],['ready','Ready for pickup'],['schedule_reviews','Schedule reviews'],['all','All orders / history']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>}
    </div>
    {orders.loading&&<RecordsSkeleton label={resolutionOnly?'Loading resolution cases...':'Loading orders...'} />}
    {orders.error&&<p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{orders.error} <button type="button" onClick={orders.reload} className="underline">Retry orders</button></p>}
    {orders.data&&<section aria-label={resolutionOnly?'Resolution records':'Order records'} className="overflow-hidden rounded-xl border border-gray-200 bg-white"><div className="overflow-x-auto"><table className="inventory-records w-full min-w-[960px] table-fixed text-left text-sm"><colgroup>{[16,19,24,14,12,15].map((width,index)=><col key={index} style={{width:width+'%'}} />)}</colgroup><thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600"><tr>{['Order','Shopper','Pickup window (PH)',resolutionOnly?'Case / decision':'Preparation','Payment','Next action'].map(label=><th key={label} scope="col" className="px-3 py-3 font-semibold">{label}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{rows.map(order=><tr key={order.order_id} className="align-top hover:bg-gray-50/60"><td className="px-3 py-3 text-xs font-semibold">{order.order_reference}</td><td className="break-words px-3 py-3 font-medium">{order.shopper_name}</td><td className="px-3 py-3 text-xs">{stamp(order.pickup_window_start_at)}<span className="mt-1 block text-gray-500">to {stamp(order.pickup_window_end_at)}</span></td><td className="px-3 py-3 text-xs"><StatusBadge status={resolutionOnly ? order.claim_status : order.status} />{order.operations?.needs_shortage_resolution && <p className="mt-1 font-semibold text-amber-900">Needs resolution</p>}{resolutionOnly?<p className="mt-1 text-gray-600">{order.refund_status === 'pending' ? 'Refund review pending' : order.refund_status.replaceAll('_',' ')}</p>:order.pickup_schedule_review_required&&<p className="mt-1 text-amber-800">Schedule review</p>}</td><td className="px-3 py-3 text-xs"><StatusBadge status={order.payment_status} /><p className="mt-1 text-gray-500">{order.payment_method==='cash_on_pickup'?'Cash on pickup':'Digital'}</p></td><td className="px-3 py-3"><button type="button" aria-label={(order.operations?.can_open_pickup&&!resolutionOnly?'Confirm pickup for ':'View details for ')+order.order_reference} onClick={()=>order.operations?.can_open_pickup&&!resolutionOnly?openPickup(order):detail(order.order_id)} className="rounded-lg border border-green-700 px-3 py-2 text-xs font-semibold text-green-800">{resolutionOnly?'Review case':order.operations?.can_open_pickup?'Confirm pickup':order.pickup_schedule_review_required?'Review schedule':['waiting','preparing'].includes(order.status)?'Preparation details':'View Details'}</button></td></tr>)}</tbody></table></div>{!rows.length&&<p className="p-6 text-sm text-gray-600">{resolutionOnly?'No matching return or refund cases.':'No matching orders.'}</p>}<RecordPager meta={meta} noun={resolutionOnly?'cases':'orders'} onChange={value=>change('page',value)} /></section>}
    {id&&orders.store&&<OrderDetails key={id} id={id} storeId={orders.store.store_id} resolutionOnly={resolutionOnly} revision={revision} onSaved={saved} onClose={closeDetails} onPickup={openPickup} />}
    {pickup!==undefined&&orders.store&&<PickupClaimModal storeId={orders.store.store_id} orderContext={pickup} onClose={()=>{setPickup(undefined);orders.reload();}} onDocument={orderId=>{setPickup(undefined);setDocumentOrder({id:orderId,summary:true});}} onClaimed={(order,message)=>{setPickup(undefined);saved(message);setDocumentOrder({id:order.order_id,summary:false});}} />}
    {documentOrder&&<OrderDocumentDialog orderId={documentOrder.id} role="supervisor" summary={documentOrder.summary} onClose={()=>setDocumentOrder(null)} />}
  </div>;
}
