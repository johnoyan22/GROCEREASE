import { useState } from 'react';
import { updateSupervisorPrice } from '../../../services/api';
import { formatCentavos as money } from '../../../services/money';
import { phpInput } from '../../../services/financial';

export default function SellingPriceEditor({ product, suggestion, onSaved }) {
  const [price, setPrice] = useState(product.selling_price), [pending, setPending] = useState(false), [error, setError] = useState('');
  async function save(event) {
    event.preventDefault(); if (pending) return; setPending(true); setError('');
    try { const result = await updateSupervisorPrice(product.store_inventory_id, { selling_price: price, expected_price: product.selling_price }); onSaved?.(result.message); }
    catch (failure) { setError(failure.message); } finally { setPending(false); }
  }
  return <form onSubmit={save} className="my-4 space-y-3 rounded-lg border p-4">
    <h3 className="font-semibold">Selling Price</h3>
    <p className="text-sm">Latest received unit cost: {suggestion?.unit_cost_centavos == null ? 'Unknown' : money(suggestion.unit_cost_centavos)}{suggestion?.received_date ? ' · '+suggestion.received_date : ''}</p>
    {suggestion?.suggested_centavos != null && <div className="flex flex-wrap items-center gap-3 text-sm"><p>Suggested price: {money(suggestion.suggested_centavos)} ({suggestion.rate_bps / 100}% markup)</p><button type="button" disabled={pending} onClick={() => setPrice(phpInput(suggestion.suggested_centavos))} className="rounded-lg border px-3 py-2">Use suggested price</button></div>}
    <label className="block text-sm">Selling price (₱)<input required type="number" min="0" max="99999999.99" step="0.01" value={price} disabled={pending} onChange={e => setPrice(e.target.value)} className="mt-1 w-full rounded-lg border p-2.5" /></label>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <button disabled={pending} className="rounded-lg bg-green-700 px-4 py-2 text-sm text-white">{pending ? 'Saving...' : 'Save selling price'}</button>
  </form>;
}
