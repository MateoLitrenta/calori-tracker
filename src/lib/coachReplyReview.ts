import { coach } from '../i18n/coach.ts';
import { englishRecordRequest } from '../utils/coachEnglishQueries.ts';
import { foldRecordText, uncertainAmounts } from '../utils/coachRecordIntent.ts';
import { absoluteWater } from '../utils/coachHabitAmounts.ts';
import { habitDateIssue } from '../utils/coachHabitDate.ts';
import { batchQuestion, type DataAction } from './coachActions.ts';
import type { Language } from '../i18n/language.ts';

type ProposalKind = 'record' | 'goal' | 'goals' | 'none';

// Preserve the existing route used by the permissions and history checks.
// The broader, defensive cue below may only restrict provider prose.
export function explicitRecordRequest(text: string): boolean {
  const q = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return !/\badd up\b/i.test(text) && (englishRecordRequest(text)
    || /\b(?:registra|anota|carga|agrega|guarda)(?:me|lo|la|los|las)?\b|\b(?:quiero|necesito|podes|puedes|podrias|ayudame a)\b.*\b(?:registrar|anotar|cargar|agregar|guardar)\b/iu.test(q)
    || /^(?:recien|acabo de|comi|cene|almorce|desayune|merende|tome|bebi|entrene|jugue|hice|termine|me pese)\b/iu.test(q.trim()));
}

export function recordRequest(text: string): boolean {
  const q = foldRecordText(text);
  if (/\badd up\b|^(?:¿?como se|how (?:do|can) i)\b/.test(q)) return false;
  if (explicitRecordRequest(text) || /\bme (?:registras|anotas|cargas|agregas|guardas)\b/.test(q)) return true;
  if (/[?¿]|\b(?:objetivos?|metas?|goals?|targets?|plan|if|si|promedio|average|ultimos|last|dias|days|semana|week)\b/.test(q)) return false;
  return /^(?:(?:hoy|today|ayer|yesterday)[, ]+)?(?:me pese|peso|mi peso|mis pasos|pasos|corregi|actualiza|my steps|steps|my (?:current )?weight|update|set)\b.*\d/.test(q)
    || /^\d[\d., ]*\s*(?:pasos|steps|ml|litros?|liters?)\b/.test(q)
    || /\b(?:tome|bebi|i drank|i weigh|i weighed|hice|i walked|suma)\b.*(?:\d|medio litro|half a liter)/.test(q);
}

const mentionsWater = (text: string) =>
  /\b(?:agua|water)\b|(?:\d|\b(?:medio|un|dos|tres|half a|one|two|three))\s*(?:ml|litros?|litres?|liters?|l)\b/.test(text)
    && !/\b(?:leche|milk|jugo|juice|cafe|coffee|cerveza|beer)\b/.test(text);

// A terse reply to a clarification cannot erase a conflicting date or turn
// an absolute value into an increment. Never borrow consent or quantities.
export function habitFollowupIssue(messages: {role: string; text: string}[], actions: DataAction[], today: string) {
  const prior = messages.at(-3), question = messages.at(-2), answer = messages.at(-1);
  if (prior?.role !== 'user' || question?.role !== 'bot' || !question.text.includes('?') || answer?.role !== 'user' ||
      !actions.some(a => a.type === 'set_steps' || a.type === 'set_weight' || a.type === 'add_water')) return;
  const text = foldRecordText(answer.text);
  if (/\b(?:tome|bebi|hice|me pese|hoy peso|mi peso actual|i drank|i walked|i weigh|i weighed|suma|anota|registra|carga|log|add|record)\b/.test(text)) return;
  const previous = foldRecordText(prior.text);
  if (!/\b(?:hoy|today)\b/.test(text) && habitDateIssue(previous, today)) return 'date';
  if (actions.some(a => a.type === 'add_water') && mentionsWater(previous) && absoluteWater(previous)) return 'waterTotal';
  if (actions.some(a => a.type === 'set_weight') &&
      /\b(?:sentadillas?|pesas|peso muerto|mancuernas?|squats?|deadlift|dumbbells?|press)\b/.test(previous)) return 'load';
}

