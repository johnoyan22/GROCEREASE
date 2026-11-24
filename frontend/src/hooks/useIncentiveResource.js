import { useEffect, useState } from 'react';
import { getIncentiveResource } from '../services/api';

export default function useIncentiveResource(path, query, revision = 0) {
  const [result, setResult] = useState(null);
  const serialized = JSON.stringify(query);
  const key = path + ':' + serialized + ':' + revision;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController(); let active = true;
    getIncentiveResource(path, JSON.parse(serialized), { signal: controller.signal }).then(data => {
      if (active && !controller.signal.aborted) setResult({ key, data, error: '', loading: false });
    }).catch(failure => {
      if (active && !controller.signal.aborted && failure.name !== 'AbortError') setResult({ key, data: null, error: failure.message, loading: false });
    });
    return () => { active = false; controller.abort(); };
  }, [path, serialized, key]);
  return path && result?.key === key ? result : { data: null, error: '', loading: Boolean(path) };
}
