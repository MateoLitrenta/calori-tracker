import { reviewPortions } from '../src/utils/mealPortions.ts';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { apiServiceKey } from './mobileStagingContext.ts';
import { fold } from './conversation.ts';
import { timesIn } from './mealTiming.ts';
import { readMealMacros, MEAL_MACRO_KEYS, roundMacroGrams, type MealMacros } from '../src/lib/mealMacros.ts';
import { validActions } from '../src/lib/coachActions.ts';

export type Draft = MealMacros & {
  name: string;
  type: string;
  kcal?: number;
  revision?: number;
  time?: string;
  factor?: number;
  source?: string;
  details?: string;
};
const tag = (body: string, scope: string) =>
  createHmac('sha256', apiServiceKey()!)
    .update(JSON.stringify(['meal.v1', scope, body]))
    .digest();
export function seal(draft: Draft, scope: string) {
  if (!apiServiceKey()) return;
  const body = Buffer.from(JSON.stringify({ draft, until: Date.now() + 1800000 })).toString('base64url');
  return body + '.' + tag(body, scope).toString('base64url');
}
export function openDraft(token: unknown, scope: string): Draft | undefined {
  if (!apiServiceKey() || typeof token !== 'string' || token.length > 5000) return;
  const parts = token.split('.');
  if (parts.length !== 2) return;
  const [body, sig] = parts,
    bytes = Buffer.from(sig, 'base64url');
  if (bytes.length !== 32 || !timingSafeEqual(bytes, tag(body, scope))) return;
  const data = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (data.until > Date.now()) return data.draft;
}

