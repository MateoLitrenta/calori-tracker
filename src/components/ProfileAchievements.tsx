import { useState } from 'react';
import { CaretDown, Trophy } from '@phosphor-icons/react';
import { useCoachGoalHistory } from '../hooks/useCoachGoalHistory';
import type { CoachGoalHistoryFilter } from '../services/coachGoals';
import { goalEffectiveToday, type CoachGoal } from '../utils/coachGoals';
import CoachGoalCard from './CoachGoalCard';
import SegmentedControl from './SegmentedControl';
import { profileMessages } from '../i18n/profile.ts';
import { formatDate, formatNumber, translatePlural, type Language } from '../i18n/language.ts';
import './ProfileAchievements.css';

const filterKeys = ['all', 'fulfilled', 'not_reached'] as const;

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

export default function ProfileAchievements({ userId, language = 'es' }: { userId: string; language?: Language }) {
  const { achievements: copy, retry } = profileMessages[language];
  const filters = filterKeys.map(value => ({ value, label: copy.filters[value] }));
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
  const featuredError = fulfilled.status === 'error' ? fulfilled.error === 'unauthorized' ? copy.unauthorized : copy.featuredFailed
    : fulfilled.status === 'ready' && fulfilled.completedCount > 0 && !latest ? copy.missingLatest : null;

  return <section className="profile-panel profile-achievements" aria-labelledby="profile-goals-heading">
    <div className="profile-achievements-overview">
      <header className="profile-achievements-heading">
        <h2 id="profile-goals-heading" className="profile-section-title">
          <span className="profile-achievements-icon"><Trophy size={24} weight="duotone" aria-hidden="true" /></span>
          {copy.title}
        </h2>
        {total !== null && <p className="profile-achievements-total profile-goal-total">
          <strong>{formatNumber(language, total)}</strong>{' '}
          <span>{translatePlural(language, total, copy.total)}</span>
        </p>}
        {fulfilled.status === 'loading' && total === null && <p className="profile-achievements-feedback" role="status">{copy.loading}</p>}
      </header>
      {latest && <div className="profile-achievements-featured" role="group" aria-labelledby="profile-achievements-latest">
        <p id="profile-achievements-latest" className="profile-achievements-featured-label">{copy.latest}</p>
        <CoachGoalCard goal={latest} today={today} language={language} />
      </div>}
    </div>
    {featuredError && <div className="profile-achievements-error">
      <p role="alert">{featuredError}</p>
      <button type="button" className="coach-goal-control" onClick={() => { void fulfilled.reload(); }}>{retry}</button>
    </div>}
    {fulfilled.status === 'ready' && total === 0 && !latest && <p className="profile-achievements-feedback profile-achievements-unavailable">
      {copy.empty}
    </p>}
    {fulfilled.status === 'disabled' ? <p className="profile-achievements-feedback profile-achievements-unavailable">{copy.disabled}</p>
      : <>
          <details className="profile-achievements-disclosure profile-goal-disclosure" onToggle={event => {
            if (event.currentTarget.open) setHistoryStarted(true);
          }}>
            <summary className="profile-achievements-toggle">{copy.history} <CaretDown size={16} aria-hidden="true" /></summary>
            <div className="profile-achievements-history">
              <SegmentedControl className="profile-achievements-filters segmented-control--glass"
                label={copy.filtersLabel} options={filters} value={filter} onChange={setFilter} />
              {history.status === 'loading' && <p className="profile-achievements-feedback" role="status">{copy.historyLoading}</p>}
              {history.status === 'error' && history !== fulfilled && <div className="profile-achievements-error">
                <p role="alert">{history.error === 'unauthorized' ? copy.unauthorized : copy.historyFailed}</p>
                <button type="button" className="coach-goal-control" onClick={() => { void history.reload(); }}>{retry}</button>
              </div>}
              <div className="profile-achievements-results" aria-busy={history.status === 'loading' || history.loadingMore || undefined}>
                {history.status === 'ready' && grouped.length === 0 && <p className="profile-achievements-feedback">
                  {filter === 'all' ? copy.allEmpty : copy.filteredEmpty}
                </p>}
                {grouped.map(([month, goals]) => <div key={month} role="group" aria-labelledby={`profile-achievements-month-${month}`} className="profile-achievements-month">
                  <p id={`profile-achievements-month-${month}`} className="profile-achievements-month-name">
                    <time dateTime={month}>{formatDate(language, new Date(month + '-01T12:00:00Z'), { month: 'long', year: 'numeric', timeZone: 'UTC' })}</time>
                  </p>
                  <div className="coach-goal-list profile-achievements-list">
                    {goals.map(goal => <CoachGoalCard key={goal.id} goal={goal} today={today} language={language} />)}
                  </div>
                </div>)}
              </div>
              {history.loadError && <p className="profile-achievements-error" role="alert">{history.loadError === 'unauthorized' ? copy.unauthorized : copy.historyFailed}</p>}
              {history.hasMore && <button type="button" className="coach-goal-control" disabled={history.loadingMore}
                onClick={() => { void history.loadMore(); }}>{history.loadingMore ? copy.loadingMore : copy.more}</button>}
            </div>
          </details>
        </>}
  </section>;
}
