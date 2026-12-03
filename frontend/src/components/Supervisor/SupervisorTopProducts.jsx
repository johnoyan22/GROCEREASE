import { useState } from 'react';
import { sellingUnits } from '../../services/product-units';
import SupervisorDialog from './SupervisorDialog';

const number = new Intl.NumberFormat('en-PH');
const quantity = row => `${number.format(row.quantity)} ${row.unit === 'Unrecorded' ? 'units' : sellingUnits({ selling_unit: row.unit }, row.quantity)}`;
const previewLimit = 6;
const rankingLimit = 20;

function ProductName({ row }) {
  return <>{row.product}{row.size && <> <span className="inline-block max-w-full text-xs font-normal text-gray-600">· {row.size}</span></>}</>;
}

export default function SupervisorTopProducts({ ranking, loading, retry }) {
  const [open, setOpen] = useState(false);
  const rows = ranking?.rows?.slice(0, rankingLimit) ?? [];
  const hasMore = rows.length > previewLimit;

  return <section aria-labelledby="supervisor-top-products-title" className="min-w-0 self-start rounded-xl border border-gray-200 bg-white p-5">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id="supervisor-top-products-title" className="font-semibold">Top products</h2>
      <p className="text-xs text-gray-500">Last 7 days</p>
    </div>
    {loading && !ranking?.available ? <p role="status" className="mt-4 text-sm text-gray-600">Loading top products...</p>
      : !ranking?.available ? <div className="mt-4 space-y-2">
        <p role="alert" className="text-sm text-red-700">Top products are unavailable.</p>
        <button type="button" onClick={retry} className="text-sm font-semibold text-green-800 underline underline-offset-4">Retry top products</button>
      </div>
      : rows.length === 0 ? <p className="mt-4 text-sm text-gray-600">No completed sales in the last 7 days.</p>
      : <>
        <ol aria-label="Top products preview" className="mt-3 divide-y divide-gray-100">
          {rows.slice(0, previewLimit).map(row => <li key={row.rank} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-2 py-2 text-sm">
            <span className="font-semibold tabular-nums text-green-800">{row.rank}</span>
            <span className="font-semibold [overflow-wrap:anywhere]"><ProductName row={row} /></span>
            <span className="max-w-28 text-right tabular-nums text-gray-700">{quantity(row)}</span>
          </li>)}
        </ol>
        {hasMore && <button type="button" onClick={event => { event.currentTarget.focus(); setOpen(true); }}
          className="mt-2 text-sm font-semibold text-green-800 underline underline-offset-4">View all {rows.length}</button>}
        {open && hasMore && <SupervisorDialog title="Top products" onClose={() => setOpen(false)}>
          <table className="w-full table-fixed text-left text-sm">
            <caption className="mb-3 text-left text-xs text-gray-600">Last 7 days · Completed handovers in Philippine time</caption>
            <thead className="bg-gray-50"><tr>
              <th scope="col" className="w-12 px-2 py-2">Rank</th><th scope="col" className="px-2 py-2">Product</th>
              <th scope="col" className="w-24 px-2 py-2 text-right sm:w-36">Quantity sold</th>
            </tr></thead>
            <tbody className="divide-y divide-gray-100">{rows.map(row => <tr key={row.rank}>
              <td className="px-2 py-3 align-top tabular-nums">{row.rank}</td>
              <td className="px-2 py-3 align-top [overflow-wrap:anywhere]"><ProductName row={row} /></td>
              <td className="px-2 py-3 text-right align-top tabular-nums">{quantity(row)}</td>
            </tr>)}</tbody>
          </table>
        </SupervisorDialog>}
      </>}
  </section>;
}
