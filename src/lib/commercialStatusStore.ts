import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { CommercialStatusLoadError, fetchCommercialStatus } from '../services/commercial.ts';
import type { CommercialStatus } from '../types/commercialUsage.ts';

type EnabledStatus = Extract<CommercialStatus, { enabled: true }>;
export type CommercialStatusState =
  | { status: 'inactive' | 'loading' | 'disabled' | 'error'; value: null; refreshing: false; refreshError: false; availableContext: boolean }
  | { status: 'ready'; value: EnabledStatus; refreshing: boolean; refreshError: boolean; availableContext: true };

export type CommercialStatusResource = CommercialStatusState & { refresh: () => void };
type LoadStatus = (ownerId: string, signal: AbortSignal) => Promise<CommercialStatus>;
type ActiveRequest = { controller: AbortController; outdated: boolean };

const emptyState = (status: 'inactive' | 'loading' | 'disabled' | 'error', availableContext = false): CommercialStatusState =>
  ({ status, value: null, refreshing: false, refreshError: false, availableContext });
const inactive = emptyState('inactive');
const loading = emptyState('loading');
const initial = { ownerId: null, state: inactive };
const changes = new Set<(ownerId: string) => void>();

export function notifyCommercialStatusChanged(ownerId: string) {
  for (const listener of changes) listener(ownerId);
}

export function createCommercialStatusStore(load: LoadStatus) {
  let snapshot: { ownerId: string | null; state: CommercialStatusState } = initial;
  let generation = 0;
  let scheduled: number | undefined;
  let activeRequest: ActiveRequest | undefined;
  let resetTimer: ReturnType<typeof setTimeout> | undefined;
  let triggeredReset: number | undefined;
  const listeners = new Set<() => void>();

  function publish(ownerId: string | null, state: CommercialStatusState) {
    snapshot = { ownerId, state };
    for (const listener of listeners) listener();
  }

  function clearReset() {
    clearTimeout(resetTimer);
    resetTimer = undefined;
  }

  function scheduleReset(ownerId: string, value: EnabledStatus, epoch: number) {
    clearReset();
    const reset = Date.parse(value.usage.nextDailyReset);
    const delay = reset - Date.now();
    if (!(delay > 0 && delay <= 2_147_483_647) || triggeredReset === reset) return;
    resetTimer = setTimeout(() => {
      if (generation !== epoch) return;
      resetTimer = undefined;
      triggeredReset = reset;
      refresh(ownerId, true);
    }, delay);
  }

  async function fetchStatus(ownerId: string, epoch: number) {
    const request = { controller: new AbortController(), outdated: false };
    activeRequest = request;
    const previous = snapshot.state;
    if (previous.status === 'ready') publish(ownerId, { ...previous, refreshing: true, refreshError: false });
    else if (previous.status !== 'loading') publish(ownerId, emptyState('loading', previous.availableContext));

    try {
      // The authenticated result is language-neutral. Translate failures in the view.
      const result = await load(ownerId, request.controller.signal);
      if (epoch !== generation || request.outdated) return;
      if (result.enabled === false) {
        clearReset();
        publish(ownerId, emptyState('disabled'));
      }
      else if (result.enabled === true && result.entitlements && result.usage) {
        scheduleReset(ownerId, result, epoch);
        publish(ownerId, { status: 'ready', value: result, refreshing: false, refreshError: false, availableContext: true });
      } else throw new Error('Invalid commercial status');
    } catch (error) {
      if (epoch !== generation || request.outdated) return;
      if (previous.status === 'ready') publish(ownerId, { ...previous, refreshing: false, refreshError: true });
      else publish(ownerId, emptyState('error', previous.availableContext ||
        (error instanceof CommercialStatusLoadError && error.availableContext)));
    } finally {
      if (activeRequest === request) activeRequest = undefined;
      if (epoch === generation && request.outdated) refresh(ownerId);
    }
  }

  function refresh(ownerId: string | null, afterMutation = false) {
    if (!ownerId || snapshot.ownerId !== ownerId || (afterMutation && snapshot.state.status === 'disabled')) return;
    if (activeRequest) {
      // If the GET started before the operation finished, its value may be obsolete.
      // All mutations during that GET are covered by one trailing refresh.
      if (afterMutation) activeRequest.outdated = true;
      return;
    }
    const epoch = generation;
    if (scheduled === epoch) return;
    scheduled = epoch;
    queueMicrotask(() => {
      if (epoch !== generation) return;
      scheduled = undefined;
      void fetchStatus(ownerId, epoch);
    });
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => snapshot,
    getServerSnapshot: () => initial,
    setOwner(ownerId: string | null) {
      if (snapshot.ownerId === ownerId) return;
      generation += 1;
      scheduled = undefined;
      clearReset();
      triggeredReset = undefined;
      activeRequest?.controller.abort();
      activeRequest = undefined;
      publish(ownerId, ownerId ? loading : inactive);
      refresh(ownerId);
    },
    refresh,
    recover() {
      const { ownerId, state } = snapshot;
      if (state.status === 'error' || state.refreshError) refresh(ownerId);
    },
  };
}

export function useCommercialStatus(ownerId: string | null): CommercialStatusResource {
  const [store] = useState(() => createCommercialStatusStore((id, signal) => fetchCommercialStatus(id, 'es', signal)));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);

  useEffect(() => {
    store.setOwner(ownerId);
    return () => store.setOwner(null);
  }, [ownerId, store]);

  useEffect(() => {
    const changed = (id: string) => store.refresh(id, true);
    changes.add(changed);
    const whenVisible = () => {
      if (document.visibilityState !== 'hidden') store.recover();
    };
    window.addEventListener('online', store.recover);
    window.addEventListener('focus', whenVisible);
    document.addEventListener('visibilitychange', whenVisible);
    return () => {
      changes.delete(changed);
      window.removeEventListener('online', store.recover);
      window.removeEventListener('focus', whenVisible);
      document.removeEventListener('visibilitychange', whenVisible);
    };
  }, [store]);

  return useMemo(() => {
    // Effects can run after paint. Always compare ownership before returning data.
    const state = snapshot.ownerId === ownerId ? snapshot.state : ownerId ? loading : inactive;
    return { ...state, refresh: () => store.refresh(ownerId) };
  }, [ownerId, snapshot, store]);
}
