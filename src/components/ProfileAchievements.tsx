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
  const [historyStarted, setHistoryStarted] = useState(false);
  // Offset zero of the server's ordered fulfilled history includes the latest closed period.
  const fulfilled = useCoachGoalHistory(userId, 'fulfilled');
  const otherHistory = useCoachGoalHistory(historyStarted && filter !== 'fulfilled' && fulfilled.status !== 'disabled'
    ? userId : undefined, filter);
  const history = filter === 'fulfilled' ? fulfilled : otherHistory;
  const today = goalEffectiveToday();
  const grouped = byClosingMonth(history.goals);
  const latest = fulfilled.goals[0];
  const total = fulfilled.status === 'ready' ? fulfilled.completedCount : history.status === 'ready' ? history.completedCount : null;
  const featuredError = fulfilled.status === 'error' ? fulfilled.error || 'No pudimos consultar tus logros.'
    : fulfilled.status === 'ready' && fulfilled.completedCount > 0 && !latest ? 'No pudimos mostrar el último logro.' : null;

  return <section className="profile-panel profile-achievements" aria-labelledby="profile-goals-heading">
    <div className="profile-achievements-overview">
      <header className="profile-achievements-heading">
        <h2 id="profile-goals-heading" className="profile-section-title">
          <span className="profile-achievements-icon"><Trophy size={24} weight="duotone" aria-hidden="true" /></span>
          Logros y objetivos
        </h2>
        {total !== null && <p className="profile-achievements-total profile-goal-total">
          <strong>{total.toLocaleString('es-AR')}</strong>{' '}
          <span>{total === 1 ? 'objetivo cumplido' : 'objetivos cumplidos'}</span>
        </p>}
        {fulfilled.status === 'loading' && total === null && <p className="profile-achievements-feedback" role="status">Consultando tus objetivos…</p>}
      </header>
      {latest && <div className="profile-achievements-featured" role="group" aria-labelledby="profile-achievements-latest">
        <p id="profile-achievements-latest" className="profile-achievements-featured-label">Último logro</p>
        <CoachGoalCard goal={latest} today={today} />
      </div>}
    </div>
    {featuredError && <div className="profile-achievements-error">
      <p role="alert">{featuredError}</p>
      <button type="button" className="coach-goal-control" onClick={() => { void fulfilled.reload(); }}>Reintentar</button>
    </div>}
    {fulfilled.status === 'ready' && total === 0 && !latest && <p className="profile-achievements-feedback profile-achievements-unavailable">
      Acá vas a ver tu último logro cuando cumplas un objetivo.
    </p>}
    {fulfilled.status === 'disabled' ? <p className="profile-achievements-feedback profile-achievements-unavailable">El historial de objetivos todavía no está habilitado.</p>
      : <>
          <details className="profile-achievements-disclosure profile-goal-disclosure" onToggle={event => {
            if (event.currentTarget.open) setHistoryStarted(true);
          }}>
            <summary className="profile-achievements-toggle">Historial de objetivos <CaretDown size={16} aria-hidden="true" /></summary>
            <div className="profile-achievements-history">
              <SegmentedControl className="profile-achievements-filters segmented-control--glass"
                label="Filtrar objetivos" options={filters} value={filter} onChange={setFilter} />
              {history.status === 'loading' && <p className="profile-achievements-feedback" role="status">Consultando el historial…</p>}
              {history.status === 'error' && history !== fulfilled && <div className="profile-achievements-error">
                <p role="alert">{history.error || 'No pudimos consultar tu historial de objetivos.'}</p>
                <button type="button" className="coach-goal-control" onClick={() => { void history.reload(); }}>Reintentar</button>
              </div>}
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
