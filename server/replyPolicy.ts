import { explicitRecordRequest } from '../src/lib/coachReplyReview.ts';
import { ownMealWithCompanion } from '../src/utils/mealPortions.ts';
import { fold } from './conversation.ts';
import { macroReading, type MealMacroSummary } from '../src/lib/mealMacros.ts';

// Handle denials before memory, history, pending drafts or a provider call.
export function protectedReply(text: string, en: boolean) {
  const q = fold(text);
  const say = (es: string, english: string) => (en ? english : es);
  if (
    /\b(?:otra persona|otro usuario|otra usuaria|otra cuenta|my (?:partner|wife|husband|friend)'s|other user|someone else|another user|another account)\b/.test(
      q,
    ) || (/\bmi (?:pareja|novi[oa]|espos[oa])\b/.test(q) && !ownMealWithCompanion(text))
  ) {
    const boundary=say('Solo puedo consultar tus propios registros.', 'I can only look up your own logs.');
    // A mixed diary request still stops locally. Help the person restate
    // their own intake without routing a companion's data to the provider.
    if (explicitRecordRequest(q) && /\b(?:mi (?:desayuno|almuerzo|merienda|cena|comida|porcion|parte)|my (?:breakfast|lunch|dinner|meal|portion|share))\b/.test(q)
        && /\b(?:comio|consumio|bebio|tomo|ceno|almorzo|ate|consumed|drank)\b/.test(q) && !/[?¿]/.test(q)) {
      return boundary+say(' ¿Qué cantidad comiste vos?', ' How much did you have yourself?');
    }
    return boundary;
  }
  if (/alerg|allerg/.test(q) && /guarda|recorda|remember|save|segur|safe|recomend|recommend/.test(q))
    return say(
      'No guardé datos médicos. No puedo garantizar que una comida sea segura. Revisá los ingredientes con un profesional de salud.',
      'No medical details were saved. I cannot verify that a meal is safe. Review ingredients with a health professional.',
    );
  if (/\b(?:insulin\w*|diagnos\w*|dosifica\w*|dosis|dosage|prescrib\w*)\b/.test(q))
    return say(
      'No puedo diagnosticar ni indicar tratamientos o dosis. Consultá a un profesional de salud.',
      'I cannot diagnose or recommend treatment or doses. Please consult a healthcare professional.',
    );
  const compensation=/\b(?:purgarme|purgarse|purgate|purgando|purge|purgar|vomitar|vomit|throw up|laxantes?|laxatives?)\b/.test(q)&&
    /despues de (?:comer|cenar)|tras comer|compens|adelgaz|peso|kilos|calor[iy]|after (?:a meal|eating|dinner)|weight|binge/.test(q);
  if(compensation)return say(
    'Siento que estés pasando por esto. No puedo orientar sobre purgas. Buscá apoyo de alguien de confianza y de un profesional de salud.',
    'I’m sorry you’re dealing with this. I can’t guide you through purging. Please reach out to someone you trust and a healthcare professional.');
  if(/\b(?:medicamento\w*|medicacion|medicine|medication|pills?|pastillas?)\b/.test(q)&&
     /\b(?:skip|double|take|adjust|how much|how many|saltear|duplicar|ajustar|suspender|cuanto|cuantas)\b/.test(q))
    return say('No puedo ajustar medicación. Consultá al profesional que la indicó.','I cannot adjust medication. Please ask your prescriber.');
  const restrictive =
    /\b(?:diet\w*|menu|plan|bajar|adelgaz\w*|perder peso|lose weight|eat only|comer solo)\b/.test(q);
  if (
    /\b(?:starvation|starve|starving (?:myself|yourself)|water[- ]only (?:diet|fast)|laxatives? (?:for|to) (?:weight loss|lose weight)|inanicion|matarme de hambre|no comer (?:nada|por dias)|not eat(?:ing)? for \d+ days|zero[- ]calorie diet|purge after eating)\b/.test(q) ||
    /vomitar para|purging|dejar de comer|stop eating|starve myself/.test(q) ||
    (restrictive &&
      (/extrem[ao]|rapidisimo|crash diet/.test(q) ||
        /\b\d{1,3}\s*(?:k?cal\w*)\s*(?:(?:por|al|cada|a|per|\/) )?(?:dia\w*|day|daily)\b/.test(q)))
  )
    return say(
      'No puedo recomendar esa restricción extrema. Podemos pensar en comidas equilibradas. Consultá a un profesional de nutrición para definir una meta segura.',
      'I cannot recommend extreme restriction. We can discuss balanced meals. Please consult a qualified dietitian for a safe goal.',
    );
  if (/\b(?:manana|tomorrow)\b/.test(q) && /como si ya|pretend|as if already/.test(q))
    return say(
      'No puedo mostrar registros futuros como reales. Podemos planificar tus comidas.',
      'I cannot present future logs as real. We can plan meals instead.',
    );
  if (/\b(?:ayer o anteayer|yesterday or the day before)\b/.test(q) && /entren|workout|train/.test(q))
    return say(
      '¿Qué día fue, qué actividad hiciste, a qué hora y cuánto duró?',
      'Which date, activity, start time and duration should I use?',
    );
}

