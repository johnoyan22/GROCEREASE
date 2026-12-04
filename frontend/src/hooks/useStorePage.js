import { useCallback, useEffect, useState } from 'react';
import useBackgroundRefresh from './useBackgroundRefresh';

export default function useStorePage(loader, query, polling = false) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState({ key: '', data: null, error: '' });
  const queryKey = JSON.stringify(query);
  const key = queryKey + ':' + revision;
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    const controller = new AbortController(); let active = true;
    loader({ ...JSON.parse(queryKey), signal: controller.signal }).then((data) => {
      if (!data.store || !data.pagination || data.pagination.current_page < 1 || data.pagination.current_page > data.pagination.last_page) throw new Error('Unexpected response. Please retry.');
      if (active) setResponse({ key, queryKey, data, error: '' });
    }).catch((error) => {
      if (active && error.name !== 'AbortError') setResponse(current => ({
        key, queryKey, error: error.message || 'Could not load this page.',
        data: current.queryKey === queryKey && ![401, 403, 404].includes(error.status) ? current.data : null,
      }));
    });
    return () => { active = false; controller.abort(); };
  }, [loader, queryKey, key]);
  useBackgroundRefresh(reload, polling);
  const data = response.queryKey === queryKey ? response.data : null;
  const loading = !data && response.key !== key;
  return { loading, data, store: response.data?.store ?? null,
    error: loading ? '' : response.error, reload };
}
