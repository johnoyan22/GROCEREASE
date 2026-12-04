import { useRef, useState } from 'react';
import { decideOrderSubstitution } from '../../services/api';
import { SubstitutionDetails } from '../orders/OrderLineShortage';

export default function ShopperSubstitutions({ order, onSaved, onFailure }) {
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const busy = useRef(false);
  async function decide(item, decision) {
    if (busy.current) return;
    busy.current = true;
    setPending(item.order_item_id);
    setError('');
    try {
      const result = await decideOrderSubstitution(order.order_id, item.order_item_id, decision);
      onSaved(result.message);
    } catch (failure) {
      setError(failure.message);
      onFailure(failure);
    } finally { busy.current = false; setPending(null); }
  }
  const items = order.items?.filter(item => item.shortage) ?? [];
  if (!items.length) return null;
  return <section aria-label="Unavailable items" className="mt-3 space-y-2">
    {items.map(item => <div key={item.order_item_id} className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
      <p className="font-semibold">{item.product_name} {item.size}</p>
      <p>{item.shortage.quantity} {item.shortage.quantity === 1 ? 'unit' : 'units'} unavailable</p>
      {item.shortage.replacement_name && <p className="mt-1"><strong>{item.shortage.status === 'accepted' ? 'Accepted replacement' : 'Proposed substitute'}</strong> <SubstitutionDetails shortage={item.shortage} /></p>}
      {item.shortage.status === 'proposed' && order.refund_status !== 'pending' && <>
        <p className="mt-1">Your total stays the same.</p>
        <div className="mt-2 flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-lg bg-green-700 px-4 text-white disabled:opacity-50" disabled={pending !== null} onClick={() => decide(item, 'accepted')}>Accept</button><button type="button" className="min-h-11 rounded-lg border border-green-700 px-4 text-green-900 disabled:opacity-50" disabled={pending !== null} onClick={() => decide(item, 'declined')}>Decline</button></div>
      </>}
      {item.shortage.status === 'unavailable' && <p>The substitute is no longer available.</p>}
      {['declined', 'unavailable', 'needs_resolution'].includes(item.shortage.status) && <p>The store is reviewing this item.</p>}
    </div>)}
    {order.refund_status === 'pending' && <p role="status" className="font-semibold text-amber-900">Refund review pending</p>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </section>;
}
