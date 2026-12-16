import { coachDates } from '../src/utils/coachDates.ts';
import type { DataAction } from '../src/lib/coachActions.ts';

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const clock = /\b(?:([01]?\d|2[0-3]):([0-5]\d)|(?:a las? |at )([01]?\d|2[0-3])(?!:)|([01]?\d|2[0-3])\s*hs?)\b(?:\s*([ap])\.?m\.?)?|\b(?:al mediodia|at noon)\b/g;

function timesIn(text: string) {
  return [...normalize(text).matchAll(clock)].map(([,hh,mm,hour,hs,meridiem]) => {
    let h = Number(hh ?? hour ?? hs ?? 12);
    if (meridiem) h = h % 12 + (meridiem === 'p' ? 12 : 0);
    return String(h).padStart(2, '0') + ':' + (mm ?? '00');
  });
}

const instructions = ['¿A qué hora fue', 'Please tell me the time for'];
type Turn = {role: string; text: string};

// Text and editable dictation share the same bounded conversation. Resolve a
// follow-up only when it answers our own clarification with exactly N times.
export function mealTiming(messages: Turn[], today: string, en: boolean) {
  const latest = messages.at(-1)!.text;
  const followup = messages.at(-2)?.role === 'bot' && instructions.some(prefix => messages.at(-2)!.text.startsWith(prefix))
    && messages.at(-3)?.role === 'user' && timesIn(latest).length > 0 &&
    !normalize(latest).replace(clock, '').replace(/\b(?:y|and|a las|at|respectivamente)\b|[\s,;.]/g, '');
  const source = followup ? messages.at(-3)!.text : latest;
  const clean = normalize(source).trim();
  if (!/^(?:che,? |please )?(?:anota(?:me)?|registra(?:me)?|log|record|comi|desayune|almorce|cene|i ate|i had)\b/.test(clean) ||
      !/\b(?:huevos?|tostadas?|milanesa|empanadas?|cafe|medialunas?|banana|manzana|comida|almuerzo|cena|desayuno|eggs?|toast|coffee|apple|lunch|dinner|breakfast)\b/.test(clean) ||
      /\b(?:recien|ahora|just now|right now|hace|ago)\b/.test(clean)) return;
  const date = /\b(?:ayer|anoche|yesterday|last night)\b/.test(clean) ? coachDates(today, 2)[0] : today;
  if (/\b(?:anteayer|manana|tomorrow|lunes|martes|miercoles|jueves|viernes|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\d[/-]\d/.test(clean)) return;
  const parts = clean.split(/\b(?:despues|mas tarde|later|afterwards|para la cena|for dinner|al salir del laburo|after work)\b/);
  const supplemental = followup ? timesIn(latest) : [];
  const times: string[] = [], missing: string[] = [];
  for (const part of parts) {
    const found = timesIn(part);
    if (found.length) times.push(...found);
    else if (supplemental.length) times.push(supplemental.shift()!);
    else {
      const label = part.replace(/^(?:che,? |please )?(?:anota(?:me)?|registra(?:me)?|log|record) /, '').trim()
        .replace(/^(?:me tome|tome|comi|i ate|i had) /, '').split(/[.!?]/)[0].slice(0, 65);
      missing.push('«' + label + '»');
    }
  }
  if (missing.length || supplemental.length) {
    const question = instructions[en ? 1 : 0] + (en ? ' ' : missing.length > 1 ? ' cada consumo: ' : ' el consumo de ') +
      missing.join(' / ') + '?';
    return { question: followup ? (en ? 'Specify each meal with its time.' : 'Indicá cada comida con su hora.') : question };
  }
  return { times, date, parts };
}

function quantities(text: string) {
  return [...normalize(text).matchAll(/\b(\d+(?:[.,]\d+)?)\s*(kilogramos?|kg|gramos?|grams?|g|mililitros?|ml|litros?|liters?|l)\b/g)]
    .map(([,n,u]) => Number(n.replace(',','.')) * (/^[kl]/.test(u) ? 1000 : 1) + (/^[ml]/.test(u) ? 'ml' : 'g'));
}

// Recognize explicit amounts and common food names only as negative evidence:
// if a known item disappeared, never display a partial meal for confirmation.
const foodNames = /\b(?:huevos?|tostadas?|milanesas?|pure|empanadas?|cafe|medialunas?|bananas?|manzanas?|nueces|alfajor|pan|licuado|leche|ensalada|tomate|eggs?|toast|coffee|apples?|milk|bread|salad)\b/g;
function foods(text: string) {
  return (normalize(text).match(foodNames) ?? []).map(word => word.replace(/s$/, ''));
}

export function missingMealItems(timing: NonNullable<ReturnType<typeof mealTiming>>, actions: DataAction[]) {
  if (!timing.parts || actions.length !== timing.parts.length) return false;
  return actions.some(({ payload }, index) => {
    const present = foods(String(payload.name) + ' ' + String(payload.details ?? ''));
    return foods(timing.parts![index]).some(item => !present.includes(item));
  });
}

export function matchesMeals(timing: NonNullable<ReturnType<typeof mealTiming>>, actions: DataAction[]) {
  if (!timing.times || actions.length !== timing.times.length) return false;
  return actions.every(({type, payload}, i) => {
    if (type !== 'add_meal' || payload.dateStr !== timing.date || payload.time !== timing.times![i]) return false;
    const evidence = timing.parts!.length === actions.length ? timing.parts![i] : '';
    const details = String(payload.name) + ' ' + String(payload.details ?? '');
    const measured = quantities(details);
    const requested = quantities(evidence);
    return requested.every(q => measured.includes(q)) && (!requested.length || measured.every(q => requested.includes(q)));
  });
}
