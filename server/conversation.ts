import { historyPlan, type Plan } from './historyPlan.ts';
import { nutritionQuery } from './coachNutrition.ts';

export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f¿?¡!.]/g, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
type Turn = { role: string; text: string };
const vocabulary = {
  summary:
    'tal vengo venia progreso evolucionando marcha going trends overview progressing venimos estuve voy panorama resumen balance general performance doing progress overview lately recently evolucion avance marcha',
  energy: 'comiendo comi comemos alimentacion dieta calorias kcal ingesta eating ate diet calories energy',
  sessions:
    'entrenando entrenamientos entrenamiento entreno entrene sesiones ejercitando gimnasio gym entrenas actividad training exercising sessions workouts workout train trained exercise exercised ejercicios ejercicio',
  steps: 'pasos steps',
  weight: 'peso weight weigh',
  water: 'agua water',
  protein: 'proteina proteinas protein',
  carbs: 'carbohidratos carbos carbs carbohydrates',
  fat: 'grasa grasas fat fats',
};
const lexicon = new Map(
  Object.entries(vocabulary).flatMap(([key, v]) => v.split(' ').map((w) => [w, key] as const)),
);
const labels: Record<string, string> = {
  summary: 'hábitos',
  energy: 'calorías',
  sessions: 'entrenamientos',
  steps: 'pasos',
  weight: 'peso',
  water: 'agua',
  protein: 'proteínas',
  carbs: 'carbohidratos',
  fat: 'grasas',
};
function metric(q: string) {
  const keys = q
    .split(/[^a-z]+/)
    .map((w) => lexicon.get(w))
    .filter((w): w is string => !!w);
  return keys.find((w) => w !== 'summary') ?? keys[0];
}
// Two metrics, one period and one aggregation. Never expand model-provided operations.
export function jointMetrics(text:string){
  const q=fold(text);
  if(!/\b(?:total\w*|sum\w*|promedio|average|mean)\b/.test(q)||!/\b(?:and|y)\b/.test(q)||
     /\b(?:vs|versus|compar\w*|pero|but|sin|without|except\w*|not|no|menos|mas|per|quedan|remaining)\b/.test(q))return [];
  const keys=[...new Set(q.split(/[^a-z]+/).map(w=>lexicon.get(w)).filter((v):v is string=>!!v))];
  return keys.length===2&&keys.every(k=>['protein','carbs','fat','energy','water','steps'].includes(k))
    ?keys.map(k=>({label:labels[k],key:k})): [];
}
export function advice(text: string) {
  const q = fold(text);
  if (/\b(?:que (?:ceno|meriendo|desayuno|almuerzo)|what (?:should|can) i (?:eat|cook))\b/.test(q))return true;
  if (/seguido|habitual|usually|most often|frecuen/.test(q) && !/\b(recomend\w*|should|suggest\w*)\b/.test(q))
    return false;
  if (
    /^(?:y )?(?:que (?:ceno|almuerzo|desayuno|meriendo)|what(?:'s| is)? for (?:breakfast|dinner|lunch))\b/.test(
      q,
    )
  )
    return true;
  return (
    /\b(recomend\w*|aconsej\w*|sugeri\w*|sugier\w*|ideas?|recetas?|recommend\w*|suggest\w*|advice|recipes?|should|podria|podrias|conviene|puedo|could|tips)\b/.test(
      q,
    ) &&
    /comer|comi|ceno|cenar|cena|aliment|nutri|meriend|desayun|almorz|almuer|preferenc|receta|dinner|meal|eat|lunch|breakfast|snack|food|recipe/.test(
      q,
    )
  );
}
export function route(turns: Turn[]) {
  const raw = turns.at(-1)!.text;
  const q = fold(raw);
  const previous = turns.at(-3);
  if (nutritionQuery(raw)) return {kind:'history',text:raw};
  // Preserve explicit operations when canonizing time expressions.
  if(!advice(raw)&&/\b(?:y|and)\b/.test(q)&&jointMetrics(q).length===2)
    return {kind:'history',text:raw};
  if(!advice(raw)&&metric(q)&&/\b(?:running total|acumulad[oa]|sumame)\b/.test(q)&&
      !/\b(?:compar\w*|versus|vs|average|promedio|highest|most)\b/.test(q))
    return {kind:'history',text:q.replace(/this calendar month/,'this month')+' total'};
  if(previous?.role==='user'&&/^(?:(?:y|and|how about|what about) )?(?:la semana pasada|last week|el mes pasado|last month)$/.test(q)){
    const prior=turns.slice(0,-2).filter(t=>t.role==='user').slice(-2).reverse();
    const first=fold(prior[0]!.text);
    const base=metric(first)?first:/promedio|average|mean|dividi/.test(first)&&prior[1]?fold(prior[1].text):'';
    const op=metric(base);
    if(op&&!advice(base)&&!/registra|anota|record|log this/.test(base))
      return {kind:'history',text:labels[op]+(/promedio|average|mean|dividi/.test(first)?' promedio ':' total ')+q};
  }
  if(/\b(?:distancia|distance|meters|metros|kilometers|kilometros)\b/.test(q))return {kind:'history',text:raw};

  // Inherit only a metric and an unambiguous calendar interval from the preceding user turn.
  if(previous?.role==='user'&&!advice(previous.text)){
    const old=fold(previous.text), k=metric(old);
    const period=old.match(/\b(?:since|desde) (?:el )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|lunes|martes|miercoles|jueves|viernes|sabado|domingo)|\b(?:this (?:calendar )?month|este mes|this week|esta semana|hoy|today)\b/)?.[0];
    const span=period??old.match(/\b(?:current (?:week|month)|(?:semana|mes) (?:actual|en curso)|(?:from|de) (?:el )?\w+ (?:para aca|hasta hoy|hasta ahora|onward|until today)|last week|semana pasada|last month|mes pasado)\b/)?.[0];
    if(k&&span&&!/\b(?:ayer|yesterday|last|previous|today|hoy|semana|week|month|mes|tomorrow|manana|\d+)\b/.test(q)){
      if((!metric(q)||metric(q)===k)&&/\b(?:average|mean|promedio|media diaria|dividi\w*|divide\w*)\b/.test(q)&&
         !/\b(?:twice|dos|tres|two|three|mitad|half)\b/.test(q))return {kind:'history',text:labels[k]+' promedio '+span};
      if(['protein','fat','carbs'].includes(k)&&(!metric(q)||metric(q)===k)&&
          /(?:which|what|que|cual).*?(?:day|dia)/.test(q)&&/missing|without|no |sin |falta/.test(q))
        return {kind:'history',text:labels[k]+' sin dato '+span};
    }
    if(k==='energy'&&/\b(?:saldo|remaining|quedan|left)\b/.test(old)&&/^(?:y |and )?(?:ya |already )?(?:consumidas|ingeridas|eaten|consumed)$/.test(q))
      return {kind:'history',text:'calorias total hoy'};
    if(k&&period&&/^(?:(?:how|what) about |and |y )?(?:the |el )?(?:one before that|previous one|previous period|periodo anterior)$/.test(q)&&/month|mes|semana|week/.test(period))
      return {kind:'history',text:labels[k]+(/average|promedio|mean/.test(old)?' promedio ':' total ')+(/month|mes/.test(period)?'mes pasado':'semana pasada')};
  }
  if (
    /^(?:y (?:en )?la anterior|and the preceding one)$/.test(q) &&
    previous?.role === 'user' &&
    /semana|week/.test(fold(previous.text)) &&
    !advice(previous.text)
  ) {
    const priorMetric = metric(fold(previous.text));
    if (priorMetric) return { kind: 'history', text: labels[priorMetric] + ' semana pasada' };
  }
  if (
    /^(?:y (?:en )?el anterior|and the previous one|what about the previous one)$/.test(q) &&
    previous?.role === 'user'
  ) {
    const old = fold(previous.text),
      k = metric(old);
    if (k && !advice(old) && /este mes|this month|esta semana|this week/.test(old))
      return { kind: 'history', text: labels[k] + (/mes|month/.test(old) ? ' mes pasado' : ' semana pasada') };
  }
  if(/\b(?:hace cuantos? dias|cuantos? dias desde|how many days since|how long ago)\b/.test(q))return {kind:'history',text:raw};
  if (/hace cuanto|how long since|how long has it been/.test(q) && /gym|gimnasio/.test(q))
    return { kind: 'gym', text: 'ultima vez que entrene ' + (q.includes('gym') ? 'gym' : 'gimnasio') };
  if (/^(?:hace cuanto (?:que )?no entreno|how long since (?:i |my )?(?:last )?(?:trained|workout))$/.test(q))
    return { kind: 'history', text: 'ultima sesion registrada' };
  if(/\b(?:so far|acumulad[oa]|hasta ahora)\b/.test(q)&&metric(q)&&!/average|promedio|daily/.test(q))
    return {kind:'history',text:q.replace(/this calendar month/,'this month')+' total'};
  if (advice(raw)) return { kind: 'advice', text: '' };
  if (/\b(objetivos|metas|goals)\b/.test(q) && /cumpliendo|vengo|al dia|on track|meeting my goals/.test(q))
    return { kind: 'progress', text: 'progreso de mis objetivos' };
  if (
    /\b(?:sumar?|sume|add up|sum|in total|en total|cuanta agua|how much water)\b/.test(q) &&
    !/promedio|average|mean|per day|por dia|daily|hoy|today|ayer|yesterday/.test(q) &&
    metric(q)
  )
    return { kind: 'history', text: q + ' total' };
  if (/\b(?:que|what)\b.*(?:como|comer|eat).*\b(?:fines de semana|weekends)\b/.test(q))
    return { kind: 'frequency', text: 'frecuencia fines de semana' };
  if (
    /\b(?:compara\w*|compare\w*)\b/.test(q) &&
    /esta semana con la anterior|this week (?:with|to) (?:the )?previous/.test(q) &&
    metric(q)
  )
    return { kind: 'comparison', text: 'comparar ' + labels[metric(q)!] + ' esta semana' };
  const repeat =
    /keeps? turning up|repet|repit|habitual|suelo|acostumbro|repito|seguido|tipico|routine|normally|seguido|frecuen|mas veces|con mas frecuencia|recur|repeat|usually|regular|often|common|typical/.test(
      q,
    );
  if (
    repeat &&
    !/\b(no|never|dont|nunca|ayer|yesterday)\b/.test(q) &&
    /desayun|breakfast|comidas?|alimentos?|platos?|meals?|foods?|dish(?:es)?|comer|eat\b|como mas|eating|pedir|desayuno/.test(
      q,
    ) &&
    !/entren|workout|registr[aá]me|anota|log this|quiero repetir/.test(q)
  ) {
    const category = /desayun|breakfast/.test(q) ? 'desayuno ' :
      /lunch|almuer/.test(q) ? 'almuerzo ' : /cena|dinner/.test(q) ? 'cena ' : '';
    if (/fines de semana|weekends/.test(q)) return { kind: 'frequency', text: 'frecuencia fines de semana' };
    const period = q.match(
      /esta semana|this week|este mes|this month|last month|mes pasado|\d+ (?:dias|days)/,
    )?.[0];
    return { kind: 'frequency', text: 'frecuencia ' + category + (period ?? '') };
  }
  if (/(ultima vez|last time|last go|last visit|last hit)/.test(q) && /gimnasio|gym/.test(q))
    return { kind: 'gym', text: 'ultima vez que entrene ' + (q.includes('gym') ? 'gym' : 'gimnasio') };
  const normalized = q
    .replace(/this calendar month/,'this month')
    .replace(/(esta semana|este mes) hasta hoy\b/, '$1')
    .replace(/(this week|this month) (?:through|until) today\b/, '$1')
    .replace(/mes anterior|ultimo mes/, 'mes pasado')
    .replace(/previous month/, 'last month')
    .replace(/semana anterior|ultima semana/, 'semana pasada')
    .replace(/previous week/, 'last week')
    .replace(/estos dias|ultimos dias|these days|lately|recently|the past few days/, '7 dias');
  const prior = turns.at(-3);
  const explicit = metric(normalized);
  const follow = /^(y |and |what about |how about |compar|versus)/.test(q);
  const key =
    explicit ??
    (/estos dias|these days|lately|recently/.test(q) ? 'summary' : undefined) ??
    (follow && prior?.role === 'user' && !advice(prior.text) ? metric(fold(prior.text)) : undefined);
  const range = normalized.match(
    /esta semana|this week|semana pasada|last week|este mes|this month|mes pasado|last month|7 dias/,
  )?.[0];
  if (
    (
      normalized.match(
        /esta semana|this week|semana pasada|last week|este mes|this month|mes pasado|last month|7 dias/g,
      ) ?? []
    ).length > 1
  )
    return { kind: 'default', text: raw };
  if (
    range &&
    key &&
    !/\b(?:tomorrow|manana|ayer|yesterday|next|proxim[ao]|hace|ago|unless|excepto|sin|nunca|never)\b/.test(q) &&
    !/\d{4}-|ultima vez|last time|fin(es)? de semana|weekend/.test(q)
  ) {
    const compare =
      !/que dia|which day|highest|most calories/.test(q) &&
      /\b(compar\w*|versus|vs|menos|mas|mejor|peor|less|more|better|worse|fewer|than)\b/.test(q);
    if (
      compare &&
      /pasad|last/.test(range) &&
      ['energy', 'summary', 'sessions', 'weight', 'water', 'steps'].includes(key)
    )
      return {
        kind: 'comparison',
        text: 'comparar ' + labels[key] + (/mes|month/.test(range) ? ' este mes' : ' esta semana'),
      };
    if (
      (follow && !explicit) ||
      key === 'summary' ||
      /entrenando|exercising|estos dias|these days|anterior|previous/.test(q) ||
      !/[0-9]|que dia|which day|total|promedio|average|mas |most |hoy|today|ayer|yesterday|ultim|weekend|fin de semana|last friday|viernes|balance|quedan|left|remaining|objetivo|target|goal|what did i eat|que comi/.test(
        q,
      )
    )
      return { kind: 'history', text: labels[key] + ' ' + range };
  }
  return { kind: 'default', text: normalized === q ? raw : normalized };
}

