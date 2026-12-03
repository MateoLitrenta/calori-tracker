import type { CoachCardSnapshot } from '../utils/coachPresentation';
import { coach } from '../i18n/coach.ts';
import { energyBalanceLabel } from '../i18n/energy.ts';
import { formatNumber, interpolate, translatePlural, type Language } from '../i18n/language.ts';
import { workoutActivityLabel } from '../i18n/records.ts';

export default function CoachInsightCard({ card, language = 'es' }: { card: CoachCardSnapshot; language?: Language }) {
  const copy = coach[language].card;
  const number = (value: number) => formatNumber(language, value);
  const ofSeven = (days: number) => interpolate(copy.ofSeven, { days: number(days) });
  if (card.type === 'today_summary') return (
    <section className="coach-insight-card" aria-label={copy.today}>
      <h4>{copy.today}</h4>
      <div className="coach-insight-hero">
        <span>{copy.balance}</span>
        <strong>{card.balance === null ? copy.noDataYet : `${card.balance > 0 ? '+' : ''}${number(card.balance)} kcal`}</strong>
        {card.balance !== null && <span className={`coach-insight-balance ${card.balance < 0 ? 'is-deficit' : card.balance > 0 ? 'is-surplus' : ''}`}>
          {energyBalanceLabel(language, card.balance)}
        </span>}
      </div>
      <dl className="coach-insight-metrics">
        {card.consumed !== null && <div><dt>{copy.intake}</dt><dd>{number(card.consumed)} kcal</dd></div>}
        <div><dt>{copy.expenditure}</dt><dd>{card.expenditure === null ? copy.noData : `${number(card.expenditure)} kcal`}</dd></div>
      </dl>
      <p className="coach-insight-footnote">{translatePlural(language, card.mealCount, copy.mealCount)} · {translatePlural(language, card.workoutCount, copy.workoutCount)} · {card.steps ? interpolate(copy.steps, { steps: number(card.steps) }) : copy.noSteps}</p>
    </section>
  );

  if (card.type === 'nutrition_recent') return (
    <section className="coach-insight-card" aria-label={`${copy.nutrition} · ${copy.recent}`}>
      <h4>{copy.nutrition}</h4><p className="coach-insight-period">{copy.recent}</p>
      <dl className="coach-insight-metrics">
        <div className="coach-insight-primary-metric"><dt>{copy.average}</dt><dd>{card.averageCalories === null ? copy.noData : `${number(card.averageCalories)} ${copy.perDay}`}</dd></div>
        <div><dt>{copy.mealDays}</dt><dd>{ofSeven(card.mealDays)}</dd></div>
        <div><dt>{copy.meals}</dt><dd>{number(card.mealCount)}</dd></div>
      </dl>
      {card.mealDays === 0 && <p className="coach-insight-footnote">{copy.emptyNutrition}</p>}
    </section>
  );

  return (
    <section className="coach-insight-card" aria-label={`${copy.training} · ${copy.recent}`}>
      <h4>{copy.training}</h4><p className="coach-insight-period">{copy.recent}</p>
      <dl className="coach-insight-metrics">
        <div><dt>{copy.workouts}</dt><dd>{number(card.workoutCount)}</dd></div>
        <div><dt>{copy.workoutDays}</dt><dd>{ofSeven(card.workoutDays)}</dd></div>
        <div><dt>{copy.averageSteps}</dt><dd>{card.averageSteps === null ? copy.notLogged : number(card.averageSteps)}</dd></div>
        <div><dt>{copy.stepDays}</dt><dd>{ofSeven(card.stepDays)}</dd></div>
      </dl>
      {card.recentActivities.length > 0 && <p className="coach-insight-footnote">{interpolate(copy.recentActivities, { activities: card.recentActivities.map(activity => workoutActivityLabel(language, activity)).join(' · ') })}</p>}
      {card.workoutCount === 0 && card.stepDays === 0 && <p className="coach-insight-footnote">{copy.emptyTraining}</p>}
    </section>
  );
}