export function scale(d: Draft, ratio: number): Draft {
  const result = { ...d, factor: (d.factor ?? 1) * ratio, source: 'scaled' };
  if (d.kcal) result.kcal = Math.round(d.kcal * ratio);
  for (const key of MEAL_MACRO_KEYS)
    if (typeof d[key] === 'number') result[key] = roundMacroGrams(d[key] * ratio);
  return result;
}
export function revise(d: Draft, text: string): Draft | null | undefined {
  if (/\d[.,]\d/.test(text)) return null;
  const q = fold(text);
  const clocks = timesIn(text);
  const base = { ...d, time: clocks[0] ?? d.time };
  if (clocks.length > 1 || /\b(ayer|yesterday|tomorrow|manana)\b/.test(q)) return;
  const request = q
    .replace(/^(?:con|with) ([a-z ]{2,30}?) (?:en vez de|en lugar de|instead of) ([a-z ]{2,30})$/, 'replace $2 with $1')
    .replace(/^(?:mejor |preferiria )?(?:deja |dejalo en )/, '')
    .replace(/^(?:en realidad|actually),?\s+/, '')
    .replace(
      /^(?:hoy comi lo mismo|i had the same),? (?:pero |but )?(?:con |with )([a-z ]+?) (?:en lugar de|instead of) ([a-z ]+)$/,
      'replace $2 with $1',
    )
    .replace(
      /(?:a las? |at )?\d{1,2}:\d{2}(?:\s*[ap]m)?|al mediodia|at noon|(?:a las? |at )\d{1,2}(?:\s*[ap]m)?\b/g,
      '',
    )
    .replace(/^(?:si|yes)\b,?\s*/, '')
    .replace(/^(?:pero |but )?(?:esta vez |this time )?/, '')
    .trim();
  if (/^(?:(?:fue|comi|era|i had) )?(?:una|1|one|a) (?:porcion|portion|serving)(?: hoy| today)?$/.test(request))
    return scale(base,1/(base.factor??1));
  if (/^(?:media|half a serving)$/.test(request))return scale(base,0.5);
  if (
    (!request && (/^(si|yes)\b/.test(q) || clocks.length)) ||
    /^(?:fue hoy|hoy|today|fue|lo mismo|quiero comer lo mismo que aquella vez|same as last time)$/.test(request)
  )
    return base;
  if (
    /^(?:hoy )?(?:solamente |solo )?(?:comi |i ate )?(?:la )?(?:mitad|half|media porcion)(?: de (?:esa |la )?(?:nueva )?porcion| a portion)?$/.test(
      request,
    )
  )
    return scale(base, 0.5);
  if (/^(?:dos porciones|2 porciones|two portions)$/.test(request)) return scale(base, 2 / (base.factor ?? 1));
  if (/^(?:doble|double)$/.test(request)) return scale(base, 2);
  const venue = d.name.match(/ (?:en|at) [\p{L}\d-]+(?: [\p{L}\d-]+){0,2}$/iu)?.[0] ?? '';
  let name = d.name.slice(0, d.name.length - venue.length);
  // An absolute mass can replace a single, unscaled quantity only.
  const correction = request.replace(/^(?:scratch that|correction|sorry|perdon|me equivoque|mejor|corrijo)[,:]?\s*/, '');
  const absolute = /^(?:(?:make (?:that|it)|change (?:that|it) to|eran|fueron|dejalo en|cambialo a|son) )?(\d+)\s*(?:g|grams?|gramos?)$/.exec(correction);
  if(absolute){
    const weights=[...(name+' '+(d.details??'')).matchAll(/\b(\d+)\s*(?:g|grams?|gramos?)\b/gi)];
    if((base.factor??1)!==1||/\b(?:con|with|y|and)\b|[,+]/i.test(d.details??'')||!weights.length||weights.some(m=>m[1]!==weights[0][1])||/\b(?:con|with|y|and)\b|[,+]/i.test(name))return null;
    return revise(base,weights[0][1]+' g to '+absolute[1]+' g');
  }
  if(/^(?:actually|scratch that|correction|make it|cambialo|me equivoque)\b/.test(request))return null;
  const amount =
    /^(?:(?:cambi\w*|change) )?(\d+)\s*(?:gramos|grams|g)? (?:por|a|to|instead of) (\d+)\s*(?:gramos|grams|g)$/.exec(
      request,
    );
  const swap =
    /^(?:cambi\w*|reemplaz\w*|replace|swap) (?:el |la |the )?([a-z ]+) (?:por|with|for) ([a-z ]+)$/.exec(
      request,
    );
  const side = /^(?:con|with) ([a-z ]{2,32})$/.exec(request);
  const add = /^(?:agrega(?:le|r)?|suma(?:le)?|add) ([a-z0-9 -]{2,45})$/.exec(request);
  const remove = /^(?:sin|quita|saca|remove|without) (?:el |la |the )?([a-z ]{2,32})$/.exec(request);
  if (amount) {
    const grams = Number(amount[1]),
      next = Number(amount[2]);
    const source = name + ' ' + (d.details ?? '');
    const weights = [...source.matchAll(/\b(\d+)\s*(?:gramos?|grams?|g)\b/gi)];
    if ((base.factor??1)!==1 || !grams || !next || next > 10000 || !weights.length || weights.some((m) => +m[1] !== grams)) return null;
    const changed = name.replace(/\b\d+\s*(?:gramos?|grams?|g)\b/gi, next + ' g');
    if (!/\b(con|with|y|and)\b|[,+]/.test(name) && changed !== name)
      return { ...scale(base, next / grams), name: changed + venue, details: next + ' g', factor: d.factor };
    if (changed === name) {
      if (/\b(con|with|y|and)\b|[,+]/.test(name) || !d.kcal) return null;
      return {
        ...scale(base, next / grams),
        name: name + ' ' + next + ' g' + venue,
        details: d.details?.replace(/\b\d+\s*(?:gramos?|grams?|g)\b/gi, next + ' g'),
        factor: d.factor,
      };
    }
    name = changed;
  } else if (swap) {
    const start = (' ' + fold(name) + ' ').indexOf(' '+swap[1]+' ');
    if (start < 0 || (' '+fold(name)+' ').includes(' '+swap[2]+' ')) return null;
    name = name.slice(0, start) + swap[2] + name.slice(start + swap[1].length);
  } else if (side) {
    if (name.includes(' + ')) return null;
    if (!/ (?:con|with) /i.test(name)) name += ' ' + request;
    name = name.replace(/ (?:con|with) .+$/i, ' ' + request);
  } else if (add) {
    const ingredient=add[1].replace(/^(?:\d+|a|an|one|two|un|una|dos) /,'');
    if((' '+fold(name)+' ').includes(' '+ingredient+' '))return null;
    name += ' + ' + add[1];
  }
  else if (remove) {
    const tail = /(?: con | with | \+ )([^+]+)$/i.exec(name);
    if (tail?.[0].startsWith(' + ') && fold(tail[1]) !== remove[1]) return null;
    if (!tail || !['acompanamiento', 'guarnicion', 'side', fold(tail[1])].includes(remove[1])) return null;
    name = name.slice(0, tail.index);
  } else if (/^(?:al horno|a la plancha|frit[ao]|baked|grilled)$/.test(request)) {
    name = name.replace(/ (al horno|a la plancha|frit[ao]|baked|grilled)\b/i, '') + ' ' + request;
  } else return /^(?:cambi|agrega|saca|reemplaza|sin |replace |add |remove )/.test(request) ? null : undefined;
  if (!name.trim() || name.length > 160 || fold(name + venue) === fold(d.name)) return null;
  // A composition change invalidates every prior nutrient and assumption.
  return {
    name: name + venue,
    time: base.time,
    type: d.type,
    revision: d.revision,
    factor: d.factor,
    source: 'composition',
  };
}
const equivalents: Record<string, string> = {
  gramos: 'g',
  grams: 'g',
  lentils:'lentejas', cooked:'cocidas', boiled:'duro', squash:'calabaza', spinach:'espinaca', chard:'acelga',
  salad: 'ensalada',
  eggs: 'huevo',
  egg: 'huevo',
  huevos: 'huevo',
  rice: 'arroz',
  chicken: 'pollo',
  tomato: 'tomate',
  tomatoes: 'tomate',
  mashed: 'pure',
  baked: 'horno',
  grilled: 'plancha',
  two: 'dos',
  '2': 'dos',
  fries: 'papas',
  fish: 'pescado',
  bread: 'pan',
  croissant: 'medialuna',
};
export function compatibleDish(name: string, description: string) {
  const words = (s: string) =>
    fold(s)
      .replace(/(\d)(g|ml)\b/g, '$1 $2')
      .replace(/hard[ -]boiled/g,'boiled')
      .replace(/mashed potatoes/g, 'pure')
      .replace(/ (?:en|at) [a-z0-9-]+(?: [a-z0-9-]+){0,2}$/, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w && !/^(?:with|con|and|y|a|al|la|de|el|the|en|at)$/.test(w))
      .map((w) => equivalents[w] ?? w);
  const wanted = words(name),
    got = words(description);
  if (!wanted.length || wanted.some((w) => !got.includes(w))) return false;
  if (/\b(?:sin|without|no)\s+/.test(fold(description))) return false;
  const changes =
    /^(?:sandwich|medialuna|hamburguesa|bagel|pan|wrap|pure|papas|arroz|huevo|pollo|pescado|ensalada|pizza|queso|bacon|tocino)$/;
  const amounts = (s: string) => [...fold(s).matchAll(/\b(\d+)\s*(?:g|gramos|grams)\b/g)].map((m) => m[1]);
  const requested = amounts(name),
    actual = amounts(description);
  if (requested.length && requested.some((n) => !actual.includes(n))) return false;
  return got.every((w) => !changes.test(w) || wanted.includes(w));
}

