import { useCallback, useId, useState } from 'react';
import { getSubstituteOptions, reportOrderShortage } from '../../services/api';
import SearchableRecordPicker from '../SearchableRecordPicker';

export function SubstitutionDetails({ shortage }) {
  return <>{shortage.quantity} × {shortage.replacement_name} {shortage.replacement_size} {shortage.replacement_unit && '(' + shortage.replacement_unit + ')'}</>;
}

export default function OrderLineShortage({ orderId, item, onSaved, onFailure }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [choice, setChoice] = useState(null);
  const [missingByBatch, setMissingByBatch] = useState({});
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const valid = Number.isInteger(quantity) && quantity >= 1 && quantity <= item.quantity;
  const allocations = item.picking_batches?.filter(batch => batch.allocation_status === 'reserved') ?? [];
  const needsBatchBreakdown = allocations.length > 1 && quantity < item.quantity;
  const batchTotal = allocations.reduce((total, batch) => total + (missingByBatch[batch.batch_id] || 0), 0);
  const validBatches = !needsBatchBreakdown || batchTotal === quantity && allocations.every(batch => {
    const missing = missingByBatch[batch.batch_id] || 0;
    return Number.isInteger(missing) && missing >= 0 && missing <= batch.quantity;
  });
  const loadProducts = useCallback(async ({ q, page, signal }) => {
    const result = await getSubstituteOptions(orderId, item.order_item_id, { quantity, q, page, signal });
    return { ...result, data: result.data.map(product => ({ id: product.id, label: [product.name, product.size].filter(Boolean).join(' ') })) };
  }, [orderId, item.order_item_id, quantity]);

  async function submit(replacementId) {
    setPending(true);
    setError('');
    try {
      const batches = needsBatchBreakdown ? allocations.filter(batch => missingByBatch[batch.batch_id] > 0)
        .map(batch => ({ batch_id: batch.batch_id, quantity: missingByBatch[batch.batch_id] })) : [];
      const result = await reportOrderShortage(orderId, item.order_item_id, quantity, replacementId, batches);
      onSaved(result.message);
    } catch (failure) {
      setError(failure.message);
      onFailure(failure);
    } finally { setPending(false); }
  }

  const shortage = item.shortage;
  if (shortage) return <div className="rounded-lg bg-amber-50 p-2 text-sm text-amber-950">
    {shortage.status === 'accepted' ? <p><strong>Accepted replacement</strong> <SubstitutionDetails shortage={shortage} /></p>
      : <><p className="font-semibold">Needs resolution</p><p>{shortage.quantity} unavailable. {({ proposed: 'Awaiting shopper decision.', declined: 'The shopper declined.', unavailable: 'The substitute is no longer available.' })[shortage.status]}</p>{shortage.replacement_name && <p><SubstitutionDetails shortage={shortage} /></p>}</>}
  </div>;

  return <div className="text-sm">
    <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)} className="min-h-10 font-semibold text-amber-900 underline">Item unavailable</button>
    {open && <fieldset disabled={pending} id={id} className="space-y-2 rounded-lg bg-amber-50 p-3">
      <label className="block">Missing quantity<input type="number" min="1" max={item.quantity} value={quantity} onChange={e => { setQuantity(Number(e.target.value)); setChoice(null); setError(''); }} className="ml-2 w-20 rounded border bg-white p-2" /></label>
      {needsBatchBreakdown && <div className="space-y-1">
        <p>Identify the missing units by batch ({batchTotal} of {quantity}).</p>
        {allocations.map(batch => <label key={batch.batch_id} className="flex items-center gap-2">Batch {batch.batch_no}<input type="number" min="0" max={batch.quantity} value={missingByBatch[batch.batch_id] ?? ''} onChange={event => setMissingByBatch(current => ({ ...current, [batch.batch_id]: Number(event.target.value) }))} className="w-20 rounded border bg-white p-2" /></label>)}
      </div>}
      <SearchableRecordPicker label="Same-price substitute" selected={choice} onSelect={setChoice} load={loadProducts} emptyLabel="Propose a substitute" disabled={!valid} />
      <div className="flex flex-wrap gap-2">
        {choice && <button type="button" disabled={!valid || !validBatches} onClick={() => submit(choice.id)} className="min-h-10 rounded bg-green-700 px-3 text-white hover:bg-green-800 focus-visible:outline-2 disabled:opacity-50">Offer {choice.label}</button>}
        <button type="button" disabled={!valid || !validBatches} onClick={() => submit(null)} className="min-h-10 rounded border border-amber-700 px-3 text-amber-950 hover:bg-amber-100 focus-visible:outline-2 disabled:opacity-50">Flag for resolution</button>
      </div>
      {error && <p role="alert" className="text-red-800">{error}</p>}
    </fieldset>}
  </div>;
}
