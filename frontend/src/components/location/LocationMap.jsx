import { useEffect, useRef, useState } from 'react';
import { AttributionControl, Map, Marker, NavigationControl, Popup, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { coordinatePair } from '../../services/storeLocation';

setWorkerUrl(workerUrl);
const styleUrl = import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';
const emptyStores = [];

function pinElement(label, store = false) {
  const element = document.createElement('button');
  element.type = 'button'; element.setAttribute('aria-label', label); element.title = label;
  element.style.cssText = `width:30px;height:30px;border:3px solid white;border-radius:50%;background:${store ? '#166534' : '#1d4ed8'};color:white;box-shadow:0 1px 5px #0006;font-size:17px;cursor:${store ? 'pointer' : 'grab'}`;
  element.textContent = store ? '▣' : '●';
  return element;
}

export default function LocationMap({ value, onChange, stores = emptyStores, instructions = 'Click the map or drag the blue location pin, then confirm below. Green markers are registered stores. Without a selected point, the map starts in Cebu City.', unavailableText = 'Map unavailable. Enter coordinates or search registered stores.' }) {
  const host = useRef(null), instance = useRef(null), current = useRef({ value, onChange });
  const [status, setStatus] = useState('loading');
  useEffect(() => { current.current = { value, onChange }; });
  useEffect(() => {
    let active = true, failed = false, map, pin, resize;
    const markers = [];
    const fail = () => {
      clearTimeout(timer);
      failed = true;
      if (active) setStatus('error');
    };
    const timer = setTimeout(fail, 15000);
    const setPoint = position => {
      if (!active || failed) return;
      const point = coordinatePair({ latitude: position.lat, longitude: position.lng });
      if (point) current.current.onChange({ latitude: point.latitude.toFixed(7), longitude: point.longitude.toFixed(7) });
    };
    try {
      const initial = coordinatePair(current.current.value);
      map = new Map({
        container: host.current, style: styleUrl,
        center: initial ? [initial.longitude, initial.latitude] : [123.8854, 10.3157],
        zoom: initial ? 18 : 13, attributionControl: false, renderWorldCopies: false,
        dragRotate: false, pitchWithRotate: false, maxPitch: 0, scrollZoom: false,
      });
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      map.addControl(new AttributionControl({ compact: false }), 'bottom-right');
      map.touchZoomRotate.disableRotation();
      pin = new Marker({ element: pinElement('Selected location pin'), draggable: true });
      pin.on('dragend', () => setPoint(pin.getLngLat()));
      map.on('click', event => setPoint(event.lngLat));
      map.on('error', fail);
      map.on('webglcontextlost', fail);
      map.once('load', () => {
        clearTimeout(timer);
        if (active && !failed) setStatus('ready');
      });
      instance.current = { map, pin, markers };
      resize = new ResizeObserver(() => map.resize()); resize.observe(host.current);
    } catch { clearTimeout(timer); fail(); }
    return () => {
      active = false; clearTimeout(timer); resize?.disconnect();
      markers.forEach(marker => marker.remove()); pin?.remove(); map?.remove(); instance.current = null;
    };
  }, []);
  useEffect(() => {
    if (status !== 'ready' || !instance.current) return;
    const { map, pin, markers } = instance.current, point = coordinatePair(value);
    if (point) {
      pin.setLngLat([point.longitude, point.latitude]).addTo(map);
      map.jumpTo({ center: [point.longitude, point.latitude] });
    } else pin.remove();
    markers.splice(0).forEach(marker => marker.remove());
    for (const store of stores.slice(0, 20)) {
      const position = coordinatePair(store); if (!position || !store.location_ready) continue;
      const element = pinElement(store.store_name, true);
      const text = document.createElement('p');
      text.textContent = store.store_name + (store.is_demo ? ' · Demo store' : '') + ' · ' + store.address;
      // Public catalog fields are text, never HTML or instructions to the renderer.
      const popup = new Popup({ offset: 18 }).setDOMContent(text);
      const marker = new Marker({ element }).setLngLat([position.longitude, position.latitude]).setPopup(popup).addTo(map);
      element.addEventListener('click', event => { event.stopPropagation(); marker.togglePopup(); });
      element.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); marker.togglePopup(); } });
      markers.push(marker);
    }
  }, [value, stores, status]);
  return <div className="mt-3 space-y-2">
    {status === 'loading' && <p role="status" className="text-xs text-gray-600">Loading map...</p>}
    {status === 'error' && <p role="status" className="rounded-lg border border-gray-200 p-3 text-sm">{unavailableText}</p>}
    <div ref={host} aria-label="Location map" className={status === 'error' ? 'hidden' : 'h-72 min-w-0 w-full rounded-xl border border-gray-200 [&_.maplibregl-ctrl-attrib]:max-w-full [&_.maplibregl-ctrl-attrib]:whitespace-normal'} />
    {status === 'ready' && instructions && <p className="text-xs text-gray-600">{instructions}</p>}
  </div>;
}
