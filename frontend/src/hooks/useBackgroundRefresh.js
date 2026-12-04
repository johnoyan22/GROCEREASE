import { useEffect } from 'react';

export default function useBackgroundRefresh(refresh, enabled = true, interval = 30000) {
  useEffect(() => {
    if (!enabled) return;
    const whenVisible = () => { if (!document.hidden) refresh(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('grocerease-data-changed', refresh);
    document.addEventListener('visibilitychange', whenVisible);
    const timer = window.setInterval(whenVisible, interval);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('grocerease-data-changed', refresh);
      document.removeEventListener('visibilitychange', whenVisible);
      window.clearInterval(timer);
    };
  }, [enabled, interval, refresh]);
}
