import './QuickExercises.css';
import { useMemo, useState } from 'react';
import { Barbell, Star, ArrowClockwise, PersonSimpleRun, PersonSimpleSwim, PersonSimpleWalk, SoccerBall } from '@phosphor-icons/react';
import type { DailyRecordsMap } from '../types/index.ts';
import { formatDate, formatNumber, type Language } from '../i18n/language.ts';
import { workoutActivityLabel } from '../i18n/records.ts';
import { exerciseCopy } from '../i18n/quickExercises.ts';
import { recentExercises, exerciseKey, type ExerciseTemplate } from '../lib/quickExercises.ts';
import { searchKey } from '../lib/quickMeals.ts';
import { classifyGoalActivity } from '../utils/workoutCategories.ts';
import type { useFavoriteCollection } from '../hooks/useFavorites.ts';

const icons = { gym: Barbell, running: PersonSimpleRun, football: SoccerBall, walking: PersonSimpleWalk, swimming: PersonSimpleSwim };
type Shared = { language: Language; favorites: ReturnType<typeof useFavoriteCollection<ExerciseTemplate>> };
export function ExerciseNotice({ language, favorites }: Shared) {
  const text = exerciseCopy[language];
  if (favorites.status === 'error') return <div className="quick-notice" role="alert">{text.sync}
    <button type="button" onClick={favorites.refresh}>{text.retry}</button></div>;
  if (favorites.status === 'ready') return null;
  return <span className={'quick-notice quick-' + favorites.status} role="status">{text[favorites.status]}</span>;
}

export function ExerciseStar({ language, favorites, template }: Shared & { template: ExerciseTemplate }) {
  const entry = favorites.index.get(exerciseKey(template));
  const text = exerciseCopy[language];
  return <button className="quick-star" type="button" aria-pressed={!!entry}
    aria-label={(entry ? text.unstar : text.star) + ' · ' + template.activity} disabled={favorites.busy || !template.activity}
    onClick={() => entry ? favorites.change(entry.id) : favorites.change(undefined, template)}>
    <Star weight={entry ? 'fill' : 'regular'} size={21} aria-hidden="true" />
  </button>;
}

export function ExerciseLibrary({ language, tab, records, today, favorites, pick, manual }: Shared & {
  tab: 'recent' | 'favorites'; records: DailyRecordsMap; today: string;
  pick: (exercise: ExerciseTemplate, favoriteId?: string) => void; manual: () => void;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(20);
  const text = exerciseCopy[language];
  const recent = useMemo(() => recentExercises(records, today), [records, today]);
  const rows = tab === 'recent' ? recent : Array.from(favorites.index.values(), item => ({ template: item.template, date: '' }));
  const search = searchKey(query);
  const results = rows.filter(row => searchKey(row.template.activity + ' ' + workoutActivityLabel(language,row.template.activity)).includes(search));
  return <div className="quick-library">
    <div className="quick-search">
      <input type="search" aria-label={text.search} placeholder={text.search} value={query}
        onChange={event => { setQuery(event.target.value); setLimit(20); }}
        onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
      {tab === 'favorites' && <button type="button" aria-label={text.refresh} disabled={favorites.busy} onClick={favorites.refresh}>
        <ArrowClockwise size={19} aria-hidden="true" />
      </button>}
    </div>
    <ExerciseNotice language={language} favorites={favorites} />
    {results.length === 0 && (tab === 'recent' || !favorites.busy) && <div className="quick-empty" role="status">
      <p>{rows.length ? text.missing : tab === 'recent' ? text.empty : text.none}</p>
      <button type="button" onClick={manual}>{text.start}</button>
    </div>}
    <ul>{results.slice(0,limit).map(({ template, date }) => {
      const key = exerciseKey(template);
      const Icon = icons[classifyGoalActivity(template.meta.category ?? template.activity) ?? 'gym'];
      return <li key={key}>
        <button className="quick-pick" type="button" onClick={() => pick(template, tab === 'favorites' ? favorites.index.get(key)?.id : undefined)}>
          <span className="quick-thumb" aria-hidden="true"><Icon size={22} /></span>
          <span><strong>{workoutActivityLabel(language,template.activity)}</strong>
            <span>{date && (date === today ? text.today :
              formatDate(language,new Date(date + 'T12:00:00'),{ day:'numeric',month:'short',year:'numeric' })) + ' · '}
              {template.duration === null ? text.noDuration : template.duration + ' min'} · {template.calories === null ?
                text.noEnergy : formatNumber(language,template.calories) + ' kcal'}
              {template.meta.intensity && ' · ' + text[template.meta.intensity]}</span>
          </span>
        </button>
        <ExerciseStar template={template} favorites={favorites} language={language} />
      </li>;
    })}</ul>
    {results.length > limit && <button className="quick-more" type="button" onClick={() => setLimit(n => n+20)}>{text.more}</button>}
  </div>;
}
