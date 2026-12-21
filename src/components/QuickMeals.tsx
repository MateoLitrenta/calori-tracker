import { useMemo, useState } from 'react';
import { ForkKnife, Star, ArrowClockwise } from '@phosphor-icons/react';
import type { DailyRecordsMap } from '../types/index.ts';
import { formatDate, formatNumber, type Language } from '../i18n/language.ts';
import { mealTypeLabel } from '../i18n/records.ts';
import { quickCopy } from '../i18n/quickMeals.ts';
import { mealMacrosCopy } from '../i18n/mealMacros.ts';
import { MEAL_MACRO_KEYS } from '../lib/mealMacros.ts';
import { recentMeals, searchKey, templateKey, type Template } from '../lib/quickMeals.ts';
import { MealThumbnail } from './MealPhoto';
import type { useFavorites } from '../hooks/useFavorites.ts';
import './QuickMeals.css';

export type MealTab = 'manual' | 'recent' | 'favorites';

type Shared = { language: Language; favorites: ReturnType<typeof useFavorites> };
export function FavoriteNotice({ language, favorites }: Shared) {
  const text = quickCopy[language];
  if (favorites.status === 'error') return <div className="quick-notice" role="alert">{text.sync}
    <button type="button" onClick={favorites.refresh}>{text.retry}</button></div>;
  if (favorites.status === 'ready') return null;
  return <span className={'quick-notice quick-' + favorites.status} role="status">{text[favorites.status]}</span>;
}

export function FavoriteStar({ language, favorites, template }: Shared & { template: Template }) {
  const entry = favorites.index.get(templateKey(template));
  const text = quickCopy[language];
  return <button className="quick-star" type="button" aria-pressed={!!entry}
    aria-label={(entry ? text.unstar : text.star) + ' · ' + template.name} disabled={favorites.busy}
    onClick={() => entry ? favorites.change(entry.id) : favorites.change(undefined, template)}>
    <Star weight={entry ? 'fill' : 'regular'} size={21} aria-hidden="true" />
  </button>;
}

export function MealLibrary({ language, tab, records, owner, today, favorites, pick, manual }: Shared & {
  tab: 'recent' | 'favorites'; records: DailyRecordsMap; owner?: string; today: string;
  pick: (meal: Template, favoriteId?: string) => void; manual: () => void;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(20);
  const text = quickCopy[language];
  const recent = useMemo(() => recentMeals(records, owner, today), [records, owner, today]);
  const rows = tab === 'recent' ? Array.from(recent.values())
    : Array.from(favorites.index, ([key, item]) => ({ template: item.template, photo: recent.get(key)?.photo, date: '' }));
  const search = searchKey(query);
  const results = rows.filter(row => searchKey(row.template.name).includes(search));
  return <div className="quick-library">
    <div className="quick-search">
      <input type="search" aria-label={text.search} placeholder={text.search} value={query}
        onChange={event => { setQuery(event.target.value); setLimit(20); }}
        onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
      {tab === 'favorites' && <button type="button" aria-label={text.refresh} disabled={favorites.busy} onClick={favorites.refresh}>
        <ArrowClockwise size={19} aria-hidden="true" />
      </button>}
    </div>
    <FavoriteNotice language={language} favorites={favorites} />
    {results.length === 0 && (tab === 'recent' || !favorites.busy) && <div className="quick-empty" role="status">
      <p>{rows.length ? text.missing : tab === 'recent' ? text.empty : text.none}</p>
      {!rows.length && tab === 'favorites' && <p>{text.hint}</p>}
      <button type="button" onClick={manual}>{text.start}</button>
    </div>}
    <ul>{results.slice(0,limit).map(({ template, date, photo }) => {
      const key = templateKey(template);
      const grams = MEAL_MACRO_KEYS.filter(k => template[k] !== null);
      return <li key={key}>
        <button className="quick-pick" type="button" onClick={() => pick(template, tab === 'favorites' ? favorites.index.get(key)?.id : undefined)}>
          <span className="quick-thumb" aria-hidden="true"><ForkKnife size={18} />
            {photo && <MealThumbnail key={photo} path={photo} language={language} size={42} />}
          </span>
          <span><strong>{template.name}</strong>
            <span>{mealTypeLabel(language,template.type)} · {date && (date === today ? text.today :
              formatDate(language,new Date(date + 'T12:00:00'),{ day:'numeric',month:'short',year:'numeric' })) + ' · '}
              {template.calories === null ? text.unknown : formatNumber(language,template.calories) + ' kcal'}</span>
            {grams.length > 0 && <small>{grams.map(k =>
              <span key={k} className="quick-grams"><span className="sr-only">{mealMacrosCopy[language].labels[k]}</span>
                <b aria-hidden="true">{mealMacrosCopy[language].labels[k][0]}</b> {template.estimatedMacros.includes(k) && '≈'}{formatNumber(language,template[k]!)} g
              </span>)}</small>}
          </span>
        </button>
        <FavoriteStar template={template} favorites={favorites} language={language} />
      </li>;
    })}</ul>
    {results.length > limit && <button className="quick-more" type="button" onClick={() => setLimit(n => n+20)}>{text.more}</button>}
  </div>;
}
