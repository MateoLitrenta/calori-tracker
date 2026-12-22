import { formatDate, formatNumber, translatePlural, type Language } from '../i18n/language.ts';
import { goalPresentation } from '../i18n/goalPresentation.ts';
import { evaluateCoachGoal, type CoachGoal } from './coachGoals.ts';

export function profileGoalPeriod(start: string, end: string, language: Language) {
  const en = language === 'en';
  const label = (date: string, year: boolean) => {
    const day = Number(date.slice(-2));
    const month = formatDate(language, new Date(date + 'T12:00:00'), { month: 'short' }).replace(/\.$/, '');
    const suffix = year ? (en ? ', ' : ' ') + date.slice(0, 4) : '';
    return (en ? month + ' ' + day : day + ' ' + month) + suffix;
  };
  if (start === end) return label(start, false);
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return en ? label(start, false) + '–' + Number(end.slice(-2))
      : Number(start.slice(-2)) + '–' + label(end, false);
  }
  const years = start.slice(0, 4) !== end.slice(0, 4);
  return label(start, years) + '–' + label(end, years);
}

// Only used for open goals. Counts describe recorded progress, not inferred activity.
export function profileGoalSummary(goal: CoachGoal, history: Parameters<typeof evaluateCoachGoal>[1],
  today: string, unsettled: readonly string[], language: Language) {
  const en = language === 'en';
  const copy = goalPresentation[language];
  const progress = evaluateCoachGoal(goal, history, today);
  const pending = unsettled.some(day => day === '*' || (day >= goal.startDate && day <= today));
  const registered = pending ? null : progress.registered;
  const reached = registered !== null && progress.classification === 'registered_target_reached';
  const exceeded = reached && registered > goal.target &&
    (goal.type === 'workout_sessions' || goal.type === 'step_days');
  const state = pending ? (en ? 'Pending sync' : 'Sincronización pendiente')
    : registered === null ? copy.status.insufficient
    : exceeded ? copy.status.surpassed : reached ? copy.status.reached
    : registered === 0 ? (en ? 'No progress logged' : 'Sin progreso registrado') : copy.status.inProgress;
  const name = goal.activity ? copy.activities[goal.activity] : goal.type === 'step_days'
    ? formatNumber(language, goal.stepThreshold!) + (en ? ' steps' : ' pasos') : copy.kind[goal.type];
  const target = formatNumber(language, goal.target) + ' ' + translatePlural(language, goal.target, copy.units[goal.type]);
  const count = registered === null ? (en ? 'Target of ' : 'Meta de ') + target
    : formatNumber(language, registered) + (en ? ' of ' : ' de ') + target;
  return { name, count, state, reached, period: profileGoalPeriod(goal.startDate, goal.endDate, language) };
}
