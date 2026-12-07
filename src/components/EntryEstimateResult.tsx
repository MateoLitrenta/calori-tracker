import { formatNumber, interpolate, translatePlural, type Language } from '../i18n/language.ts';
import { mealTypeLabel, recordsCopy, workoutActivityLabel } from '../i18n/records.ts';
import type { MealType } from '../types';
import type { MealMacros } from '../lib/mealMacros';
import MealMacroReadout from './MealMacroReadout';

export type EstimateContext = { kind: 'meal'; name: string } | { kind: 'workout'; activity: string; duration: number };

interface Props {
  language?: Language;
  estimate: { calories: number; assumptions: string[]; context: EstimateContext; macros?: MealMacros };
  calories: number | '';
  showMacros?: boolean;
  adjusted: boolean;
  outdated: boolean;
  reclassifiedFrom?: MealType;
}

/** Generated assumptions and user descriptions are shown verbatim. */
export default function EntryEstimateResult({ language = 'es', estimate, calories, adjusted, outdated, reclassifiedFrom, showMacros = true }: Props) {
  const copy = recordsCopy[language].estimate;
  const original = formatNumber(language, estimate.calories);
  const valid = typeof calories === 'number' && Number.isInteger(calories) && calories > 0;
  const context = estimate.context;
  const caption = context.kind === 'meal'
    ? (!context.name ? copy.photoMeal : context.name.length > 80 ? copy.describedMeal : context.name)
    : (context.activity.length > 80 ? copy.workout : workoutActivityLabel(language, context.activity)) + ' · ' +
      translatePlural(language, context.duration, { one: copy.minute, other: copy.minutes });
  return <section className="entry-estimate-result" aria-label={copy.title}>
    <div role="status" aria-live="polite">
      <h5 className="entry-estimate-heading">{adjusted ? copy.adjusted : outdated ? copy.outdated : reclassifiedFrom ? copy.reclassified : copy.title}</h5>
      <p className="entry-estimate-value">{valid
        ? interpolate(copy.willSave, { amount: formatNumber(language, calories) })
        : copy.invalidCalories}</p>
      <p className="entry-estimate-context">{caption}</p>
      <p className="entry-estimate-note">{adjusted ? interpolate(copy.adjustedNote, { amount: original })
        : outdated ? interpolate(copy.outdatedNote, { amount: original })
          : reclassifiedFrom ? interpolate(copy.categoryNote, { category: mealTypeLabel(language, reclassifiedFrom) }) : copy.basedOn}</p>
    </div>
    {showMacros && context.kind === 'meal' && estimate.macros && !outdated ? <MealMacroReadout language={language} meals={[estimate.macros]} estimated /> : null}
    {estimate.assumptions.length > 0 && <details className="entry-estimate-details">
      <summary>{copy.how}</summary>
      <p className="entry-estimate-note">{copy.providerText}</p>
      <ul>{estimate.assumptions.map((assumption, index) => <li key={index}>{assumption}</li>)}</ul>
    </details>}
  </section>;
}