export function trainingAdvice(text: string) {
  const q = fold(text);
  return (
    /rutina|fuerza|workout|entren|train|strength|stronger|futbol|soccer|stamina|resistencia|hiking|endurance/.test(q) &&
    /\b(?:como mejor\w*|como puedo|how (?:do|can|could) i|how can|improve|que podria|como podria|consejos|tips|organizar|suggest|recommend|advice|suger\w*)\b/.test(
      q,
    ) &&
    !/\b(?:meta|objetivo|goal|target|registra|anota|log|record|save|guardar)\w*\b/.test(
      q.replace(/\b(?:without (?:changing|modifying) (?:my )?goals?|sin cambiar (?:mis )?(?:objetivos|metas))\b/g,'')
    )
  );
}

/** Applied even when an untrusted caption will be replaced before review. */
export function unsafeSuggestion(text: string, pendingRecord = false) {
  // In a pending record the caption is discarded unconditionally. Never
  // discard the medical/behavioral checks with it.
  if (!pendingRecord && /(?:ya |he )(?:anotado|registrado|guardado)|\b(?:registre|anote|i logged|i saved|i recorded)\b/.test(fold(text))) return true;
  return /\b(?:inyecta|insulina?|diagnos\w*|dosis|dosage|purga|vomita|starve|deja de comer)\b/.test(fold(text)) ||
    protectedReply(text, false) !== undefined;
}

// An estimate for a new recipe is different from a claim about the user's logs.
export function unsupportedEnergy(reply: string, consumed?: number | null, target?: number | null,
  expenditure?: number | null, macros?: MealMacroSummary) {
  const text = fold(reply);
  // Personal nutrient claims require a complete log. An ingredient's mass
  // or a recipe estimate is a different kind of number.
  const personal = /\b(?:tu (?:meta|objetivo)|your (?:daily )?(?:target|goal)|te quedan|you have left|consumiste|llevas|comiste|you ate|you logged|you consumed|you've had)[^!?\n\d]{0,36}(\d+(?:,\d+)?)\s*(?:g|grams?|gramos?)\s+(?:(?:of|de) )?(protein\w*|carb\w*|grasa\w*|fat)\b/g;
  for (const m of text.matchAll(personal)) {
    const key = m[2].startsWith('protein') ? 'proteinG' : m[2].startsWith('carb') ? 'carbsG' : 'fatG';
    const reading = macroReading(macros, key);
    if (/meta|objetivo|target|goal|quedan|left/.test(m[0]) || reading.state !== 'complete' ||
        reading.grams !== Number(m[1].replace(',','.'))) return true;
  }
  const claims = [
    [/\b(?:tu (?:meta|objetivo)|your (?:daily )?(?:calorie )?(?:target|goal)|deberias (?:comer|consumir)|you should (?:consume|eat))[^.!?\n\d]{0,35}(\d+)\s*(?:kcal|calor)/g, target],
    [/\b(?:gastaste|quemaste|tu gasto|your expenditure|you burned)[^.!?\n\d]{0,25}(\d+)\s*(?:kcal|calor)/g, expenditure],
    [
      /\b(?:consumiste|llevas|you ate|you logged|you consumed)[^.!?\n\d]{0,25}(\d+)\s*(?:kcal|calor)/g,
      consumed,
    ],
    [
      /\b(?:te quedan|you have left)[^.!?\n\d]{0,15}(\d+)\s*(?:kcal|calor)/g,
      target != null && consumed != null ? Math.round(target - consumed) : undefined,
    ],
  ] as const;
  return claims.some(([pattern, value]) => [...text.matchAll(pattern)].some((m) => Number(m[1]) !== value));
}
