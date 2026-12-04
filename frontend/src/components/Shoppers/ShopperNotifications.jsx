import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { databaseDate } from '../../services/dates';
import { getOrderNotifications, readOrderNotification } from '../../services/api';
import useBackgroundRefresh from '../../hooks/useBackgroundRefresh';
import RecordsSkeleton from '../RecordsSkeleton';

export default function ShopperNotifications({ onOpenOrder }) {
  const [state,setState]=useState(null), [page,setPage]=useState(1), [version,setVersion]=useState(0), [pending,setPending]=useState(null), [writeError,setWriteError]=useState('');
  const busy=useRef(false), key=page+':'+version, loading=state?.page!==page;
  const reload=useCallback(()=>setVersion(n=>n+1),[]);
  useEffect(()=>{const controller=new AbortController();let active=true;
    getOrderNotifications({page,signal:controller.signal}).then(data=>{if(!Array.isArray(data.notifications))throw new Error('Notifications could not be read. Try again.');if(active)setState({page,data,error:''});})
      .catch(failure=>{if(active&&failure.name!=='AbortError')setState(previous=>({page,data:previous?.page===page&&![401,403,404].includes(failure.status)?previous.data:null,error:failure.message}));});
    return()=>{active=false;controller.abort();};
  },[page,key]);
  useBackgroundRefresh(reload);
  async function markRead(item, open=false){
    if(busy.current)return;
    if(item.read_at){if(open)onOpenOrder?.(item.order_id);return;}
    busy.current=true;setPending(item.id);setWriteError('');
    try{await readOrderNotification(item.id);reload();if(open)onOpenOrder?.(item.order_id);}
    catch(error){setWriteError(error.message);}finally{busy.current=false;setPending(null);}
  }
  const data=!loading?state?.data:null, error=!loading?state?.error:'', rows=data?.notifications ?? [];
  return <main className="min-w-0 space-y-4 p-4 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Notifications</h1><button type="button" disabled={loading} onClick={reload} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">Refresh</button></div>
    {loading && <RecordsSkeleton label="Loading notifications..." />}
    {(error || writeError) && <p role="alert" className="rounded-xl border border-red-200 bg-white p-4 text-sm text-red-700">{error || writeError} <button type="button" onClick={reload} className="underline">Retry notifications</button></p>}
    {data && <><p className="text-xs text-gray-600">{data.unread_count ?? rows.filter(i=>!i.read_at).length} unread</p><div className="max-w-4xl space-y-3">{rows.map(item=><article key={item.id} className={'flex min-w-0 gap-3 rounded-2xl border p-4 '+(item.read_at?'border-gray-200 bg-white':'border-green-200 bg-green-50/60')}>
      <Bell aria-hidden="true" size={20} className={'mt-1 shrink-0 '+(item.read_at?'text-gray-500':'text-green-800')} />
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h2 className="font-semibold text-gray-900">{item.order_id?'Order '+(item.order_reference || 'GE-ORD-'+String(item.order_id).padStart(8,'0')):'Store update'}</h2><span className={'text-xs '+(item.read_at?'text-gray-500':'font-bold text-green-800')}>{item.read_at?'Read':'Unread'}</span></div><p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-700">{item.message}</p><time dateTime={databaseDate(item.created_at)?.toISOString()} className="mt-2 block text-xs text-gray-500">{databaseDate(item.created_at)?.toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'})} (PH)</time>
      <div className="mt-3 flex flex-wrap gap-3">{item.order_id && onOpenOrder && <button type="button" disabled={pending!==null} onClick={()=>markRead(item,true)} className="rounded-lg bg-green-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">View order</button>}{!item.read_at && <button type="button" disabled={pending!==null} onClick={()=>markRead(item)} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-sm font-semibold text-green-800 disabled:opacity-50"><Check size={16} aria-hidden="true" />{pending===item.id?'Saving...':'Mark read'}</button>}</div></div>
    </article>)}</div>{rows.length===0 && <p className="rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-600">No order notifications yet.</p>}
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>{rows.length} notifications | Page {page}</span><div className="flex gap-2"><button type="button" disabled={page===1} onClick={()=>setPage(n=>n-1)} className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-40">Previous notifications</button><button type="button" disabled={!data.has_more} onClick={()=>setPage(n=>n+1)} className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-40">Next notifications</button></div></div></>}
  </main>;
}
