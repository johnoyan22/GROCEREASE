export const PREFERRED_STORE_KEY = 'grocerease-preferred-store';

export function coordinatePair(value) {
  if (value?.latitude === '' || value?.longitude === '' || value?.latitude == null || value?.longitude == null) return null;
  if (![value.latitude, value.longitude].every(v => typeof v === 'number' || (typeof v === 'string' && v.trim() !== ''))) return null;
  const latitude = Number(value.latitude), longitude = Number(value.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180 ? { latitude, longitude } : null;
}

// A conservative selection heuristic, never a proof of the shopper's physical presence.
export function automaticStore({ stores, radius_m, source, accuracy, eligible }) {
  if (!eligible || ![50, 100].includes(radius_m) || !Array.isArray(stores) || !stores.length) return null;
  const [first, second] = stores;
  if (!Number.isSafeInteger(first.store_id) || first.store_id <= 0 || !Number.isFinite(first.distance_m) || first.distance_m < 0 || first.distance_m > radius_m) return null;
  if (second && (!Number.isFinite(second.distance_m) || second.distance_m < first.distance_m)) return null;
  if (source === 'manual') return !second || second.distance_m - first.distance_m > 1 ? first : null;
  if (source !== 'gps' || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > Math.min(30, radius_m / 3)) return null;
  // Extra margin also protects against an unreturned candidate just outside the radius.
  if (first.distance_m + 2 * accuracy > radius_m) return null;
  if (second && second.distance_m - first.distance_m <= Math.max(1, 2 * accuracy)) return null;
  return first;
}

export function readPreferredStore(storage) {
  try {
    const value = JSON.parse(storage.getItem(PREFERRED_STORE_KEY));
    return Number.isSafeInteger(value?.store_id) && value.store_id > 0 ? value.store_id : null;
  } catch { return null; }
}

export function rememberPreferredStore(storage, id) {
  if (!Number.isSafeInteger(id) || id <= 0) return;
  try { storage.setItem(PREFERRED_STORE_KEY, JSON.stringify({ store_id: id })); } catch { /* Selection still works in memory. */ }
}