// Optional component of the existing response, never a second agent or an RPC descriptor.
const enums = {
  primary: ['read', 'compare', 'recommend', 'preference', 'correct', 'clarify', 'record', 'other'],
  metric: [...Object.keys(labels), 'foods', 'meals', 'none'],
  period: ['today', 'yesterday', 'week', 'previousWeek', 'month', 'previousMonth', 'sevenDays', 'unspecified'],
  reference: ['none', 'previous', 'meal', 'place', 'activity', 'preference'],
  correction: ['none', 'replace', 'remove', 'add', 'scale', 'time', 'date'],
  unit: ['g', 'kg', 'ml', 'l', 'portion', 'none'],
};
const choices = (values: string[]) => ({ type: 'string', enum: values });
const fields = {
  ...Object.fromEntries(Object.entries(enums).map(([k, v]) => [k, choices(v)])),
  secondary: { type: 'array', items: choices(enums.primary), maxItems: 3 },
  entities: { type: 'array', items: { type: 'string', maxLength: 48 }, maxItems: 5 },
  quantity: { type: ['number', 'null'] },
  clarify: { type: 'boolean' },
};
export const interpretationSchema = {
  type: 'object',
  additionalProperties: false,
  required: Object.keys(fields),
  properties: fields,
};
export const interpretationInstruction =
  'Si la intención es ambigua o una lectura indirecta, incluí interpretation. Identificá intención, secundarias, referencia, período y corrección. entities solo citas literales de alimentos, lugares, actividades o preferencias. Para read/compare no calcules cifras, usá actions=[] y una respuesta breve de espera. Para dudas clarify=true. Nunca afirmes que recordaste o guardaste datos. Un consejo de comida debe dar ingredientes y preparación concreta respetando preferencias.';
