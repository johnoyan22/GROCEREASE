export default function RecordsSkeleton({ label, rows = 3 }) {
  return <div role="status" className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
    <span className="sr-only">{label}</span>
    {Array.from({ length: rows }, (_, index) => <div aria-hidden="true" key={index} className="flex min-h-9 items-center gap-3 motion-safe:animate-pulse">
      <div className="h-3 w-1/4 rounded bg-gray-200" />
      <div className="h-3 w-1/2 rounded bg-gray-100" />
    </div>)}
  </div>;
}
