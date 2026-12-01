import { useState } from 'react';
import { CaretDown, Trophy } from '@phosphor-icons/react';
import { useCoachGoalHistory } from '../hooks/useCoachGoalHistory';
import type { CoachGoalHistoryFilter } from '../services/coachGoals';
import { goalEffectiveToday, type CoachGoal } from '../utils/coachGoals';
import CoachGoalCard from './CoachGoalCard';
import SegmentedControl from './SegmentedControl';

const filters = [
  { value: 'all', label: 'Todos' },
  { value: 'fulfilled', label: 'Cumplidos' },
  { value: 'not_reached', label: 'No alcanzados' },
] as const;
const monthName = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function byClosingMonth(goals: CoachGoal[]) {
  const grouped = new Map<string, CoachGoal[]>();
  for (const goal of goals) {
    const date = goal.status === 'cancelled' ? goalEffectiveToday(new Date(goal.updatedAt)) : goal.endDate;
    const month = date.slice(0, 7);
    const bucket = grouped.get(month);
    if (bucket) bucket.push(goal);
    else grouped.set(month, [goal]);
  }
  return [...grouped].sort(([a], [b]) => b.localeCompare(a));
}

export default function ProfileAchievements({ userId }: { userId: string }) {
  const [filter, setFilter] = useState<CoachGoalHistoryFilter>('all');
  const history = useCoachGoalHistory(userId, filter);
  const today = goalEffectiveToday();
  const grouped = byClosingMonth(history.goals);

  return <section className="profile-panel profile-goal-history" aria-labelledby="profile-goals-heading">
    <h2 id="profile-goals-heading" className="profile-section-title"><Trophy size={20} aria-hidden="true" /> Logros y objetivos</h2>
    {history.status === 'ready' && <p className="profile-goal-total"><strong>{history.completedCount}</strong>
      {history.completedCount === 1 ? 'objetivo cumplido' : 'objetivos cumplidos'}</p>}
    {history.status === 'loading' && <p className="profile-muted" role="status">Consultando tus objetivos…</p>}
    {history.status === 'disabled' ? <p className="profile-muted">El historial de objetivos todavía no está habilitado.</p>
      : <>
          {history.error && <p className="profile-muted" role="alert">{history.error}</p>}
          {history.status === 'error' && <button type="button" className="coach-goal-control" onClick={() => { void history.reload(); }}>Reintentar</button>}
          <details className="profile-goal-disclosure">
            <summary>Historial de objetivos <CaretDown size={18} aria-hidden="true" /></summary>
            <SegmentedControl className="profile-goal-filters" label="Filtrar objetivos" options={filters} value={filter} onChange={setFilter} />
            {history.loadError && <p className="profile-muted" role="alert">{history.loadError}</p>}
            {history.status === 'ready' && grouped.length === 0 && <p className="profile-muted">
              {filter === 'all' ? 'Acá vas a ver tus objetivos finalizados o cancelados.' : 'Todavía no hay objetivos que coincidan con este filtro.'}
            </p>}
            {grouped.map(([month, goals]) => <div key={month} className="profile-goal-month">
              <h3><time dateTime={month}>{monthName.format(new Date(month + '-01T12:00:00Z'))}</time></h3>
              <div className="coach-goal-list">
                {goals.map(goal => <CoachGoalCard key={goal.id} goal={goal} today={today} />)}
              </div>
            </div>)}
            {history.hasMore && <button type="button" className="coach-goal-control" disabled={history.loadingMore}
              onClick={() => { void history.loadMore(); }}>{history.loadingMore ? 'Cargando…' : 'Cargar más objetivos'}</button>}
          </details>
        </>}
  </section>;
}
