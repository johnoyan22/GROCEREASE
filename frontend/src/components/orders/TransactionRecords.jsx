import StatusBadge from '../StatusBadge';
import { useEffect, useState } from 'react';
import { getTransactionRecords } from '../../services/api';
import OrderReceipt from './OrderReceipt';
import { philippineDay } from '../../services/dates';
import ReportStorePicker from '../reports/ReportStorePicker';

const money = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
const time = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });
const field = 'rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-100';

export default function TransactionRecords({ role, title = 'Transaction records' }) {
  const [search, setSearch] = useState('');
  const [version, setVersion] = useState(0);
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [selectedStore, setSelectedStore] = useState('');
  const [page, setPage] = useState(1);
  const requestKey = JSON.stringify([role, version, search, from, until, selectedStore, page]);
  const [result, setResult] = useState({ key: '', transactions: [], pagination: null, store: null, error: '' });
  const loading = result.key !== requestKey;
  const rows = loading ? [] : result.transactions;
  const pagination = loading ? null : result.pagination;
  const store = loading ? null : result.store;
  const error = loading ? '' : result.error;

  useEffect(function () {
    const controller = new AbortController();
    let active = true;
    getTransactionRecords(role, { q: search, from, until, store_id: selectedStore, page, signal: controller.signal }).then(function (result) {
      if (active) setResult({ key: requestKey, transactions: result.transactions, pagination: result.pagination ?? null, store: result.store ?? null, error: '' });
    }).catch(function (failure) {
      if (active && failure.name !== 'AbortError') setResult({ key: requestKey, transactions: [], pagination: null, store: null, error: failure.message });
    });
    return function () { active = false; controller.abort(); };
  }, [role, version, search, from, until, selectedStore, page, requestKey]);

  function refresh() { setVersion(value => value + 1); }
  function changeFilter(setter, value) { setter(value); setPage(1); }
  const filtered = role === 'admin' ? rows : rows.filter(function (row) {
    const day = philippineDay(row.confirmed_at);
    return (!from || day >= from) && (!until || day <= until)
      && [row.order_id, row.store_name, row.shopper_name, row.payment_method].join(' ').toLowerCase().includes(search.toLowerCase());
  });

  return <div className="space-y-5">
    <header>
      <h1 className="text-2xl font-bold">{title}{store ? ' · '+store.store_name : ''}</h1>
      <p className="mt-1 max-w-4xl text-sm text-gray-600">Confirmed payments and physical handovers. Grocery revenue and service fees remain separate. GrocerEase adds no platform markup or automatic worker payout.</p>
    </header>
    <section aria-label="Transaction filters" className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1fr)_170px_170px_auto_auto]">
      <label className="text-sm">Search order, store, Shopper or payment
        <input type="search" maxLength="100" aria-label="Search transactions" placeholder="Search order, store, Shopper or payment" value={search} onChange={event => changeFilter(setSearch, event.target.value)} className={'mt-1 w-full '+field} />
      </label>
      <label className="text-sm">From
        <input type="date" aria-label="Payment report from date" value={from} onChange={event => changeFilter(setFrom, event.target.value)} className={'mt-1 w-full '+field} />
      </label>
      <label className="text-sm">Until
        <input type="date" aria-label="Payment report until date" min={from || undefined} value={until} onChange={event => changeFilter(setUntil, event.target.value)} className={'mt-1 w-full '+field} />
      </label>
      {role === 'admin' && <ReportStorePicker label="Filter by store" value={selectedStore} onChange={value => changeFilter(setSelectedStore, value)} />}
      <button type="button" onClick={() => { setSearch(''); setFrom(''); setUntil(''); setSelectedStore(''); setPage(1); }} className="self-end rounded-lg border border-gray-300 px-4 py-2.5 text-sm">Clear filters</button>
      <button type="button" onClick={refresh} disabled={loading} className="self-end rounded-lg border border-green-700 px-4 py-2.5 text-sm text-green-800 disabled:opacity-50">Refresh</button>
    </section>

    {role === 'admin' && pagination && <p className="text-xs text-gray-600">{pagination.total} matching transactions · Page {pagination.current_page} of {pagination.last_page}</p>}
    {loading && <p role="status">Loading transactions...</p>}
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error} <button type="button" onClick={refresh} className="font-semibold underline">Retry</button></p>}
    {!loading && !error && <section aria-label="Transaction records" className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1050px] text-left text-sm">
          <caption className="sr-only">Confirmed payment records, pickup state and available receipts</caption>
          <thead><tr className="border-b border-gray-200 text-xs text-gray-500"><th scope="col" className="p-3">Transaction / order</th><th scope="col" className="p-3">Store</th><th scope="col" className="p-3">Shopper</th><th scope="col" className="p-3">Payment</th><th scope="col" className="p-3">Amount</th><th scope="col" className="p-3">Order / refund state</th><th scope="col" className="p-3">Handover</th><th scope="col" className="p-3">Receipt</th></tr></thead>
          <tbody className="divide-y divide-gray-100">
            {filtered.map(row => <tr key={row.transaction_id} className="align-top">
              <td className="p-3"><p className="font-semibold">Transaction #{row.transaction_id}</p><p className="mt-1 text-xs text-gray-600">Order #{row.order_id}</p><p className="mt-1 text-xs text-gray-500">{row.confirmed_at ? time.format(new Date(row.confirmed_at))+' (PH)' : 'Payment date not recorded'}</p></td>
              <td className="max-w-48 break-words p-3">{row.store_name}</td>
              <td className="max-w-48 break-words p-3">{row.shopper_name}</td>
              <td className="p-3">{row.payment_method === 'cash_on_pickup' ? 'Cash on Pickup' : row.payment_method?.replaceAll('_', ' ')}</td>
              <td className="p-3"><p>{money.format(row.amount_centavos / 100)}</p><p className="mt-1 text-xs text-gray-500">Groceries {money.format(row.subtotal_centavos / 100)} · Fee {money.format(row.service_fee_centavos / 100)}</p></td>
              <td className="p-3"><StatusBadge status={row.status} /><p className="mt-1 text-xs text-gray-500">Payment <StatusBadge status={row.payment_status} /> · Refund {row.refund_status.replaceAll('_', ' ')}</p></td>
              <td className="p-3">{row.handed_over_at ? time.format(new Date(row.handed_over_at))+' (PH)' : 'Pending'}</td>
              <td className="p-3">{row.status === 'completed' && row.handed_over_at ? <OrderReceipt orderId={row.order_id} role={role} /> : '—'}</td>
            </tr>)}
            {filtered.length === 0 && <tr><td colSpan={8} className="p-8 text-center text-gray-600">No confirmed transactions match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      {role === 'admin' && pagination && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-4 py-3 text-sm"><p>Showing {rows.length} of {pagination.total} matching transactions</p><div className="flex items-center gap-3"><button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)} className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-50">Previous</button><span>Page {pagination.current_page} / {pagination.last_page}</span><button type="button" disabled={page >= pagination.last_page} onClick={() => setPage(value => value + 1)} className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-50">Next</button></div></div>}
    </section>}
  </div>;
}
