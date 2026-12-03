import { useCallback, useEffect, useRef, useState } from 'react';
import { CoachGoalsError, fetchCoachGoalHistory, type CoachGoalHistoryFilter } from '../services/coachGoals';
import type { CoachGoal } from '../utils/coachGoals';

type HistoryError = 'unauthorized' | 'unavailable';

interface HistoryState {
  ownerId?: string;
  filter: CoachGoalHistoryFilter;
  status: 'loading' | 'ready' | 'error' | 'disabled';
  goals: CoachGoal[];
  completedCount: number;
  hasMore: boolean;
  nextOffset: number;
  loadingMore: boolean;
  error?: HistoryError;
  loadError?: HistoryError;
}

function initial(ownerId: string | undefined, filter: CoachGoalHistoryFilter): HistoryState {
  return { ownerId, filter, status: 'loading', goals: [], completedCount: 0, hasMore: false, nextOffset: 0, loadingMore: false };
}

function historyError(error: unknown): HistoryError {
  return error instanceof CoachGoalsError && error.code === 'unauthorized' ? 'unauthorized' : 'unavailable';
}

export function useCoachGoalHistory(userId?: string, filter: CoachGoalHistoryFilter = 'all') {
  const [state, setState] = useState(() => initial(userId, filter));
  const generation = useRef(0);
  const pagePending = useRef(false);
  const invalidate = useCallback(() => {
    generation.current++;
    pagePending.current = false;
  }, []);
  const current = state.ownerId === userId && state.filter === filter ? state : initial(userId, filter);
  const reload = useCallback(async () => {
    if (!userId) return;
    const id = ++generation.current;
    pagePending.current = false;
    const seed = initial(userId, filter);
    setState(seed);
    try {
      const page = await fetchCoachGoalHistory(userId, filter, 0);
      if (generation.current !== id) return;
      setState({ ...seed, ...page, status: 'ready', nextOffset: page.goals.length });
    } catch (error) {
      if (generation.current !== id) return;
      setState({ ...seed, status: error instanceof CoachGoalsError && error.code === 'goals_disabled' ? 'disabled' : 'error',
        error: historyError(error) });
    }
  }, [userId, filter]);

  const loadMore = async () => {
    if (!userId || current.status !== 'ready' || !current.hasMore || pagePending.current) return;
    const id = generation.current;
    pagePending.current = true;
    setState({ ...current, loadingMore: true, loadError: undefined });
    try {
      const page = await fetchCoachGoalHistory(userId, filter, current.nextOffset);
      if (generation.current !== id) return;
      const seen = new Set(current.goals.map(goal => goal.id));
      setState({ ...current, ...page, goals: [...current.goals, ...page.goals.filter(goal => !seen.has(goal.id))],
        nextOffset: current.nextOffset + page.goals.length, loadingMore: false });
    } catch (error) {
      if (generation.current === id) setState({ ...current, loadingMore: false, loadError: historyError(error) });
    } finally {
      if (generation.current === id) pagePending.current = false;
    }
  };

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void reload(); });
    const refresh = () => { if (document.visibilityState !== 'hidden') void reload(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      mounted = false;
      invalidate();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reload, invalidate]);

  return { ...current, reload, loadMore };
}
