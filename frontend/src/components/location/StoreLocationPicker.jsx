import { useEffect, useRef, useState } from 'react';
import { findNearbyStores, getPublicStore, searchPublicStores } from '../../services/api';
import { automaticStore, coordinatePair } from '../../services/storeLocation';
import LocationFields from './LocationFields';
import StoreLogo from '../StoreLogo';

const blank = { latitude: '', longitude: '' };
const openingLabel = { open: 'Open now', closed: 'Closed now', unknown: 'Hours not configured' };

function StoreList({ stores, selectedId, disabled, onChoose }) {
  return <ul className="divide-y divide-gray-100">{stores.slice(0,20).map(store => <li key={store.store_id}>
    <button type="button" aria-label={store.store_id === selectedId ? 'Selected store' : 'Choose '+store.store_name} disabled={disabled || store.store_id === selectedId} onClick={() => onChoose(store)} className="flex w-full min-w-0 items-start gap-3 rounded-lg p-3 text-left hover:bg-green-50 disabled:opacity-70">
      <StoreLogo store={store} />
      <span className="min-w-0 flex-1"><span className="block break-words font-semibold text-gray-900">{store.store_name}</span><span className="mt-1 block break-words text-xs text-gray-600">{store.address}</span><span className="mt-1 block text-xs text-gray-600">{store.distance_m !== undefined ? `About ${Math.round(store.distance_m)} m | ` : ''}{openingLabel[store.opening_status] ?? 'Hours not configured'}</span></span>
      {store.store_id === selectedId && <span className="text-xs font-semibold text-green-800">Selected</span>}
    </button>
  </li>)}</ul>;

}

