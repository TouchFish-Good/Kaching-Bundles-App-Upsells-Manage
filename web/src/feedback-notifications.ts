import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

type Counts = { feedback: number; comments: number };
export function useFeedbackNotifications() {
  const [counts, setCounts] = useState<Counts>({ feedback: 0, comments: 0 });
  const pending = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    pending.current?.abort();
    if (document.visibilityState !== 'visible') return;
    const controller = new AbortController(); pending.current = controller;
    api<Counts>('/feedback-notifications', { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setCounts(result);
    }).catch(() => { /* Keep the last known state on a temporary failure. */ });
  }, []);
  useEffect(() => {
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer); pending.current?.abort();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [refresh]);
  return { counts, refresh };
}
