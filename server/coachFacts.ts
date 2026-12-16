import { buildCoachCard } from '../src/utils/coachCardMetrics.ts';
import { remainingFromTotals } from '../src/utils/remainingCalories.ts';
import type { sanitizeCoachContext } from '../src/utils/coachContextContract.ts';
import type { evaluateCoachGoal } from '../src/utils/coachGoals.ts';

type Context = ReturnType<typeof sanitizeCoachContext>;
type Progress = ReturnType<typeof evaluateCoachGoal>;
const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[¿?!.]/g, '').trim().replace(/\s+/g, ' ');

// Deliberately closed grammar. Never answer a different date, a request to write,
// or a compound coaching question with a number for today.
import { metricDates, periodMetrics } from '../src/utils/personalTargets.ts';
import { roundMacroGrams } from '../src/lib/mealMacros.ts';

export function weeklySessionsQuestion(text: string) {
  return /^(?:cuantos? (?:entrenamientos|sesiones) me (?:faltan|quedan) esta semana|cuantas sesiones me (?:faltan|quedan) esta semana|how many (?:workouts|sessions) (?:do i (?:have left|still need)|are left) this week)$/.test(normalize(text));
}

export function calendarQuestion(text: string) {
  const q = normalize(text);
  const match = /^(?:(?:que |cual (?:es|fue) mi )?promedio (?:de )?(?:calorias|kcal)(?: tuve| llevo)?|cuantas calorias (?:consumi|comi) en promedio|(?:what (?:is|was) my |what's my )?average (?:calorie intake|calories)|how many calories did i average|cuantos dias (?:registre|anote) comidas|how many days (?:did i log|have i logged) meals) (esta semana|este mes|el mes pasado|this week|this month|last month)$/.exec(q);
  if (!match) return;
  const period = /week|semana/.test(match[1]) ? 'week' : /last|pasado/.test(match[1]) ? 'previousMonth' : 'month';
  return { period, daysOnly: /dias|days/.test(q) } as const;
}

function targetAnswer(query: string, c: Context, en: boolean, missing: string) {
  const t = c.targets ?? {};
  const day = c.today;
  const unset = en ? 'Target not set. Open Profile → Personal targets.' : 'No hay una meta configurada. Abrí Perfil → Objetivos personales.';
  const remaining = (target: number | undefined, amount: number | null, unit: string) => {
    if (target == null) return unset;
    if (amount == null) return missing;
    return amount + ' / ' + target + unit + ' · ' + (amount >= target ? (en ? 'Target reached.' : 'Meta alcanzada.') :
      (en ? 'Remaining ' : 'Faltan ') + roundMacroGrams(target - amount) + unit);
  };
  if (/^(cuanta agua (?:tome|bebi|llevo|registre)|how much water (?:did i drink|have i (?:had|drunk|logged)))$/.test(query))
    return day.water ? day.water + ' ml' : missing;
  if (/^(cuanta agua me (?:falta|queda)|how much (?:more )?water do i (?:need|have left))$/.test(query))
    return remaining(t.water,day.water || null,' ml');
  if (/^(cuantos pasos me (?:faltan|quedan)|how many (?:more )?steps do i (?:need|have left|still need))$/.test(query))
    return remaining(t.steps,day.steps || null,en ? ' steps' : ' pasos');
  if (/^(cuanto me falta para (?:alcanzar|llegar a) mi (?:peso objetivo|meta de peso)|how far (?:am i )?from my (?:goal|target) weight|how far am i from my weight goal)$/.test(query)) {
    if (!t.weight) return unset;
    const value = day.weight ?? c.profile.weight;
    return value ? (en ? 'Difference ' : 'Diferencia ') + roundMacroGrams(Math.abs(value - t.weight)) +
      ' kg · ' + value + ' / ' + t.weight + ' kg' + (day.weight ? '' : en ? ' (profile reference)' : ' (referencia del perfil)') : missing;
  }
  if (/^(?:estoy cumpliendo (?:mi|el) (?:objetivo|meta) de (?:grasas?|proteinas?|carbohidratos)|(?:am i (?:meeting|hitting)|have i (?:hit|met)) my (?:fat|protein|carb|carbohydrate) (?:target|goal)|cuant[oa]s? (?:gramos de )?(?:proteinas?|grasas?|carbohidratos) me (?:faltan?|quedan?)|how (?:much|many grams of|many) (?:more )?(?:protein|fat|carbs|carbohydrates) do i (?:need|have left|still need))$/.test(query)) {
    const key = query.includes('protein') ? 'proteinG' : query.includes('carb') ? 'carbsG' : 'fatG';
    const item = day.macros?.nutrients[key];
    const known = item?.grams == null ? missing : item.grams + (en ? ' g recorded' : ' g registrados') +
      ' (' + item.knownMeals + '/' + day.macros!.mealCount + (en ? ' meals).' : ' comidas).');
    if (t[key] == null) return known + (en ? ' No nutrient target configured. Open Profile → Personal targets.' : ' ' + unset);
    if (!item || item.grams === null || item.knownMeals !== day.macros?.mealCount)
      return known + (en ? ' Incomplete data.' : ' Datos incompletos.');
    return remaining(t[key],item.grams,' g');
  }
}

export function coachFact(text: string, language: 'es' | 'en', context: Context | undefined,
  goals: Progress[] | undefined, truncated: boolean) {
  const en = language === 'en';
  const q = normalize(text).replace(/^(promedio|total) semanal de (calorias|pasos|entrenamientos)$/, '$1 de $2 de los ultimos 7 dias');
  const missing = en ? 'No data recorded.' : 'Sin datos registrados.';
  if (/^(como voy con mis objetivos|como van mis objetivos|estoy cumpliendo mi objetivo semanal|progreso de mis objetivos|how am i doing with my goals|how are my goals going|my goal progress|am i meeting my weekly goal)$/.test(q)) {
    const weeklyOnly = /semanal|weekly/.test(q);
    const personal: string[] = [];
    if (!weeklyOnly && context?.targets) {
      const {targets, today} = context;
      const add = (label: string, logged: number | null, target: number | undefined, unit: string) => {
        if (target) personal.push(label + ' · ' + (logged ?? '—') + ' / ' + target + unit);
      };
      add(en ? 'Calories' : 'Calorías',today.calories,targets.calories,' kcal');
      add(en ? 'Steps' : 'Pasos',today.steps || null,targets.steps,'');
      add(en ? 'Water' : 'Agua',today.water || null,targets.water,' ml');
      add(en ? 'Weight' : 'Peso',today.weight,targets.weight,' kg');
      for (const key of ['proteinG','carbsG','fatG'] as const) {
        const item = today.macros?.nutrients[key];
        const labels = en ? {proteinG:'Protein',carbsG:'Carbs',fatG:'Fat'} : {proteinG:'Proteínas',carbsG:'Carbohidratos',fatG:'Grasas'};
        add(labels[key],item?.knownMeals === today.macros?.mealCount ? item?.grams ?? null : null,targets[key],' g');
      }
    }
    const prefix = personal.length ? personal.join('\n') + '\n' : '';
    if (!goals) return prefix + (en ? 'Goal progress is unavailable.' : 'El progreso de los objetivos no está disponible.');
    const entries = goals.filter(g => !weeklyOnly || g.period.days === 7);
    if (!entries.length) return prefix + (truncated ? missing : en ? 'No matching active sports goals.' : 'No hay objetivos deportivos activos para esa consulta.');
    return prefix + entries.map(g => {
      const label = g.type === 'step_days' ? (en ? 'Days with ≥ ' : 'Días con ≥ ') + g.stepThreshold + (en ? ' steps' : ' pasos')
        : g.activity || (en ? 'Sessions' : 'Sesiones');
      return label + ' (' + g.period.startDate + ' – ' + g.period.endDate + ') · ' +
        (g.registered === null ? missing : g.registered + '/' + g.target + (en ? ' recorded' : ' registrados'));
    }).join('\n') + (truncated ? (en ? '\nPartial list.' : '\nLista parcial.') : '');
  }
  if (weeklySessionsQuestion(text)) {
    if (!goals) return en ? 'Goal progress is unavailable.' : 'El progreso de los objetivos no está disponible.';
    const weekly = goals.filter(g => g.type === 'workout_sessions' && g.phase === 'in_progress' &&
      g.period.days === 7 && new Date(g.period.startDate + 'T12:00Z').getUTCDay() === 1);
    if (!weekly.length) return truncated ? missing : en ? 'Set a weekly goal in My goals.' : 'Configurá una meta semanal en Mis objetivos.';
    return weekly.map(g => (g.activity || (en ? 'Sessions' : 'Sesiones')) + ' · ' +
      (g.remainingToRegister === null ? missing : (en ? 'Left to log ' : 'Faltan por registrar ') + g.remainingToRegister) +
      ' (' + g.period.startDate + ' – ' + g.period.endDate + ')').join('\n');
  }
  if (!context) return;
  const calendar = calendarQuestion(text);
  if (calendar) {
    const dates = metricDates(context.today.date, calendar.period);
    const stats = periodMetrics(context.historyDays, dates);
    if (!stats.complete) return en ? 'Incomplete date range.' : 'Período incompleto.';
    return dates[0] + ' – ' + dates.at(-1) + ' · ' +
      (calendar.daysOnly ? '' : stats.averageCalories === null ? missing + ' ' : stats.averageCalories + ' kcal · ') +
      stats.mealDays + '/' + stats.days + (en ? ' days with meals.' : ' días con comidas.');
  }
  if (/^(?:total(?:es)?|promedio|total y promedio|weekly total|weekly average|total|average|total and average) (?:de |of )?(?:calorias|kcal|calories|pasos|steps|entrenamientos|workouts)(?: (?:de |en |over |in )?(?:los ultimos (?:7|siete) dias|last (?:7|seven) days|the last (?:7|seven) days))?$/.test(q)
      && /dias$|days$|^weekly /.test(q)) {
    const steps = /pasos|steps/.test(q), workouts = /entrenamientos|workouts/.test(q);
    const card = buildCoachCard(steps || workouts ? 'training_recent' : 'nutrition_recent', context);
    if (!card || card.type === 'today_summary') return;
    const days = card.type === 'training_recent' ? (workouts ? card.workoutDays : card.stepDays) : card.mealDays;
    if (!days) return missing;
    const total = context.recentDays.reduce((sum, day) => sum + (steps ? day.steps : day.calories ?? 0), 0);
    const count = card.type === 'training_recent' && workouts ? card.workoutCount : Math.round(total);
    const average = card.type === 'training_recent' ? (workouts ? Math.round(count / days * 10) / 10 : card.averageSteps) : card.averageCalories;
    const unit = steps ? (en ? ' steps' : ' pasos') : workouts ? (en ? ' sessions' : ' sesiones') : ' kcal';
    return card.startDate + ' – ' + card.endDate + ' · ' + count + unit + ' · ' + average + unit +
      (en ? ' per recorded day' : ' por día registrado') + ' (' + days + '/7).';
  }
  const yesterday = / (ayer|yesterday)$/.test(q);
  const query = q.replace(/ (hoy|today|ayer|yesterday)$/, '');
  const day = yesterday ? context.recentDays[5] : context.today;
  if (!yesterday) {
    const answer = targetAnswer(query,context,en,missing);
    if (answer) return answer;
  }
  const today = context.today;
  if (!yesterday && /^(cuantas (calorias|kcal) me (quedan|faltan)|calorias restantes|how many calories (do i have left|are left)|remaining calories)$/.test(query)) {
    if (today.target === null || today.consumed === null) return missing;
    const left = remainingFromTotals(today.target, today.consumed);
    const label = left < 0 ? (en ? 'Over target' : 'Exceso') : (en ? 'Remaining' : 'Restantes');
    return label + ' · ' + Math.abs(left) + ' kcal.' + (today.calories === null ? (en ? ' No meals logged.' : ' Sin comidas registradas.') : '');
  }
  if (!yesterday && /^(cual es mi (meta|objetivo) (calorico|de calorias)|objetivo calorico|what is my calorie (goal|target)|calorie goal)$/.test(query)) {
    return today.target === null ? missing : Math.round(today.target) + ' kcal.';
  }
  if (/^(cuantas (calorias|kcal) (consumi|comi|llevo)|calorias consumidas|how many calories (did i (eat|consume)|have i (eaten|consumed)))$/.test(query)) {
    const card = buildCoachCard('today_summary', context);
    const kcal = yesterday ? day.calories : card?.type === 'today_summary' ? card.consumed : null;
    return kcal === null ? missing : Math.round(kcal) + ' kcal.';
  }
  if (/^(cuanto pese|cuanto peso|mi peso registrado|peso registrado|what (is|was) my (recorded )?weight|how much do i weigh)$/.test(query))
    return day.weight === null ? missing : day.weight + ' kg.';
  if (/^(cuantos pasos (hice|di|llevo)|mis pasos|how many steps (did i take|have i taken))$/.test(query))
    return day.steps ? Math.round(day.steps) + (en ? ' steps.' : ' pasos.') : missing;
  if (/^(que (comi|comidas registre)|mis comidas|what (did i eat|meals did i log))$/.test(query))
    return day.meals.length ? day.meals.map(m => m.description || m.type).join(', ') + (day.omittedMeals ? ' (+' + day.omittedMeals + ')' : '') : missing;
  if (/^(que (actividad fisica|ejercicio|entrenamiento) hice|mis entrenamientos|what (workouts|exercise) did i do)$/.test(query))
    return day.workouts.length ? day.workouts.map(w => w.name + (w.duration === null ? '' : ' · ' + w.duration + ' min')).join(', ')
      + (day.omittedWorkouts ? ' (+' + day.omittedWorkouts + ')' : '') : missing;
  if (/^(?:cuant[oa]s? (?:gramos de )?|how (?:much |many grams of ))(?:proteinas?|protein|carbohidratos|carbs|carbohydrates|grasas?|fat) (?:consumi|llevo|me faltan?|me quedan?|did i (?:consume|eat)|do i have left|do i still need|have i consumed|have i eaten)$/.test(query)) {
    const key = /protein/.test(query) ? 'proteinG' : /carb/.test(query) ? 'carbsG' : 'fatG';
    const item = day.macros?.nutrients[key];
    const target = /me (falt|qued)|left|still need/.test(query)
      ? (en ? ' No nutrient target configured.' : ' No hay una meta configurada para este nutriente.') : '';
    if (!item || item.grams === null) return missing + target;
    return item.grams + (en ? ' g recorded' : ' g registrados') + ' (' + item.knownMeals + '/' + day.macros!.mealCount +
      (en ? ' meals).' : ' comidas).') + target;
  }
}