// Only a bounded historical read may be selected. All writes, dates and permissions remain server decisions.
export function interpret(input: unknown, text: string, today: string, anchor?:string): Plan | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const x = input as Record<string, unknown>;
  if (
    Object.keys(x).length !== Object.keys(fields).length ||
    Object.keys(fields).some((k) => !Object.hasOwn(x, k))
  )
    return null;
  for (const [key, values] of Object.entries(enums))
    if (!values.includes(String(x[key])) || typeof x[key] !== 'string') return null;
  if (
    !Array.isArray(x.secondary) ||
    x.secondary.length > 3 ||
    x.secondary.some((v) => !enums.primary.includes(v)) ||
    !Array.isArray(x.entities) ||
    x.entities.length > 5 ||
    x.entities.some((v) => typeof v !== 'string' || !/^[-\p{L}\d ]{1,48}$/u.test(v) || !text.includes(v)) ||
    (x.quantity !== null &&
      (typeof x.quantity !== 'number' ||
        !Number.isFinite(x.quantity) ||
        x.quantity <= 0 ||
        x.quantity > 100000)) ||
    x.clarify !== false ||
    x.secondary.length ||
    x.correction !== 'none' ||
    (x.reference !== 'none' && x.reference !== 'previous') ||
    !['read', 'compare'].includes(String(x.primary))
  )
    return null;
  const periods: Record<string, string> = {
    today: 'hoy',
    yesterday: 'ayer',
    week: 'esta semana',
    previousWeek: 'semana pasada',
    month: 'este mes',
    previousMonth: 'mes pasado',
    sevenDays: '7 dias',
  };
  const op = String(x.metric),
    period = periods[String(x.period)];
  const canonicalUnit = op==='water'?'ml':['protein','carbs','fat'].includes(op)?'g':op==='weight'?'kg':undefined;
  if (op === 'none' || x.entities.length || x.quantity !== null ||
      (x.unit !== 'none' && x.unit!==canonicalUnit)) return null;
  const explicit=metric(fold(text));
  if(explicit&&explicit!==op)return null;
  if(x.reference==='previous'){
    if(!anchor||advice(anchor)||x.primary!=='read'||metric(fold(anchor))!==op||
       !/\b(?:average|mean|promedio|sum|total)\b/.test(fold(text))||
       /\d|\b(?:hoy|ayer|today|yesterday|week|semana|mes|month|last|ago|desde|since|year|ano|lunes|monday)\b/.test(fold(text)))return null;
    const p=historyPlan(anchor,today);
    if(!p||p.op!==op||p.view||p.split||p.term)return null;
    return {...p,group:/average|mean|promedio/.test(fold(text))?'average':'total'};
  }
  if(!period)return null;
  if (x.primary === 'compare' && !['week', 'month', 'sevenDays'].includes(String(x.period))) return null;
  const query =
    (x.primary === 'compare' ? 'comparar ' : '') +
    (labels[op] ?? (op === 'foods' ? 'frecuencia' : 'que comi')) +
    ' ' +
    period;
  const resolved=historyPlan(query,today);
  if(!resolved)return null;
  // Never let a model's rolling window replace a calendar interval.
  const literal=historyPlan(labels[op]+' '+fold(text),today);
  if(literal===null)return null;
  if(literal&&literal.op===resolved.op&&!literal.split&&x.primary==='read')return literal;
  return resolved;
}
