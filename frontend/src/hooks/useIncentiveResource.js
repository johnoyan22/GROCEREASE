import { useCallback, useEffect, useState } from 'react';
import { getIncentiveResource } from '../services/api';
import useBackgroundRefresh from './useBackgroundRefresh';

export default function useIncentiveResource(path, query, revision = 0) {
  const [result, setResult] = useState(null);
  const [background, setBackground] = useState(0);
  const serialized = JSON.stringify(query);
  const key = path + ':' + serialized + ':' + revision;
  const refresh = useCallback(() => setBackground(n => n + 1), []);
  useBackgroundRefresh(refresh, Boolean(path?.includes('/worker-incentives') && !path.endsWith('/options')));
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController(); let active = true;
    getIncentiveResource(path, JSON.parse(serialized), { signal: controller.signal }).then(data => {
      if (active && !controller.signal.aborted) setResult({ key, data, error: '', loading: false });
    }).catch(failure => {
      if (active && !controller.signal.aborted && failure.name !== 'AbortError') setResult(previous => ({
        key, error: failure.message, loading: false,
        data: previous?.key === key && ![401, 403, 404].includes(failure.status) ? previous.data : null,
      }));
    });
    return () => { active = false; controller.abort(); };
  }, [path, serialized, key, background]);
  return path && result?.key === key ? result : { data: null, error: '', loading: Boolean(path) };
}
