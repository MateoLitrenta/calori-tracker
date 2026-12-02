import { useState } from 'react';
import { CaretDown, Trophy } from '@phosphor-icons/react';
import { useCoachGoalHistory } from '../hooks/useCoachGoalHistory';
import type { CoachGoalHistoryFilter } from '../services/coachGoals';
import { goalEffectiveToday, type CoachGoal } from '../utils/coachGoals';
import CoachGoalCard from './CoachGoalCard';
import SegmentedControl from './SegmentedControl';
import './ProfileAchievements.css';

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

  return <section className="profile-panel profile-achievements" aria-labelledby="profile-goals-heading">
    <header className="profile-achievements-heading">
      <h2 id="profile-goals-heading" className="profile-section-title">
        <span className="profile-achievements-icon"><Trophy size={24} weight="duotone" aria-hidden="true" /></span>
        Logros y objetivos
      </h2>
      {history.status === 'ready' && <p className="profile-achievements-total profile-goal-total">
        <strong>{history.completedCount.toLocaleString('es-AR')}</strong>{' '}
        <span>{history.completedCount === 1 ? 'objetivo cumplido' : 'objetivos cumplidos'}</span>
      </p>}
      {history.status === 'loading' && <p className="profile-achievements-feedback" role="status">Consultando tus objetivos…</p>}
    </header>
    {history.status === 'disabled' ? <p className="profile-achievements-feedback profile-achievements-unavailable">El historial de objetivos todavía no está habilitado.</p>
      : <>
          {history.status === 'error' && <div className="profile-achievements-error">
            <p role="alert">{history.error || 'No pudimos consultar tu historial de objetivos.'}</p>
            <button type="button" className="coach-goal-control" onClick={() => { void history.reload(); }}>Reintentar</button>
          </div>}
          <details className="profile-achievements-disclosure profile-goal-disclosure">
            <summary className="profile-achievements-toggle">Historial de objetivos <CaretDown size={16} aria-hidden="true" /></summary>
            <div className="profile-achievements-history">
              <SegmentedControl className="profile-achievements-filters segmented-control--glass"
                label="Filtrar objetivos" options={filters} value={filter} onChange={setFilter} />
              <div className="profile-achievements-results" aria-busy={history.status === 'loading' || history.loadingMore || undefined}>
                {history.status === 'ready' && grouped.length === 0 && <p className="profile-achievements-feedback">
                  {filter === 'all' ? 'Acá vas a ver tus objetivos finalizados o cancelados.' : 'Todavía no hay objetivos que coincidan con este filtro.'}
                </p>}
                {grouped.map(([month, goals]) => <div key={month} role="group" aria-labelledby={`profile-achievements-month-${month}`} className="profile-achievements-month">
                  <p id={`profile-achievements-month-${month}`} className="profile-achievements-month-name">
                    <time dateTime={month}>{monthName.format(new Date(month + '-01T12:00:00Z'))}</time>
                  </p>
                  <div className="coach-goal-list profile-achievements-list">
                    {goals.map(goal => <CoachGoalCard key={goal.id} goal={goal} today={today} />)}
                  </div>
                </div>)}
              </div>
              {history.loadError && <p className="profile-achievements-error" role="alert">{history.loadError}</p>}
              {history.hasMore && <button type="button" className="coach-goal-control" disabled={history.loadingMore}
                onClick={() => { void history.loadMore(); }}>{history.loadingMore ? 'Cargando…' : 'Cargar más objetivos'}</button>}
            </div>
          </details>
        </>}
  </section>;
}
