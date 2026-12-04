import { useCallback, useRef, useState } from 'react';
import { assignOrderWorker, completeOrderPreparation, getIncentiveResource, saveOrderPreparation } from '../../services/api';
import { sellingUnits } from '../../services/product-units';
import SearchableRecordPicker from '../SearchableRecordPicker';
import { databaseDate } from '../../services/dates';
import OrderLineShortage, { SubstitutionDetails } from './OrderLineShortage';

const input = 'mt-1 w-full rounded-lg border border-gray-300 bg-white p-2 text-sm';
const button = 'min-h-11 rounded-lg border border-green-700 px-4 py-2 text-sm text-green-800 disabled:opacity-50';

export default function OrderPreparation({ order, role, onSaved, onFailure }) {
  const [worker, setWorker] = useState(null), [reason, setReason] = useState(''), [note, setNote] = useState('');
  const [task, setTask] = useState('picking_packing');
  const [packingConfirmed, setPackingConfirmed] = useState(false);
  const [quantities, setQuantities] = useState({});
  const [substitutions, setSubstitutions] = useState({});
  const [pending, setPending] = useState(false), [error, setError] = useState(''); const busy = useRef(false);
  const active = order.preparation_roles?.active ?? [], verified = order.preparation_roles?.verified ?? [];
  const picked = verified.some(r => r.role === 'picking'), packed = verified.some(r => r.role === 'packing');
  const single = order.single_preparer;
  const tasks = (single ? ['picking_packing'] : ['picking_packing','picking','packing']).filter(t => !verified.some(r => t === 'picking_packing' || t === r.role));
  const selectedTask = tasks.includes(task) ? task : tasks[0] ?? '';
  const replacing = active.some(r => selectedTask === 'picking_packing' || r.role === selectedTask);
  const loadWorkers = useCallback(async ({ q, page, signal }) => {
    const result = await getIncentiveResource('/supervisor/worker-options', { q, page, task_type: selectedTask }, { signal });
    return { ...result.records, data: result.records.data.map(row => ({
      id: row.worker_id, label: row.full_name + ' · ' + row.availability, disabled: Boolean(row.busy_order_id),
    })) };
  }, [selectedTask]);
  const checklistComplete = !order.needs_shortage_resolution && order.items.every(i => i.prepared_qty === i.quantity);
  async function perform(event, action) {
    event.preventDefault(); if (busy.current) return; busy.current = true; setPending(true); setError('');
    try {
      let result;
      if (action === 'assign') result = await assignOrderWorker(order.order_id, Number(worker.id), reason.trim() || null, selectedTask);
      if (action === 'checklist') {
        const changes = order.items.filter(item => item.order_item_id in quantities || substitutions[item.order_item_id]?.trim());
        if (!changes.length) return;
        result = await saveOrderPreparation(order.order_id, changes.map(i => ({ order_item_id: i.order_item_id,
          prepared_qty: Number(quantities[i.order_item_id] ?? i.prepared_qty), substitution_note: substitutions[i.order_item_id]?.trim() })));
        setQuantities({});
        setSubstitutions({});
      }
      if (['picking', 'packing', 'preparation'].includes(action)) result = await completeOrderPreparation(order.order_id, note.trim() || null, action, packingConfirmed);
      onSaved(result.message);
    } catch (failure) { setError(Object.values(failure.errors ?? {}).flat().join(' ') || failure.message); onFailure(failure); }
    finally { busy.current = false; setPending(false); }
  }
  if (!['inventory_worker', 'supervisor'].includes(role)) return null;
  return <div className="mt-4 space-y-4 border-t border-gray-200 pt-4">
    {order.items.some(i => i.picking_batches?.length) && <div className="rounded-lg bg-green-50 p-3 text-sm"><h3 className="font-semibold">Pick these allocated batches</h3><p className="mt-1 text-xs">Use matching batch references and quantities. Physical stock is deducted at handover.</p>{order.items.map(item => <div key={item.order_item_id} className="mt-2"><strong>{item.product_name}</strong>{item.picking_batches?.map(batch => <p title={batch.reference} key={batch.batch_id ?? batch.reference} className={'mt-1 break-words text-xs '+(!batch.eligible && batch.allocation_status === 'reserved' ? 'text-red-700' : '')}>{batch.store_inventory_id !== item.store_inventory_id ? item.shortage?.replacement_name + ' ? ' : ''}Batch No. {batch.batch_no || batch.reference} · {batch.quantity} {sellingUnits(item, batch.quantity)} · expiry {batch.expiry_date || 'unknown / not applicable'} · {batch.allocation_status}{!batch.eligible && batch.allocation_status === 'reserved' ? ' — DO NOT PICK OR RELEASE; Supervisor reconciliation required' : ''}</p>)}</div>)}</div>}
    <p className="text-sm font-semibold">Preparation: {order.items.reduce((sum,i) => sum + i.prepared_qty, 0)} / {order.items.reduce((sum,i) => sum + i.quantity, 0)} units checked</p>
    {single ? <p className="text-sm">Picker/Packer: {verified[0]?.worker_name ?? active[0]?.worker_name ?? 'Unassigned'}{packed ? ' · Verified' : ''}</p>
      : ['picking','packing'].map(r => { const done = verified.find(v => v.role === r), assigned = active.find(v => v.role === r); return <p key={r} className="text-sm">{r === 'picking' ? 'Picking' : 'Packing'}: {done ? done.worker_name+' · Verified' : assigned ? assigned.worker_name+' · Assigned' : 'Not verified / not assigned'}</p>; })}
    {order.assignments.some(a => a.role_schema_version === 0) && (!picked || !packed) && <p className="text-sm text-amber-800">Legacy preparation needs explicit review of each missing role. No historical incentive is added.</p>}
    {order.incentive_enrollment && <p className="text-xs text-gray-600">{order.incentive_enrollment.status === 'not_included' ? order.incentive_enrollment.reason : order.incentive_enrollment.status === 'committed' ? 'Incentive rule saved for handover.' : order.incentive_enrollment.status.replaceAll('_',' ')}</p>}
    {role === 'supervisor' && ['waiting','preparing'].includes(order.status) && tasks.length > 0 && <form onSubmit={e => perform(e, 'assign')}><fieldset disabled={pending} className="space-y-3">
      {!single && <label className="block text-sm">Responsibility<select className={input} value={selectedTask} onChange={e => { setTask(e.target.value); setWorker(null); }}>{tasks.map(t => <option key={t} value={t}>{t === 'picking_packing' ? 'Picking and packing' : t === 'picking' ? 'Picking' : 'Packing'}</option>)}</select></label>}
      <SearchableRecordPicker label="Store worker" selected={worker} onSelect={setWorker} load={loadWorkers} />
      {replacing && <label className="block text-sm">Reassignment reason<input required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} className={input} /></label>}<button disabled={!worker} className={button}>{replacing ? 'Reassign responsibility' : 'Assign worker'}</button>
    </fieldset></form>}
    {order.status === 'preparing' && !picked && active.some(r => r.role === 'picking') && <form onSubmit={e => perform(e, 'checklist')} className="space-y-3">
      <h3 className="font-semibold">Picking checklist</h3>
      <fieldset disabled={pending} className="space-y-3">{order.items.map(item => <div key={item.order_item_id} className="space-y-2">
        <label className="flex items-center justify-between gap-3 text-sm"><span>{item.product_name} · ordered {item.quantity}</span><input aria-label={'Prepared units for '+item.product_name} required type="number" min="0" max={item.quantity - (item.shortage && item.shortage.status !== 'accepted' ? item.shortage.quantity : 0)} step="1" value={quantities[item.order_item_id] ?? item.prepared_qty} onChange={e => setQuantities(current => ({ ...current, [item.order_item_id]: e.target.value }))} className="w-24 rounded-lg border border-gray-300 p-2" /></label>
        {(role === 'supervisor' || item.shortage) && <OrderLineShortage orderId={order.order_id} item={item} onSaved={message => { setQuantities(current => { const next = {...current}; delete next[item.order_item_id]; return next; }); onSaved(message); }} onFailure={onFailure} />}
        {single && <details className="text-xs text-gray-600"><summary className="cursor-pointer">Add substitution note</summary><textarea aria-label={'Substitution note for '+item.product_name} maxLength={500} rows={2} value={substitutions[item.order_item_id] ?? ''} onChange={e => setSubstitutions(current => ({ ...current, [item.order_item_id]: e.target.value }))} className={input} /></details>}
      </div>)}<button className={button}>Save item checklist</button></fieldset>
    </form>}
    {(order.status !== 'preparing' || picked) && order.items.filter(item => item.shortage?.status === 'accepted').map(item => <p key={item.order_item_id} className="text-sm"><strong>{item.product_name}</strong> · Accepted replacement <SubstitutionDetails shortage={item.shortage} /></p>)}
    {order.substitution_log?.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-semibold">Substitution log</summary><ul className="mt-2 space-y-2">{order.substitution_log.map(entry => <li key={entry.id} className="break-words"><strong>{entry.product_name}</strong> · {entry.substitution_note}<p className="text-xs text-gray-600">{databaseDate(entry.created_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}</p></li>)}</ul></details>}
    {role === 'supervisor' && order.status === 'preparing' && active.length > 0 && <div className="space-y-3">
      <label className="block text-sm">Preparation review note<input value={note} maxLength={500} onChange={e => setNote(e.target.value)} disabled={pending} className={input} /></label>
      {!single && !picked && active.some(r => r.role === 'picking') && <button type="button" className={button} disabled={pending || !checklistComplete} onClick={e => perform(e, 'picking')}>Verify picking</button>}
      {!packed && active.some(r => r.role === 'packing') && (single || picked) && <>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={packingConfirmed} onChange={e => setPackingConfirmed(e.target.checked)} disabled={pending} />I reviewed the packed groceries and verified the assigned worker’s packing.</label>
        <button type="button" className={button} disabled={pending || !checklistComplete || !packingConfirmed} onClick={e => perform(e, single && !picked ? 'preparation' : 'packing')}>{single ? 'Verify preparation' : 'Verify packing and free worker'}</button>
      </>}
    </div>}
    {order.assignments.length > 0 && <details className="text-xs text-gray-600"><summary className="cursor-pointer">Worker assignment history</summary><ul className="mt-2 space-y-2">{order.assignments.map(a => <li key={a.assignment_id}>{a.worker_name} · {a.task_type.replaceAll('_',' / ')} · {a.status}{a.cancellation_reason && <p>Reassignment/cancellation: {a.cancellation_reason}</p>}{a.completion_note && <p>Review: {a.completion_note}</p>}</li>)}</ul></details>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </div>;
}