export default function StoreLocationPicker({ selectedStore, onSelect, canAutoSelect = false, disabled = false }) {
  const trigger = useRef(null), searchInput = useRef(null);
  const [open, setOpen] = useState(false), [point, setPoint] = useState(blank);
  const [nearby, setNearby] = useState(null), [notice, setNotice] = useState(''), [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false), [search, setSearch] = useState(''), [page, setPage] = useState(1);
  const [manual, setManual] = useState({ stores: [], has_more: false }), [searching, setSearching] = useState(false), [searchError, setSearchError] = useState('');
  const [selectionError, setSelectionError] = useState('');
  const current = useRef({ onSelect, eligible: canAutoSelect && !selectedStore?.store_id && !disabled });
  const request = useRef(null), generation = useRef(0), alive = useRef(true);
  useEffect(() => { current.current = { onSelect, eligible: canAutoSelect && !selectedStore?.store_id && !disabled }; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; request.current?.abort(); }; }, []);
  useEffect(() => {
    if (!open || !selectedStore?.store_id) return;
    let active = true; const controller = new AbortController();
    getPublicStore(selectedStore.store_id, { signal: controller.signal }).then(() => { if (active) setSelectionError(''); }).catch(error => {
      if (active && error.name !== 'AbortError') setSelectionError(error.status === 404 ? 'Your selected store is unavailable. Choose another registered store; your cart has been kept.' : 'Could not verify the selected store. You can search for a store or retry.');
    });
    return () => { active = false; controller.abort(); };
  }, [open, selectedStore?.store_id]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController(); let active = true;
    const timer = setTimeout(() => {
      setSearching(true); setSearchError('');
      searchPublicStores({ q: search, page, signal: controller.signal }).then(data => {
        if (!Array.isArray(data.stores)) throw new Error('Could not read the registered store list. Try searching again.');
        if (active) setManual(data);
      }).catch(error => { if (active && error.name !== 'AbortError') setSearchError(error.message); })
        .finally(() => { if (active) setSearching(false); });
    }, 200);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [open, search, page]);

  useEffect(() => { if (!open) return; const target=trigger.current; searchInput.current?.focus(); return () => target?.focus({preventScroll:true}); }, [open]);

  function cancelPending() { generation.current++; request.current?.abort(); setBusy(false); }
  function changePoint(next) { cancelPending(); setPoint(next); setNearby(null); setNotice('This is your selected point. Confirm it to find nearby stores.'); setFailure(''); }
  function choose(store) {
    if (disabled) return;
    cancelPending(); current.current.onSelect?.(store, { automatic: false }); setOpen(false); setNotice('');
  }
  async function lookup(position, source, accuracy, token) {
    setNearby(null);
    const controller = new AbortController(); request.current = controller;
    try {
      const result = await findNearbyStores(position, { signal: controller.signal });
      if (!alive.current || generation.current !== token) return;
      if (!Array.isArray(result.stores) || ![50,100].includes(result.radius_m)) throw new Error('Could not read nearby stores. Use the manual store search.');
      setNearby(result); setFailure('');
      const automatic = automaticStore({ ...result, source, accuracy, eligible: current.current.eligible });
      if (automatic) {
        const accepted = current.current.onSelect?.(automatic, { automatic: true });
        setNotice(accepted === false ? 'Your current store choice and cart were kept. Choose another store explicitly if needed.' : 'Selected the nearest registered store for this first choice: ' + automatic.store_name + '. You can change it below.');
      } else setNotice(source === 'gps' ? `GPS accuracy: approximately ${Math.round(accuracy)} m. Review the nearby stores and choose one; an existing choice is kept.` : 'Stores near your selected point are shown below. This pin does not verify your physical location.');
    } catch (error) {
      if (alive.current && generation.current === token && error.name !== 'AbortError') setFailure(error.message);
    } finally { if (alive.current && generation.current === token) setBusy(false); }
  }
  function useMyLocation() {
    cancelPending(); const token = generation.current; setFailure(''); setNotice('');
    if (window.isSecureContext === false) { setFailure('Device location needs HTTPS (or localhost). Enter a point or search stores instead.'); return; }
    if (!navigator.geolocation) { setFailure('Device location is not supported. Enter a point or search stores instead.'); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(position => {
      if (!alive.current || generation.current !== token) return;
      const next = coordinatePair({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      if (!next || !Number.isFinite(position.coords.accuracy) || position.coords.accuracy < 0) { setBusy(false); setFailure('The device returned an invalid location. Choose a point or a store instead.'); return; }
      setPoint(next); lookup(next, 'gps', position.coords.accuracy, token);
    }, error => {
      if (!alive.current || generation.current !== token) return;
      setBusy(false);
      setFailure(({ 1: 'Location permission was denied.', 2: 'Your location is unavailable.', 3: 'Location request timed out.' })[error.code] + ' Enter a point or search registered stores.');
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  }
  function confirmPoint() {
    cancelPending(); const position = coordinatePair(point);
    if (!position) { setFailure('Enter both valid latitude and longitude, or place a map pin.'); return; }
    setBusy(true); setFailure(''); lookup(position, 'manual', null, generation.current);
  }
  function resetPoint() { cancelPending(); setPoint(blank); setNearby(null); setNotice('Location cleared. Your store choice is kept.'); setFailure(''); }
  function close() { cancelPending(); setOpen(false); }
  const rows = nearby?.stores ?? [];
  return <section aria-label="Store location selection" className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 text-sm">
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]"><StoreLogo store={selectedStore} /><div className="min-w-0"><p className="text-xs text-gray-500">{selectedStore?.store_id ? 'Shopping at' : 'Your supermarket'}</p><p className="break-words font-semibold text-gray-900">{selectedStore?.store_name || 'Choose a supermarket'}</p></div><button ref={trigger} type="button" aria-expanded={open} disabled={disabled} onClick={() => open ? close() : setOpen(true)} className="col-span-2 min-h-11 justify-self-end rounded-lg border border-green-700 px-3 py-2 font-semibold text-green-800 disabled:opacity-50 sm:col-span-1">{open ? 'Close location choices' : selectedStore?.store_id ? 'Change store' : 'Choose location'}</button></div>
    {open && <div className="mt-4 space-y-4" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation();close(); } }}>
      {busy && <p role="status">Finding nearby registered stores...</p>}
      {failure && <p role="alert" className="text-red-700">{failure}</p>}
      {selectionError && <p role="alert" className="text-red-700">{selectionError}</p>}
      {notice && <p role="status" className="text-gray-600">{notice}</p>}
      <details className="rounded-lg border border-gray-200 p-3"><summary className="cursor-pointer font-semibold">Find stores near me</summary><div className="mt-3 space-y-3">
        <div className="flex flex-wrap gap-2"><button type="button" disabled={disabled || busy} onClick={useMyLocation} className="rounded-lg bg-green-700 px-3 py-2 text-white disabled:opacity-50">Use my location</button><button type="button" onClick={resetPoint} className="rounded-lg border border-gray-300 px-3 py-2">Clear location</button></div>
        <LocationFields value={point} onChange={changePoint} stores={nearby ? rows : manual.stores} disabled={disabled} />
        <button type="button" disabled={disabled || busy} onClick={confirmPoint} className="rounded-lg border border-green-700 px-3 py-2 text-green-800 disabled:opacity-50">Confirm selected point and find stores</button>
      </div></details>
      {nearby && <section aria-label="Nearby registered stores"><h3 className="font-semibold">Registered stores within {nearby.radius_m} m</h3>{rows.length ? <StoreList stores={rows} selectedId={selectedStore?.store_id} disabled={disabled} onChoose={choose} /> : <p className="my-2">No registered stores found within {nearby.radius_m} m. Search by name below to choose manually.</p>}{nearby.has_more && <p className="text-xs text-gray-600">Showing the 20 nearest stores. Search by name for other registered stores.</p>}<p className="text-xs text-gray-600">Distances are estimates, not walking routes or proof of your location.</p></section>}
      <section aria-label="Search registered stores" className="border-t border-gray-200 pt-3"><label className="block font-semibold">Search registered stores<input ref={searchInput} type="search" maxLength={100} value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="Store name or address" className="mt-2 min-h-11 w-full rounded-lg border border-gray-300 p-2 text-base" /></label>
        {searching && <p role="status">Searching stores...</p>}{searchError && <p role="alert" className="text-red-700">{searchError}</p>}
        {!searching && !searchError && (manual.stores.length ? <StoreList stores={manual.stores} selectedId={selectedStore?.store_id} disabled={disabled} onChoose={choose} /> : <p className="my-3">No active registered stores match your search.</p>)}
        <div className="mt-2 flex items-center gap-3"><button type="button" disabled={page === 1 || searching} onClick={() => setPage(n => n - 1)} className="min-h-11 rounded border px-3 disabled:opacity-40">Previous stores</button><span>Page {page}</span><button type="button" disabled={!manual.has_more || searching} onClick={() => setPage(n => n + 1)} className="min-h-11 rounded border px-3 disabled:opacity-40">Next stores</button></div>
      </section>
    </div>}
  </section>;
}