export function estimatedDraft(d: Draft, value: Record<string, unknown>) {
  const macros = readMealMacros(value),
    kcal = value.calories;
  if (
    value.estimated !== true ||
    typeof kcal !== 'number' ||
    !(kcal > 0 && kcal < 20000) ||
    typeof value.description !== 'string' ||
    !Array.isArray(value.assumptions) ||
    MEAL_MACRO_KEYS.some((k) => macros[k] == null)
  )
    return;
  const review=reviewPortions(d.name,[{name:value.description,nutrition:value}],value.assumptions.filter(a=>typeof a==='string'));
  if (review.status==='conflict' || review.status==='unresolved') return;
  if (!compatibleDish(d.name, value.description)) {
    // Only a unique, exact mass explicitly tied to this single food can fill a missing mass.
    const mass=/\b([1-9]\d{0,3})\s*(?:g|gramos?|grams?)\b/i;
    const wanted=mass.exec(d.name);
    if(!wanted||/[+]|\b(?:con|with|and|y)\b/i.test(d.name)||/\d/.test(value.description)||
       !compatibleDish(d.name.replace(mass,''),value.description))return;
    const notes:unknown[]=value.assumptions;
    const numeric=notes.filter(x=>typeof x==='string'&&/\d/.test(x));
    if(numeric.length!==1||typeof numeric[0]!=='string')return;
    const line=fold(numeric[0]);
    const found=mass.exec(line);
    if(!found||found[1]!==wanted[1]||/\d/.test(line.replace(mass,''))||
       !/^(?:porcion de |serving of )?\d+\s*(?:g|gramos?|grams?) (?:de |of )?[a-z ]+$/.test(line)||
       !compatibleDish(d.name.replace(mass,''),line))return;
  }
  const energy = 4 * (macros.proteinG! + macros.carbsG!) + 9 * macros.fatG!;
  if (!energy || Math.abs(energy - kcal) > Math.max(20, kcal * 0.15)) return;
  return { ...d, ...macros, kcal: Math.round(kcal), source: 'estimate' };
}
export function preview(d: Draft, today: string, en: boolean) {
  const note =
    (en ? 'Review before saving' : 'Revisá antes de guardar') +
    ' · ' +
    d.name +
    ' × ' +
    (d.factor ?? 1) +
    ' · ' +
    d.time;
  const details =
    note +
    ' · ' +
    (d.source === 'scaled'
      ? en
        ? 'Proportional estimate'
        : 'Estimación proporcional'
      : d.source === 'estimate'
        ? en
          ? 'New estimate'
          : 'Nueva estimación'
        : en
          ? 'Previous serving'
          : 'Porción anterior');
  return validActions(
    [
      {
        type: 'add_meal',
        estimated: true,
        payload: {
          dateStr: today,
          time: d.time,
          type: d.type,
          name: d.name,
          calories: d.kcal,
          details,
          ...readMealMacros(d),
        },
      },
    ],
    today,
  );
}
