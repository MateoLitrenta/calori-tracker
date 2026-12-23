import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { preferenceSession, type PreferenceCommand } from '../lib/personalPreferences.ts';

export function usePreferences(owner: string, request: (owner: string, command: PreferenceCommand) => Promise<unknown>) {
  const session = useMemo(() => preferenceSession(owner, request), [owner, request]);
  const resource = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  const { reload } = resource;
  useEffect(() => {
    if (!owner) return;
    const refresh = () => { if (!document.hidden) void reload(); };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [owner, reload]);
  return resource;
}
