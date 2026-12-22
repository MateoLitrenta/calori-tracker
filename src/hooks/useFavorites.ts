import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { templateKey, type FavoriteRequest } from '../lib/quickMeals.ts';

// DailyPanel is keyed by authenticated owner. Ignore late responses even on
// close/reopen. A failed mutation is reconciled by reading, never replayed.
export function useFavorites(owner: string | undefined, request: FavoriteRequest | undefined, open: boolean) {
  return useFavoriteCollection(owner, request, open, templateKey);
}

type Library<T> = { revision: number; items: { id: string; template: T }[] };
export type LibraryRequest<T> = (owner: string, change?: { expected: number; id?: string; template?: T }) => Promise<Library<T>>;

export function useFavoriteCollection<T>(owner: string | undefined, request: LibraryRequest<T> | undefined,
  open: boolean, key: (template: T) => string) {
  const gate = useRef({ sequence: 0, pending: false });
  const [state, setState] = useState<{ data?: Library<T>; status: 'loading' | 'error' | 'ready' | 'saving' | 'saved' }>({ status: 'loading' });
  const refresh = useCallback(async () => {
    if (!owner || !request || gate.current.pending) return;
    const token = ++gate.current.sequence;
    setState({ status: 'loading' });
    try {
      const data = await request(owner);
      if (gate.current.sequence === token) setState({ data, status: 'ready' });
    } catch {
      if (gate.current.sequence === token) setState({ status: 'error' });
    }
  }, [owner, request, gate]);
  useEffect(() => {
    if (!open || !owner || !request) return;
    const active = gate.current;
    const load = () => { void refresh(); };
    load();
    window.addEventListener('focus', load);
    window.addEventListener('online', load);
    return () => {
      window.removeEventListener('focus', load);
      window.removeEventListener('online', load);
      active.sequence++;
      active.pending = false;
    };
  }, [open, owner, request, refresh, gate]);
  const index = useMemo(() => new Map(state.data?.items.map(item => [key(item.template), item])), [key, state.data]);
  const change = async (id?: string, template?: T) => {
    if (!request || !owner || !state.data || gate.current.pending) return;
    gate.current.pending = true;
    const token = ++gate.current.sequence;
    setState({ status: 'saving', data: state.data });
    try {
      const data = await request(owner, { expected: state.data.revision, id, template });
      if (gate.current.sequence !== token) return;
      setState({ status: 'saved', data });
      return true;
    } catch {
      if (gate.current.sequence === token) setState({ status: 'error' });
    } finally {
      if (gate.current.sequence === token) gate.current.pending = false;
    }
  };
  return { index, refresh, change, status: state.status, busy: !state.data || state.status === 'saving' };
}
