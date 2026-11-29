export default function RecordPager({ meta, noun = 'records', onChange }) {
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-3 text-sm text-gray-600">
    <p aria-live="polite">Showing {meta.from ?? 0}–{meta.to ?? 0} of {meta.total} {noun} · Page {meta.current_page} of {meta.last_page}</p>
    <nav aria-label={noun+' pages'} className="flex gap-2"><button type="button" disabled={meta.current_page <= 1} onClick={()=>onChange(meta.current_page-1)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-700 disabled:opacity-40">Previous</button><button type="button" disabled={meta.current_page >= meta.last_page} onClick={()=>onChange(meta.current_page+1)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-700 disabled:opacity-40">Next</button></nav>
  </div>;
}
