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
export function coachFact(text: string, language: 'es' | 'en', context: Context | undefined,
  goals: Progress[] | undefined, truncated: boolean) {
  const en = language === 'en';
  const q = normalize(text).replace(/^(promedio|total) semanal de (calorias|pasos|entrenamientos)$/, '$1 de $2 de los ultimos 7 dias');
  const missing = en ? 'No data recorded.' : 'Sin datos registrados.';
  if (/^(como voy con mis objetivos|como van mis objetivos|estoy cumpliendo mi objetivo semanal|progreso de mis objetivos|how am i doing with my goals|how are my goals going|my goal progress|am i meeting my weekly goal)$/.test(q)) {
    if (!goals) return en ? 'Goal progress is unavailable.' : 'El progreso de los objetivos no está disponible.';
    const entries = goals.filter(g => !/semanal|weekly/.test(q) || g.period.days === 7);
    if (!entries.length) return truncated ? missing : en ? 'No matching active goals.' : 'No hay objetivos activos para esa consulta.';
    return entries.map(g => {
      const label = g.type === 'step_days' ? (en ? 'Days with ≥ ' : 'Días con ≥ ') + g.stepThreshold + (en ? ' steps' : ' pasos')
        : g.activity || (en ? 'Sessions' : 'Sesiones');
      return label + ' (' + g.period.startDate + ' – ' + g.period.endDate + ') · ' +
        (g.registered === null ? missing : g.registered + '/' + g.target + (en ? ' recorded' : ' registrados'));
    }).join('\n') + (truncated ? (en ? '\nPartial list.' : '\nLista parcial.') : '');
  }
  if (!context) return;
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