// A model may suggest which detail is missing. It never authors the status
// of a write request, even if its caption uses an unfamiliar success idiom.
export function missingRecordReply(request: string, hint: string, today: string, language: Language): string {
  const text = foldRecordText(request);
  const water = mentionsWater(text);
  if ((water || /\b(?:pasos|steps|peso|me pese|weigh|weight)\b/.test(text)) && habitDateIssue(text, today))
    return batchQuestion('date', language);
  if (uncertainAmounts(text.replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}:\d{2}\b/g, ' '))) return batchQuestion('uncertain', language);
  if (water && absoluteWater(text)) return batchQuestion('waterTotal', language);
  const en = language === 'en';
  const q = foldRecordText(hint);
  if (q.endsWith('?')) {
    if (/\b(?:duracion|cuantas horas|cuantos minutos|how long|how many minutes|duration)\b/.test(q))
      return en ? 'How many minutes did you train?' : '¿Cuántos minutos entrenaste?';
    if (/\b(?:hora|horario|what time|when did)\b/.test(q))
      return en ? 'What time was it?' : '¿A qué hora fue?';
    if (/\b(?:porcion|cantidad|how much|portion|amount)\b/.test(q))
      return en ? 'How much did you have?' : '¿Qué cantidad consumiste?';
  }
  return en ? 'I couldn’t prepare an entry. Nothing was saved. Please check the details or log it manually.'
    : 'No pude preparar el registro. No se guardó nada. Revisá los datos o cargalo manualmente.';
}

// Secondary protection for unstructured replies and old conversations. Fold
// the accents first: JS \b alone is not a word boundary after an accented é.
export function claimsWrite(reply: string): boolean {
  const text = reply.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[’‘]/g, "'").replace(/[*_~\u200b-\u200d]/g, '').replace(/\s+/g, ' ').trim();
  const affirmative = text
    .replace(/\b(?:nothing|no (?:medical )?(?:records?|details|changes|data|entries|logs?|meals?|workouts?|activity|steps)) (?:was|were|has been|have been) (?:saved|logged|recorded|changed|deleted)\b/g, '')
    .replace(/\bno (?:(?:lo|la|te|se|he) )*(?:guarde|registre|anote|cargue|actualice|modifique|elimine|cancele|borre|agregue|sume)\b/g, '');
  return /^(?:listo|hecho|done|all set)[.! ]*$/.test(affirmative)
    || /(?<!\bno )\bse (?:(?:te|le|me|lo|la|los|las|ha|han|ya) )*(?:registr|guard|anot|carg|actualiz|modific|elimin|cancel|borr|agreg|sum|ingres|apunt|cre)(?:o|aron|ad[oa]s?)\b/.test(affirmative)
    || /\b(?:registre|guarde|anote|cargue|actualice|modifique|elimine|borre|cancele|acepte|agregue|cambie|sume|ingrese|apunte|cree|registrare|guardare|anotare|cargare|actualizare|modificare|eliminare|cancelare)\b/.test(affirmative)
    || /\b(?:voy a|acabo de) (?:registrar|guardar|anotar|cargar|actualizar|modificar|eliminar|cancelar|agregar)(?:lo|la|los|las)?\b/.test(text)
    || /(?:(?:^|[.!:,;] )(?:(?:objetivos?|metas?|pasos|comida|peso|entrenamiento|registro) )?|\b(?:ya|he|hemos|fue|fueron|quedo|quedaron|esta|estan) )(?:ya )?(?:registrad|guardad|anotad|cargad|actualizad|modificad|eliminad|cancelad|aceptad|agregad|borrad)[oa]s?\b/.test(text)
    || /\bi(?:'ve|'ll| have| will| am going to|'m going to)? (?:(?:already|just|now|successfully) )*(?:log|save|record|update|cancel|accept|delete|remove|add|change|edit|modify|enter|register|create)\b/.test(text)
    || /(?:(?:^|[.!:,;] )(?:(?:steps|weight|meal|water|workout|entry|record|goals?) )?|\b(?:i|'ve|have|has|been|be|was|were|is|are) )(?:(?:already|just|now|successfully) )*(?:logged|saved|recorded|updated|cancelled|canceled|accepted|deleted|removed|added|changed|edited|modified|entered|registered|created)\b/.test(affirmative);
}

// The model never supplies a receipt. Render pending state from the validated
// proposal even if its caption contains no recognizable action verbs.
export function reviewReply(reply: string, language: Language, kind: ProposalKind = 'none'): string {
  const copy = coach[language].replies;
  if (kind === 'record') return copy.recordReady;
  if (kind === 'goal') return copy.goalReady;
  if (kind === 'goals') return copy.goalsReady;
  // These exact messages are from server-side memory verification or a
  // historical calculation. The provider boundary rejects write claims first.
  if (reply === 'Guardado en Memoria de CALORI.' || reply === 'Saved in CALORI memory.' ||
    reply === 'Saved goals are unavailable. This decision has been closed.') return reply;
  return claimsWrite(reply.replace(/^Logged today · /, '')) ? copy.recordHelp : reply;
}
