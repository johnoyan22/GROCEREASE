export default function RecordPager({ meta, noun = 'records', onChange, disabled = false }) {
  if (!meta) return null;
  const from = meta.from ?? (meta.total && meta.per_page ? (meta.current_page - 1) * meta.per_page + 1 : 0);
  const to = meta.to ?? (meta.per_page ? Math.min(meta.current_page * meta.per_page, meta.total) : 0);
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-3 text-sm text-gray-600">
    <p aria-live="polite">{to ? `Showing ${from}–${to} of ` : ''}{meta.total} {noun} · Page {meta.current_page} of {meta.last_page}</p>
    <nav aria-label={noun+' pages'} className="flex gap-2"><button type="button" disabled={disabled || meta.current_page <= 1} onClick={()=>onChange(meta.current_page-1)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-700 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40">Previous</button><button type="button" disabled={disabled || meta.current_page >= meta.last_page} onClick={()=>onChange(meta.current_page+1)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-700 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40">Next</button></nav>
  </div>;
}
