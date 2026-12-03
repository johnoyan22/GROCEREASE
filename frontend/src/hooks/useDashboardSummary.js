import { useCallback, useEffect, useState } from 'react';
import { getDashboardSummary } from '../services/api';

export default function useDashboardSummary(role, refreshKey = '') {
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [version, setVersion] = useState(0);
  const reload = useCallback(({ keepData = false } = {}) => {
    setState(current => ({ data: keepData ? current.data : null, loading: true, error: '' }));
    setVersion(current => current + 1);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    getDashboardSummary({ signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setState(data.role === role
        ? { data, loading: false, error: '' }
        : { data: null, loading: false, error: 'Your account role changed. Sign in again.' });
    }).catch(error => {
      if (!controller.signal.aborted && error.name !== 'AbortError') setState(current => ({
        // A ranking retry can keep the last summary through a transient failure.
        data: !error.status || error.status >= 500 ? current.data : null,
        loading: false, error: error.message,
      }));
    });
    return () => controller.abort();
  }, [role, refreshKey, version]);
  useEffect(() => {
    window.addEventListener('grocerease-data-changed', reload);
    window.addEventListener('focus', reload);
    const timer = window.setInterval(reload, 60000);
    return () => {
      window.removeEventListener('grocerease-data-changed', reload);
      window.removeEventListener('focus', reload);
      window.clearInterval(timer);
    };
  }, [reload]);
  return { ...state, reload };
}
