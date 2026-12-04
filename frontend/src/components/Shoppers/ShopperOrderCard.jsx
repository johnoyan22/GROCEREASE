import { useRef, useState } from 'react';
import { cancelShopperOrder } from '../../services/api';
import { shopperOrderState } from '../../services/shopper-order';
import { databaseDate } from '../../services/dates';
import { operationalStatus } from '../../services/operational-status';
import StoreLogo from '../StoreLogo';
import ShopperOrderProgress from './ShopperOrderProgress';
import ShopperSubstitutions from './ShopperSubstitutions';
import OrderPayment from '../orders/OrderPayment';
import OrderPickup from '../orders/OrderPickup';
import OrderReceipt from '../orders/OrderReceipt';

const money = new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
const stamp = value => value ? new Intl.DateTimeFormat('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}).format(databaseDate(value)) : 'Not scheduled';
export default function ShopperOrderCard({ order, onSaved, onFailure }) {
  const [reason,setReason] = useState(''), [error,setError] = useState(''), [pending,setPending] = useState(false), busy=useRef(false);
  const [cancellationPending, setCancellationPending] = useState(false);
  const state = shopperOrderState(order), items=order.items ?? [];
  async function cancel(event) {
    event.preventDefault(); if(busy.current)return;
    if(!reason.trim()){setError('Enter a cancellation reason.');return;}
    if(!window.confirm('Cancel this Waiting order and release its reserved items?'))return;
    busy.current=true;setPending(true);setError('');setCancellationPending(false);
    try {const result=await cancelShopperOrder(order.order_id,reason.trim());onSaved(result.message);}
    catch(failure){
      setCancellationPending(order.payment_method === 'digital' && (!failure.status || failure.status === 409 || failure.status >= 500));
      setError(failure.message);
      onFailure(failure);
    }finally{busy.current=false;setPending(false);}
  }
  return <article aria-label={order.order_reference} className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
    <header className="flex items-start gap-3"><StoreLogo store={{store_name:order.store_name,logo_url:order.store_logo_url}} /><div className="min-w-0"><h2 className="break-words font-bold">{order.store_name}</h2><p className="mt-1 text-xs text-gray-600">{order.order_reference}</p></div></header>
    <ShopperOrderProgress order={order} />
    <ShopperSubstitutions order={order} onSaved={onSaved} onFailure={onFailure} />
    <dl className="space-y-2 border-y border-gray-100 py-3 text-sm"><div><dt className="text-xs text-gray-500">Pickup window · Philippine time</dt><dd className="mt-1 font-semibold">{order.pickup_window_start_at ? stamp(order.pickup_window_start_at)+' – '+stamp(order.pickup_window_end_at) : 'Pickup schedule unavailable'}</dd></div><div className="flex flex-wrap justify-between gap-2"><dt>Payment</dt><dd className="font-semibold">{order.payment_status==='unpaid' && order.payment_method==='cash_on_pickup' && order.status!=='canceled' ? 'Pay on pickup' : operationalStatus(order.payment_status)[0]}</dd></div><div className="flex flex-wrap justify-between gap-2 text-base font-bold"><dt>Total</dt><dd>{money.format(order.total_centavos/100)}</dd></div></dl>
    {order.pickup_schedule_review_required && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">The store must review your pickup schedule before release. Your saved window is unchanged. Contact the store.</p>}
    {['no_show','unclaimed_pending_resolution'].includes(order.claim_status) && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{order.unclaimed_reason || 'The pickup deadline passed. Contact the store for resolution.'}{order.refund_status && !['none','not_required'].includes(order.refund_status) ? ' Refund: '+order.refund_status.replaceAll('_',' ')+'.' : ''}</p>}
    {order.payment_method==='digital' && order.payment_status!=='paid' && order.status==='waiting' ? <OrderPayment order={order} onSaved={onSaved} /> : order.payment_method==='digital' && <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Payment details</summary><OrderPayment order={order} onSaved={onSaved} /></details>}
    {state.step===2 && <OrderPickup order={order} role="shopper" compact onFailure={onFailure} />}
    <details className="mt-4 rounded-lg border border-gray-200 p-3 text-sm"><summary className="cursor-pointer font-semibold">{items.reduce((n,i)=>n+i.quantity,0)} items · Price breakdown</summary><ul className="mt-2 divide-y divide-gray-100">{items.map(item=><li key={item.order_item_id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-3"><span className="break-words font-semibold">{item.product_name} {item.size}</span><span className="text-right font-semibold">{money.format(item.line_total_centavos/100)}</span><span className="col-span-2 text-xs text-gray-600">{item.quantity} × {money.format(item.unit_price_centavos/100)}</span></li>)}</ul><dl className="space-y-2 border-t border-gray-200 pt-3"><div className="flex justify-between gap-3"><dt>Groceries</dt><dd>{money.format(order.subtotal_centavos/100)}</dd></div><div className="flex justify-between gap-3"><dt>Service charge</dt><dd>{money.format(order.service_fee_centavos/100)}</dd></div></dl></details>
    <div className="mt-3 flex flex-wrap gap-2"><OrderReceipt orderId={order.order_id} role="shopper" summary />{order.status==='completed' && <OrderReceipt orderId={order.order_id} role="shopper" />}</div>
    <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Order history</summary><ol className="mt-2 space-y-2">{order.history?.map(entry=><li key={entry.id}><p>{operationalStatus(entry.new_status)[0]} · {stamp(entry.created_at)}</p>{entry.note && <p className="text-xs text-gray-600">{entry.note}</p>}</li>)}</ol><p className="mt-2 text-xs text-gray-500">Placed {stamp(order.created_at)}</p></details>
    {order.status==='waiting' && order.payment_status==='unpaid' && <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold text-red-700">Cancel order</summary><form onSubmit={cancel} className="mt-3 space-y-3"><label className="block">Cancellation reason<textarea required disabled={pending} maxLength={500} rows={2} value={reason} onChange={e=>setReason(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 p-2" /></label><button disabled={pending} className="rounded-lg border border-red-300 px-3 py-2 text-red-700">{pending?'Canceling...':'Cancel Waiting order'}</button></form></details>}
    {error && order.status !== 'canceled' && (cancellationPending
      ? <p role="status" className="mt-3 text-sm text-amber-900"><strong>Cancellation pending.</strong> {error} Refresh the order before trying again.</p>
      : <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>)}
  </article>;
}
