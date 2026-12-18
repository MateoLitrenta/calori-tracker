import { macroReading, roundMacroGrams, type MealMacroKey } from '../src/lib/mealMacros.ts';
import type { CoachContext } from '../src/utils/coachContext.ts';
import { metricDates, periodMetrics } from '../src/utils/personalTargets.ts';
import { remainingFromTotals } from '../src/utils/remainingCalories.ts';

export type NutritionMetric = 'intake' | 'expenditure' | 'workout' | 'energyBalance' | 'remaining' |
  'target' | 'week' | MealMacroKey | 'proteinLeft' | 'carbsLeft' | 'fatLeft';

// Exact read-only questions. Keep the requested metric when resolving a date,
// so a reference to "calories" cannot silently become an intake query.
export function nutritionQuery(text: string): { metric: NutritionMetric; yesterday: boolean } | undefined {
  const q = text.normalize('NFD').replace(/[\u0300-\u036f¿?¡!.]/g, '').replace(/’/g,"'")
    .toLowerCase().trim().replace(/\s+/g, ' ');
  if (/^(?:como (?:voy|vengo) esta semana|how (?:am i doing|have i been doing|is my week going) this week|how's my week going)$/.test(q))
    return { metric:'week', yesterday:false };
  const yesterday = / (?:ayer|yesterday)$/.test(q);
  const query = q.replace(/ (?:hoy|today|ayer|yesterday)$/, '');
  const read = (metric: NutritionMetric) => ({metric, yesterday});
  if (/^(?:cuanto (?:comi|consumi)|cuantas (?:calorias|kcal) (?:consumi|comi|llevo|ingeri)|calorias consumidas|how (?:much|many calories) (?:did i (?:eat|consume)|have i (?:eaten|consumed)))$/.test(query)) return read('intake');
  if (/^(?:(?:cuanto|cuantas (?:calorias|kcal)) (?:gaste|queme)|calorias (?:quemadas|gastadas)|(?:cual es )?mi gasto (?:energetico|calorico)|how (?:much|many calories) (?:did i burn|have i (?:burnt|burned))|(?:what is|what's) my energy expenditure)(?: (?:en total|in total))?$/.test(query)) return read('expenditure');
  if (/^(?:(?:cuanto|cuantas (?:calorias|kcal)) (?:gaste|queme) (?:entrenando|haciendo ejercicio|(?:en|con|durante) (?:el|mis?|los) entrenamientos?)|how (?:much|many calories) (?:did i burn|have i (?:burnt|burned)) (?:training|exercising|working out|(?:in|during|from) (?:my )?(?:workouts?|exercise|training)))$/.test(query)) return read('workout');
  if (/^(?:estoy en (?:deficit|superavit)(?: calorico)?|(?:cual es )?mi balance (?:calorico|energetico)|am i in (?:a )?(?:calorie |caloric )?(?:deficit|surplus)|(?:what's|what is) my (?:energy|calorie) balance)$/.test(query)) return read('energyBalance');
  if (/^(?:cuantas (?:calorias|kcal) me (?:quedan|faltan|restan)|calorias restantes|how many calories (?:do i have left|are left|remain)|remaining calories)$/.test(query)) return read('remaining');
  if (/^(?:(?:cual es mi |mi )?(?:meta calorica|objetivo calorico|(?:meta|objetivo) (?:diari[oa] )?de calorias)(?: (?:diari[oa]|de hoy))?|(?:(?:what is|what's) my )?(?:daily )?calorie (?:goal|target))$/.test(query)) return read('target');
  if (/^(?:cuant[oa]s? (?:gramos de )?|how (?:much |many grams of ))(?:proteinas?|protein|carbohidratos|carbs|carbohydrates|grasas?|fat) (?:consumi|comi|llevo|me faltan?|me quedan?|did i (?:consume|eat|have)|do i have left|do i still need|have i (?:consumed|eaten|had))$/.test(query)
    || /^(?:estoy cumpliendo (?:mi|el) (?:objetivo|meta) de (?:grasas?|proteinas?|carbohidratos)|(?:am i (?:meeting|hitting)|have i (?:hit|met)) my (?:fat|protein|carb|carbohydrate) (?:target|goal)|how (?:much|many grams of|many) more (?:protein|fat|carbs|carbohydrates) do i (?:need|have left|still need))$/.test(query)) {
    const key = query.includes('protein') ? 'protein' : query.includes('carb') ? 'carbs' : 'fat';
    return read(/me (?:falt|qued)|left|need|objetivo|meta|target|goal/.test(query) ? (key + 'Left') as NutritionMetric : (key + 'G') as MealMacroKey);
  }
}

export function nutritionFact(metric: NutritionMetric, c: CoachContext | undefined, en: boolean, yesterday=false) {
  const t = (es: string, english: string) => en ? english : es;
  const missing = t('Sin datos registrados suficientes.', 'Not enough data recorded.');
  if (!c) return missing;
  const day = yesterday ? c.recentDays[5] : c.today;
  const logged = day.calories;
  if (metric === 'week') {
    const dates = metricDates(c.today.date,'week');
    const s = periodMetrics(c.historyDays, dates);
    if (!s.complete) return missing;
    return dates[0] + ' – ' + dates.at(-1) + ' · ' +
      (s.averageCalories === null ? missing : s.averageCalories + t(' kcal/día registrado', ' kcal/logged day')) +
      ' (' + s.mealDays + '/' + s.days + t(' días con kcal', ' days with kcal') + ')' +
      (s.workoutCount ? ' · ' + s.workoutCount + t(' sesiones registradas.', ' workouts logged.') : '') +
      t(' Semana en curso.', ' Week in progress.');
  }
  if (metric === 'intake') return logged == null ? missing : Math.round(logged) + t(' kcal registradas.', ' kcal logged.');
  if (metric === 'workout') return day.workoutEnergy == null ? missing : Math.round(day.workoutEnergy) + t(' kcal de entrenamientos registrados.', ' kcal from logged workouts.');
  if (metric === 'expenditure') return day.expenditure == null ? missing : Math.round(day.expenditure) + t(' kcal de gasto diario estimado.', ' kcal estimated daily expenditure.');
  if (metric === 'energyBalance') {
    if (logged == null || day.expenditure == null) return missing;
    const value = Math.round(logged - day.expenditure);
    const state = value < 0 ? t('Déficit','Deficit') : value > 0 ? t('Superávit','Surplus') : t('Equilibrio','Balance');
    return state + ' · ' + (value > 0 ? '+' : '') + value + t(' kcal según lo registrado. Balance provisional.', ' kcal from logs. Provisional balance.');
  }
  // Only today's targets are included in the compact local context. Never apply
  // them backwards. The verified route builds its own snapshot for the given date.
  if (metric === 'target' || metric === 'remaining') {
    const goal = yesterday ? null : c.today.target;
    if (goal == null) return t('Sin datos suficientes para confirmar la meta.', 'Not enough data to verify your target.');
    if (metric === 'target') return t('Objetivo diario','Daily target') + ' · ' + goal + ' kcal.';
    if (logged == null) return missing;
    const left = remainingFromTotals(goal,logged);
    return (left < 0 ? t('Exceso','Over target') : t('Restantes','Remaining')) + ' · ' + Math.abs(left) + t(' kcal según lo registrado.', ' kcal based on logs.');
  }
  const key = metric.replace(/Left$/, 'G') as MealMacroKey;
  const m = macroReading(day.macros, key);
  const prefix = m.estimated ? t('Aprox. ', 'Approx. ') : '';
  const known = m.grams == null ? missing : prefix + m.grams + t(' g registrados (',' g recorded (') +
    m.knownMeals + '/' + m.mealCount + t(' comidas).',' meals).') + (m.state === 'partial' ? t(' Total parcial.', ' Partial total.') : '');
  if (metric === key || yesterday) return known;
  const target = c.targets?.[key];
  if (target == null) return known + t(' No hay una meta disponible para este nutriente.', ' No nutrient target available.');
  if (m.state !== 'complete' || m.grams == null) return known + t(' Datos incompletos.', ' Incomplete data.');
  return prefix + m.grams + ' / ' + target + ' g · ' + (m.grams >= target ? t('Meta alcanzada.', 'Target reached.') :
    t('Faltan ', 'Remaining ') + roundMacroGrams(target - m.grams) + ' g');
}
