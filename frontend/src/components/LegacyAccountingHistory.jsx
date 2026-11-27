import { formatCentavos as money } from '../services/money';

export default function LegacyAccountingHistory({ data, onPage }) {
  if (!data || !(data.records?.total || data.plans?.total || data.worker_records?.total || data.budget)) return null;
  const page=data.records?.current_page??1, last=Math.max(data.records?.last_page??1,data.plans?.last_page??1,data.worker_records?.last_page??1);
  return <details className="rounded-lg border border-gray-200 bg-white p-4 text-sm"><summary className="cursor-pointer font-semibold">Earlier accounting records (read only)</summary>
    <p className="my-3">Original funding and liabilities stay separate. These balances are not available to new demo plans.</p>
    {data.budget && <p>Available: {money(data.budget.available_centavos)} · Reserved: {money(data.budget.reserved_centavos)} · Recorded payments: {money(data.budget.disbursed_centavos)}</p>}
    <p>Recorded earnings: {money(data.earnings_centavos)}</p>
    {data.plans?.data.map(p => <p key={p.id}>{p.name} · {p.status} · Version {p.version}</p>)}
    {data.worker_records?.data.map(r => <p key={r.type+':'+r.id} className="mt-2">{r.occurred_at} · {r.type} #{r.id} · {r.worker_name} · {r.status} · {money(r.amount_centavos)}</p>)}
    {data.records?.data.map(r => <p key={r.id} className="mt-2 break-words">{r.created_at} · {r.action.replaceAll('_',' ')} · {r.entity} · {r.reason}</p>)}
    {last>1&&onPage&&<div className="mt-3 flex gap-3"><button type="button" disabled={page<=1} onClick={()=>onPage(page-1)}>Previous history</button><span>Page {page} of {last}</span><button type="button" disabled={page>=last} onClick={()=>onPage(page+1)}>Next history</button></div>}
  </details>;
}
