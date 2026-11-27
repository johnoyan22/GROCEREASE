import { lazy, Suspense, useState } from 'react';
const LocationMap = lazy(() => import('./LocationMap'));

export default function LocationFields({ value, onChange, stores, disabled = false }) {
  const [mapOpen, setMapOpen] = useState(false);
  return <fieldset disabled={disabled} className="min-w-0 space-y-3 border-0 p-0">
    <button type="button" onClick={() => setMapOpen(v => !v)} className="rounded-lg border border-green-700 bg-white px-3 py-2 text-sm text-green-800">{mapOpen ? 'Hide map' : 'Choose on map'}</button>
    {mapOpen && <Suspense fallback={<p role="status">Loading map...</p>}><LocationMap value={value} stores={stores} onChange={next => { if (!disabled) onChange(next); }} /></Suspense>}
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <label className="block text-sm">Latitude<input type="number" step="any" min="-90" max="90" value={value.latitude} onChange={e => onChange({ ...value, latitude: e.target.value })} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-white p-2 text-base" /></label>
      <label className="block text-sm">Longitude<input type="number" step="any" min="-180" max="180" value={value.longitude} onChange={e => onChange({ ...value, longitude: e.target.value })} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-white p-2 text-base" /></label>
    </div>
  </fieldset>;
}
