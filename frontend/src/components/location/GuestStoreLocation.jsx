import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { findNearbyStores, searchPublicStores } from '../../services/api';
import { automaticStore, coordinatePair, readPreferredStore, rememberPreferredStore, PREFERRED_STORE_KEY } from '../../services/storeLocation';

const LocationMap = lazy(() => import('./LocationMap'));
const blank = { latitude: '', longitude: '' };

// Landing sets a location. Explicit store changes remain in the signed-in workspace.
export default function GuestStoreLocation() {
  const [point, setPoint] = useState(blank), [stores, setStores] = useState([]);
  const [busy, setBusy] = useState(false), [confirmed, setConfirmed] = useState(false), [failure, setFailure] = useState('');
  const [notice, setNotice] = useState(() => readPreferredStore(sessionStorage) ? 'Your nearby-store preference is ready for sign-in. You can update your location below.' : 'Set your location to start with a nearby store after sign-in.');
  const alive = useRef(true), generation = useRef(0), request = useRef(null);
  useEffect(() => {
    alive.current = true;
    const token = ++generation.current;
    const controller = new AbortController();
    searchPublicStores({ signal: controller.signal }).then(data => {
      if (alive.current && generation.current === token && Array.isArray(data.stores)) setStores(data.stores);
    }).catch(() => { /* The map and device location work independently of store markers. */ });
    return () => { alive.current = false; controller.abort(); request.current?.abort(); };
  }, []);

  function clearPreference() {
    try { sessionStorage.removeItem(PREFERRED_STORE_KEY); } catch { /* No access is granted by a stored preference. */ }
  }
  function cancelPending() { generation.current++; request.current?.abort(); setBusy(false); }
  function changePoint(next) {
    cancelPending(); clearPreference(); setPoint(next); setConfirmed(false); setFailure('');
    setNotice('Use this location to find your nearest registered store.');
  }
  async function lookup(position, source, accuracy, token) {
    const controller = new AbortController(); request.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const result = await findNearbyStores(position, { signal: controller.signal });
      if (!alive.current || generation.current !== token) return;
      if (!Array.isArray(result.stores) || ![50, 100].includes(result.radius_m)) throw new Error('Nearby stores could not be checked. Try again.');
      setStores(result.stores); setConfirmed(true);
      const nearest = automaticStore({ ...result, source, accuracy, eligible: true });
      if (nearest) {
        // Only a derived store ID crosses sign-in, never the shopper's coordinates.
        rememberPreferredStore(sessionStorage, nearest.store_id);
        setNotice('Nearby store: ' + nearest.store_name + '. We’ll start here after sign-in. You can change stores anytime.');
      } else if (!result.stores.length) {
        setNotice('No registered stores within ' + result.radius_m + ' m. You can still choose a store after sign-in.');
      } else {
        setNotice(source === 'gps' ? 'Location accuracy is about ' + Math.round(accuracy) + ' m. A clear nearest store could not be determined; choose one after sign-in.' : 'Several stores are equally close. Choose your store after sign-in.');
      }
    } catch (error) {
      if (alive.current && generation.current === token) setFailure(error.name === 'AbortError' ? 'Nearby-store lookup timed out. Try again or continue to sign in.' : error.message);
    } finally {
      clearTimeout(timer);
      if (alive.current && generation.current === token) setBusy(false);
    }
  }
  function useMyLocation() {
    cancelPending(); clearPreference(); setConfirmed(false); setFailure('');
    const token = generation.current;
    if (window.isSecureContext === false) { setFailure('Device location needs HTTPS (or localhost). Tap the map instead.'); return; }
    if (!navigator.geolocation) { setFailure('Device location is not supported. Tap the map instead.'); return; }
    setBusy(true); setNotice('Finding your location…');
    navigator.geolocation.getCurrentPosition(position => {
      if (!alive.current || generation.current !== token) return;
      const next = coordinatePair({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      if (!next || !Number.isFinite(position.coords.accuracy) || position.coords.accuracy < 0) { setBusy(false); setFailure('The device returned an invalid location. Tap the map instead.'); return; }
      setPoint(next); lookup(next, 'gps', position.coords.accuracy, token);
    }, error => {
      if (!alive.current || generation.current !== token) return;
      setBusy(false); setNotice('');
      setFailure(({ 1: 'Location permission was denied.', 2: 'Your location is unavailable.', 3: 'Location request timed out.' })[error.code] + ' Tap the map instead.');
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  }
  function confirmPoint() {
    cancelPending(); clearPreference(); setFailure('');
    const position = coordinatePair(point);
    if (!position) return;
    setBusy(true); setNotice('Finding nearby stores…'); lookup(position, 'manual', null, generation.current);
  }
  function reset() {
    cancelPending(); clearPreference(); setPoint(blank); setConfirmed(false); setFailure('');
    setNotice('Location cleared. You can choose a store after sign-in.');
  }
  return <section aria-label="Your shopping location" className="min-w-0 text-sm">
    <button type="button" onClick={useMyLocation} disabled={busy} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-green-800 px-4 py-2 font-semibold text-white hover:bg-green-900 disabled:opacity-50"><LocateFixed className="h-4 w-4" aria-hidden="true" />{busy ? 'Finding nearby stores…' : 'Use my location'}</button>
    <Suspense fallback={<div role="status" className="mt-3 flex h-72 items-center justify-center rounded-xl bg-gray-50 text-gray-600">Loading map…</div>}>
      <LocationMap value={point} onChange={changePoint} stores={stores} instructions="Tap the map or drag the blue pin to set your location." unavailableText="Map unavailable. Use my location or continue to sign in." />
    </Suspense>
    {coordinatePair(point) && <div className="mt-3 flex flex-wrap items-center gap-2">
      {!confirmed && <button type="button" disabled={busy} onClick={confirmPoint} className="min-h-11 rounded-lg border border-green-800 px-3 py-2 font-semibold text-green-900 disabled:opacity-50">Use this location</button>}
      <button type="button" onClick={reset} className="min-h-11 rounded-lg px-3 py-2 text-gray-600 underline underline-offset-4">Clear location</button>
    </div>}
    {failure ? <p role="alert" className="mt-3 text-red-700">{failure}</p> : <p role="status" className="mt-3 leading-relaxed text-gray-600">{notice}</p>}
  </section>;
}
