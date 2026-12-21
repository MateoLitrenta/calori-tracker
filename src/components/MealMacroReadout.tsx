import type { Targets } from '../utils/personalTargets.ts';
import { useId } from 'react';
import { formatNumber, interpolate, type Language } from '../i18n/language.ts';
import { mealMacrosCopy } from '../i18n/mealMacros.ts';
import { macroReading, MEAL_MACRO_KEYS, summarizeMealMacros, type MealMacros } from '../lib/mealMacros.ts';
import './MealMacroReadout.css';

const dailyCopy = {
  es: { title: 'Macronutrientes del día', partial: 'Datos parciales por nutriente', coverage: '{known} de {total} comidas' },
  en: { title: 'Daily macronutrients', partial: 'Partial data by nutrient', coverage: '{known} of {total} meals' },
};

export default function MealMacroReadout({ language, meals, daily = false, targets, estimated = false }: {
  language: Language;
  meals: readonly MealMacros[];
  daily?: boolean;
  targets?: Targets;
  estimated?: boolean;
}) {
  const heading = useId();
  const copy = mealMacrosCopy[language];
  const day = dailyCopy[language];
  const summary = summarizeMealMacros(meals);
  const { mealCount, nutrients } = summary;
  const available = MEAL_MACRO_KEYS.some(key => nutrients[key].knownMeals > 0);
  if (estimated && !available) return null;
  const goalFor = (key: typeof MEAL_MACRO_KEYS[number]) => {
    const target = daily ? targets?.[key] : undefined;
    return target && target > 0 && Number.isFinite(target) ? target : null;
  };
  const withGoals = MEAL_MACRO_KEYS.some(key => goalFor(key) !== null);
  const gramsLabel = (value: number) => formatNumber(language, value, { maximumFractionDigits: 1 });
  const partial = daily && available && MEAL_MACRO_KEYS.some(key => nutrients[key].knownMeals < mealCount);

  return <section className="meal-macro-readout" aria-labelledby={heading}>
    <h5 id={heading}>{daily ? day.title : estimated ? copy.estimated : copy.title}</h5>
    {partial && <p>{day.partial}</p>}
    {!available && !withGoals ? <p>{copy.unavailable}</p> : (
      <dl className="meal-macro-values" data-goals={withGoals || undefined}>
        {MEAL_MACRO_KEYS.map(key => {
          const { grams, knownMeals, estimated: hasEstimate } = macroReading(summary, key);
          const goal = goalFor(key);
          return <div key={key}>
            <dt>{copy.labels[key]}</dt>
            <dd>
              <span className="meal-macro-amount">
                {grams === null ? <span className="meal-macro-unknown">{copy.unknown}</span> :
                  <span>{hasEstimate && '≈ '}{gramsLabel(grams)}{goal === null && <> <small>{copy.unit}</small></>}</span>}
                {goal !== null && <small> / <span className="sr-only">{language === 'en' ? 'Target' : 'Objetivo'} </span>{gramsLabel(goal)} {copy.unit}</small>}
              </span>
              {goal !== null && grams !== null && <span className="meal-macro-track" aria-hidden="true">
                <span style={{ width: `${Math.min(100, 100 * grams / goal)}%` }} />
              </span>}
              {partial && knownMeals < mealCount && <small className="meal-macro-coverage">
                {interpolate(day.coverage, { known: formatNumber(language, knownMeals), total: formatNumber(language, mealCount) })}
              </small>}
            </dd>
          </div>;
        })}
      </dl>
    )}
  </section>;
}
