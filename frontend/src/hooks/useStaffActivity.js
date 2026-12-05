import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getStaffActivity, readStaffActivity } from '../services/api';
import useBackgroundRefresh from './useBackgroundRefresh';

export default function useStaffActivity({ recent = false } = {}) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion(current => current + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    getStaffActivity({ recent, signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) {
        if (!data.store_id || !data.unread) throw new Error('Staff activity is unavailable.');
        setState({ data, error: '', loading: false });
      }
    }).catch(error => {
      if (!controller.signal.aborted) setState({ data: null, error: error.message, loading: false });
    });
    return () => controller.abort();
  }, [recent, version]);

  useBackgroundRefresh(reload);
  return { ...state, reload };
}

export function useReadStaffActivity(routes) {
  const { pathname, search, key } = useLocation();
  const area = routes[pathname.split('/').filter(Boolean).at(-1)];

  useEffect(() => {
    if (!area) return;
    const controller = new AbortController();
    const params = new URLSearchParams(search);
    const store = area === 'low_stock' ? params.get('store') : null;
    const product = area === 'low_stock' ? params.get('product') : null;
    getStaffActivity({ signal: controller.signal }).then(data => {
      const through = data.through?.[area];
      if (controller.signal.aborted || !through || (store && String(data.store_id) !== store)) return;
      return readStaffActivity(area, { store: data.store_id, through, ...(product ? { product } : {}) }, controller.signal);
    }).catch(() => { /* A failed acknowledgement keeps the unread badge for the next visit. */ });
    return () => controller.abort();
  }, [area, key, search]);
}
