import { operationalStatus } from '../../services/operational-status';
import { paymentChoices, providerLabel } from '../../services/payments';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createCheckoutOrder, findCheckoutAttempt, getCheckoutQuote, getPickupHours } from '../../services/api';
import usePaymentOptions from '../../hooks/usePaymentOptions';
import useCopStatus from '../../hooks/useCopStatus';
import useBackgroundRefresh from '../../hooks/useBackgroundRefresh';
import OrderPayment from '../orders/OrderPayment';
import { OrderDocumentDialog } from '../orders/OrderReceipt';
import { clearCheckoutAttempt, createCheckoutKey, readCheckoutAttempt, saveCheckoutAttempt } from '../../services/checkout';
import { checkoutPickupWindows, checkoutWindowFits, pickupWindowLabel, pickupWindowValue } from '../../services/pickup-scheduling';

const money = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
const localTime = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });

export default function ShopperCheckout(props) {
  return <CheckoutDialog key={props.userId + ':' + props.cart.store_id} {...props} />;
}

function CheckoutDialog({ cart, userId, store, rows = [], preference, onPlaced, onClose, onViewOrders }) {
  const dialog = useRef(null);
  const submitting = useRef(false);
  const key = useRef(null);
  const [selection, setSelection] = useState({ pickup_date: null, pickup_start: '', pickup_end: '' });
  const [hoursResponse, setHoursResponse] = useState({ key: '', data: null, error: '' });
  const [hoursVersion, setHoursVersion] = useState(0);
  const [review, setReview] = useState(null);
  const [quoteVersion, setQuoteVersion] = useState(0);
  const [hostedRedirect, setHostedRedirect] = useState(false);
  const [order, setOrder] = useState(null);
  const [showSummary, setShowSummary] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const [override, setOverride] = useState(null);
  const paymentOptions = usePaymentOptions(cart.store_id);
  const copStatus = useCopStatus();
  const available = {
    cash_on_pickup: !copStatus.loading && !copStatus.error && copStatus.cop?.allowed === true,
    wallet: !paymentOptions.loading && paymentOptions.available && paymentOptions.channels.includes('gcash'),
    card: !paymentOptions.loading && paymentOptions.available && paymentOptions.channels.includes('card'),
  };
  const defaultMethod = preference ?? 'cash_on_pickup';
  const method = override ?? (available[defaultMethod] ? defaultMethod : paymentChoices.find(([value]) => available[value])?.[0] ?? defaultMethod);
  const eligible = available[method];
  const hoursKey = cart.store_id + ':' + (selection.pickup_date ?? 'default') + ':' + hoursVersion;
  const hoursLoading = selection.pickup_date !== '' && hoursResponse.key !== hoursKey;
  const sameDate = hoursResponse.data?.date === selection.pickup_date;
  const hours = selection.pickup_date !== '' && (!hoursLoading || sameDate) ? hoursResponse.data : null;
  const hoursError = hoursLoading || selection.pickup_date === '' ? '' : hoursResponse.error;
  const windows = checkoutPickupWindows(hours);
  const selectedWindow = selection.pickup_start ? pickupWindowValue(selection) : '';
  const selectionValid = !hoursLoading && checkoutWindowFits(hours, selection.pickup_start, selection.pickup_end);

  useEffect(function () {
    const element = dialog.current;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    element.showModal();
    const controller = new AbortController();
    let active = true;
    async function recover() {
      try {
        const saved = readCheckoutAttempt(sessionStorage, userId, cart);
        if (!saved) return;
        key.current = saved.key;
        setSelection(saved.schedule);
        if (saved.payment) setOverride(saved.payment.payment_method === 'digital' ? saved.payment.payment_channel : 'cash_on_pickup');
        try {
          const result = await findCheckoutAttempt(saved.key, { signal: controller.signal });
          if (active) { setOrder(result.order); onPlaced(result.order, saved.key, cart); }
        } catch (failure) {
          if (failure.status !== 404) throw failure;
          if (active) { clearCheckoutAttempt(sessionStorage, userId, saved.key); key.current = null; }
        }
      } catch (failure) {
        if (active && failure.name !== 'AbortError') { setError(failure.message); setUncertain(true); }
      } finally { if (active) setLoading(false); }
    }
    recover();
    return function () { active = false; controller.abort(); element.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [cart, userId, onPlaced]);

  useEffect(function () {
    if (loading || uncertain || order || selection.pickup_date === '' || hoursResponse.key === hoursKey) return;
    const controller = new AbortController();
    let active = true;
    getPickupHours(cart.store_id, selection.pickup_date, { signal: controller.signal }).then(function (result) {
      if (!active) return;
      if (result.store_id !== cart.store_id || !result.hours || !Array.isArray(result.hours.windows)
        || !/^\d{4}-\d{2}-\d{2}$/.test(result.hours.date) || !/^\d{4}-\d{2}-\d{2}$/.test(result.hours.today)
        || (selection.pickup_date !== null && result.hours.date !== selection.pickup_date)) throw new Error('Pickup windows could not be verified. Please retry.');
      const resolvedKey = cart.store_id + ':' + result.hours.date + ':' + hoursVersion;
      setHoursResponse({ key: resolvedKey, data: result.hours, error: '' });
      if (selection.pickup_date === null) setSelection((current) => ({ ...current, pickup_date: result.hours.date }));
      if (selection.pickup_start && !checkoutWindowFits(result.hours, selection.pickup_start, selection.pickup_end)) {
        setSelection((current) => ({ ...current, pickup_start: '', pickup_end: '' }));
        setReview(null);
        setError('Your pickup window is no longer available. Choose another window.');
      }
    }).catch(function (failure) {
      if (active && failure.name !== 'AbortError') setHoursResponse({ key: hoursKey, data: null, error: Object.values(failure.errors ?? {}).flat().join(' ') || failure.message });
    });
    return function () { active = false; controller.abort(); };
  }, [cart.store_id, selection, hoursVersion, hoursKey, hoursResponse.key, loading, uncertain, order]);

  const refreshWindows = useCallback(() => {
    if (submitting.current || loading || uncertain || order) return;
    setReview(null); setHoursVersion((n) => n + 1);
  }, [loading, uncertain, order]);
  useBackgroundRefresh(refreshWindows, !order && !uncertain);

  function staleSchedule(failure) {
    if (uncertain || ![409, 422].includes(failure.status)) return;
    setReview(null);
    if (['pickup_date', 'pickup_start', 'pickup_end'].some((field) => failure.errors?.[field])) setSelection((current) => ({ ...current, pickup_start: '', pickup_end: '' }));
    setHoursVersion((n) => n + 1);
  }

  function choose(field, value) {
    if (loading || pending || uncertain) return;
    if (key.current) {
      try { clearCheckoutAttempt(sessionStorage, userId, key.current); }
      catch (failure) { setError(failure.message); return; }
    }
    key.current = null;
    setReview(null); setError('');
    if (field === 'payment_method') { setOverride(value); return; }
    setSelection(function (current) {
      if (field === 'pickup_date') return { pickup_date: value, pickup_start: '', pickup_end: '' };
      if (field === 'pickup_window') {
        const window = windows.find((option) => pickupWindowValue(option) === value);
        return { ...current, pickup_start: window?.pickup_start ?? '', pickup_end: window?.pickup_end ?? '' };
      }
      return { ...current, [field]: value };
    });
  }

  const selectedCart = useMemo(() => ({
    ...cart, ...selection, payment_method: method === 'cash_on_pickup' ? 'cash_on_pickup' : 'digital',
    ...(method === 'cash_on_pickup' ? {} : { payment_channel: method }),
  }), [cart, selection, method]);
  const quoteReady = selectionValid && eligible && !loading && !uncertain && !order;
  const quote = review?.cart === selectedCart ? review.result?.quote : null;
  const quoteError = review?.cart === selectedCart ? review.error : null;
  const quoteLoading = quoteReady && review?.cart !== selectedCart;

  useEffect(() => {
    if (!quoteReady) return;
    const controller = new AbortController();
    getCheckoutQuote(selectedCart, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setReview({ cart: selectedCart, result });
    }).catch(failure => {
      if (!controller.signal.aborted) setReview({ cart: selectedCart, error: Object.values(failure.errors ?? {}).flat().join(' ') || failure.message });
    });
    return () => controller.abort();
  }, [quoteReady, selectedCart, quoteVersion]);

  async function recoverOriginal() {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError('');
    try {
      if (!key.current) throw new Error('The original checkout could not be read.');
      const result = await findCheckoutAttempt(key.current);
      setOrder(result.order);
      setUncertain(false);
      onPlaced(result.order, key.current, cart);
    } catch (failure) {
      if (failure.status === 404) {
        clearCheckoutAttempt(sessionStorage, userId, key.current);
        key.current = null;
        setUncertain(false);
        setHoursVersion(n => n + 1);
      } else setError(failure.message);
    } finally { submitting.current = false; setPending(false); }
  }

  async function placeOrder() {
    if (submitting.current || !quote || !quoteReady) return;
    submitting.current = true; setPending(true); setError('');
    let started = false;
    try {
      if (!key.current) key.current = createCheckoutKey();
      saveCheckoutAttempt(sessionStorage, userId, selectedCart, key.current);
      started = true;
      const result = await createCheckoutOrder(selectedCart, review.result.quote_token, key.current);
      setHostedRedirect(method !== 'cash_on_pickup' && result.order.status === 'waiting');
      setOrder(result.order); setUncertain(false); onPlaced(result.order, key.current, cart);
    } catch (failure) {
      if (started && (!failure.status || failure.status >= 500)) {
        setUncertain(true);
        setError('The result is uncertain. Check the original order before changing the schedule or retrying. The saved checkout key prevents a duplicate order.');
      } else {
        setError(Object.values(failure.errors ?? {}).flat().join(' ') || failure.message);
        staleSchedule(failure);
      }
    } finally { submitting.current = false; setPending(false); }
  }

  return <>{showSummary && order && <OrderDocumentDialog orderId={order.order_id} role="shopper" summary onClose={() => { setShowSummary(false); dialog.current.showModal(); }} />}<dialog aria-labelledby="checkout-dialog-title" ref={dialog} onCancel={function (event) { event.preventDefault(); if (!pending && !uncertain) onClose(); }} className="shopper-dialog fixed inset-0 m-auto max-h-[92dvh] w-[min(95vw,640px)] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 shadow-xl backdrop:bg-black/40">
    <h2 id="checkout-dialog-title" className="text-xl font-bold">Checkout</h2>
    {order ? <div className="mt-5"><p role="status" className="rounded-lg bg-green-50 p-4 text-green-800">{order.order_reference} is recorded at {order.store_name}.</p><p className="mt-3 text-sm">Status: {operationalStatus(order.status)[0]}. Payment: {operationalStatus(order.payment_status)[0]}. Total: {money.format(order.total_centavos / 100)}.</p><p className="mt-3 text-sm">{order.reservation_status === 'active' ? (order.payment_method === 'digital' ? 'Items are reserved pending sandbox payment. Complete payment before preparation; track progress in My Orders.' : 'Items are reserved. Track preparation in My Orders. Pay the store cashier before verified physical handover.') : 'This existing order has already been completed or cancelled. See My Orders for details.'}</p>{order.pickup_window_start_at && order.pickup_window_end_at && <p className="mt-3 text-sm font-semibold">Pickup: {localTime.format(new Date(order.pickup_window_start_at))} to {localTime.format(new Date(order.pickup_window_end_at))}</p>}<OrderPayment order={order} autoStart autoRedirect={hostedRedirect} /><button type="button" onClick={() => { dialog.current.close(); setShowSummary(true); }} className="mr-3 mt-5 rounded-lg border border-green-700 px-4 py-2 text-green-800">View order summary</button><button type="button" onClick={()=>onViewOrders ? onViewOrders(order.order_id) : onClose()} className="mt-5 rounded-lg bg-green-700 px-4 py-2 text-white">{onViewOrders ? 'Track order' : 'Done'}</button></div> : <>
      {loading && <p role="status" className="mt-4 text-sm">Checking any previous checkout attempt...</p>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="mt-4 text-sm"><h3 className="font-semibold">{store?.store_name}</h3><p className="text-gray-600">{store?.address}</p></div>
      <details className="mt-4 rounded-lg border border-gray-200 p-3 text-sm">
        <summary className="cursor-pointer font-semibold">Order summary · {cart.items.reduce((sum, item) => sum + item.quantity, 0)} items</summary>
        <ul className="mt-2 divide-y divide-gray-100">{quote ? quote.items.map(item => <li className="flex justify-between gap-3 py-2" key={item.store_inventory_id}><span>{item.quantity} × {item.product_name} {item.size}</span><span>{money.format(item.line_total_centavos / 100)}</span></li>) : rows.map(row => <li className="flex justify-between gap-3 py-2" key={row.store_inventory_id}><span>{row.quantity} × {row.product?.product_name} {row.product?.size}</span><span>{money.format(row.lineCentavos / 100)}</span></li>)}</ul>
      </details>
      <div className="mt-4 space-y-3">
        <fieldset disabled={loading || pending || uncertain} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm" htmlFor="checkout-pickup-date">Pickup date<input id="checkout-pickup-date" aria-describedby="checkout-window-status" aria-invalid={Boolean(hoursError)} required type="date" min={hoursResponse.data?.today} value={selection.pickup_date ?? ''} onChange={(event) => choose('pickup_date', event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 p-2" /></label>
          <label className="text-sm" htmlFor="checkout-pickup-window">Pickup window<select aria-label="Pickup window" id="checkout-pickup-window" required disabled={!hours || windows.length === 0} aria-describedby="checkout-window-help checkout-window-status" aria-invalid={Boolean(hoursError)} value={selectedWindow} onChange={(event) => choose('pickup_window', event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-2"><option value="">Select a pickup window</option>{windows.map((window) => <option key={pickupWindowValue(window)} value={pickupWindowValue(window)} disabled={window.full}>{pickupWindowLabel(window)}{window.full && ' · Full'}</option>)}</select></label>
        </fieldset>
        <p id="checkout-window-help" className="text-sm text-gray-600">Choose a pickup window. Check My Orders for your order status.</p>
        <div id="checkout-window-status" aria-live="polite">
          {!loading && !uncertain && hoursLoading && <p role="status" className="text-sm text-gray-600">Loading pickup windows...</p>}
          {selection.pickup_date === '' && <p className="text-sm text-gray-600">Choose a pickup date to see its windows.</p>}
          {hours && windows.length === 0 && <p className="text-sm text-gray-600">No pickup windows available for this date. Choose another date.</p>}
          {hoursError && <p role="alert" className="text-sm text-red-700">{hoursError}<button type="button" disabled={loading || pending || uncertain} onClick={refreshWindows} className="ml-2 underline">Retry pickup windows</button></p>}
        </div>
      </div>
      <fieldset disabled={loading || pending || uncertain} className="mt-4 space-y-2 rounded-lg border border-gray-200 p-3 text-sm">
        <legend className="font-semibold">Payment method</legend>
        {paymentChoices.map(([value, label]) => {
          const message = value === 'cash_on_pickup' ? copStatus.loading ? 'Checking…' : copStatus.error || (!available[value] ? copStatus.cop?.reason : copStatus.cop?.policy ? 'Maximum ' + money.format(copStatus.cop.policy.maximum_centavos / 100) : '')
            : paymentOptions.loading ? 'Checking…' : !available[value] ? paymentOptions.reason || 'Unavailable at this store' : providerLabel(paymentOptions.provider);
          return <label key={value} className="flex min-h-11 items-center gap-3 rounded-lg border border-gray-200 px-3 has-checked:border-green-700 has-checked:bg-green-50">
            <input type="radio" className="accent-green-700" name="payment_method" value={value} checked={method === value && eligible} disabled={!available[value]} onChange={() => choose('payment_method', value)} /><span>{label}</span>
            {message && <span className="ml-auto text-right text-xs text-gray-600">{message}</span>}
          </label>;
        })}
        <button type="button" disabled={paymentOptions.loading} onClick={paymentOptions.refresh} className="min-h-10 text-xs font-semibold text-green-800 underline disabled:opacity-50">Refresh payment methods</button>
      </fieldset>
      <div aria-live="polite" className="mt-4 text-sm">
        {quoteLoading && <p role="status">Checking prices and pickup availability…</p>}
        {quoteError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{quoteError} <button type="button" className="underline" onClick={() => { setReview(null); setQuoteVersion(n => n + 1); }}>Retry</button></p>}
        {quote && <dl className="space-y-2"><div className="flex justify-between"><dt>Subtotal</dt><dd>{money.format(quote.subtotal_centavos / 100)}</dd></div><div className="flex justify-between"><dt>Service charge</dt><dd>{money.format(quote.service_fee_centavos / 100)}</dd></div><div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd>{money.format(quote.total_centavos / 100)}</dd></div></dl>}
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        {uncertain ? <button type="button" disabled={pending} onClick={recoverOriginal} className="rounded-lg bg-green-700 px-4 py-2.5 text-sm text-white">Check original order</button>
          : <button type="button" disabled={pending || !quote || !quoteReady} onClick={placeOrder} className="rounded-lg bg-green-700 px-4 py-2.5 text-sm text-white disabled:opacity-50">{pending ? 'Placing order…' : method === 'cash_on_pickup' ? 'Place order' : 'Continue to payment'}</button>}
        <button type="button" disabled={pending || loading || uncertain} onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm disabled:opacity-50">Back to cart</button>
      </div>
    </>}
  </dialog></>;
}
