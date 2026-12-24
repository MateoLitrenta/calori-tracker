import { coach } from '../i18n/coach.ts';
import { englishRecordRequest } from '../utils/coachEnglishQueries.ts';
import { foldRecordText, uncertainAmounts } from '../utils/coachRecordIntent.ts';
import { measurementRequest, mentionsWater, recordInquiry, type RecordContext } from './coachRecordContext.ts';
export { habitFollowupIssue, recordContext } from './coachRecordContext.ts';
import { absoluteWater, stepIncrement } from '../utils/coachHabitAmounts.ts';
import { habitDateIssue } from '../utils/coachHabitDate.ts';
import { batchQuestion } from './coachActions.ts';
import type { Language } from '../i18n/language.ts';

type ProposalKind = 'record' | 'goal' | 'goals' | 'none';

// The route for declarations must also recognize a personal weigh-in
// before or after its date. It does not replace batch or permission checks.
export function explicitRecordRequest(text: string): boolean {
  const q = foldRecordText(text);
  if (/\d/.test(q) && !/[?¿]/.test(q) && !recordInquiry(q) &&
      /^(?:(?:hoy|today|esta manana|this morning)[,:]?\s+)?(?:me pese|peso(?! muerto)|estoy pesando|mi peso (?:actual|de hoy)|i weigh(?:ed)?|i(?:'m| am) (?:currently )?weighing|my (?:current )?(?:body )?weight)\b/.test(q)) return true;
  return !/\badd up\b/i.test(text) && (englishRecordRequest(text)
    || /\b(?:registra|anota|carga|agrega|guarda)(?:me|lo|la|los|las)?\b|\b(?:quiero|necesito|podes|puedes|podrias|ayudame a)\b.*\b(?:registrar|anotar|cargar|agregar|guardar)\b/iu.test(q)
    || /^(?:recien|acabo de|comi|cene|almorce|desayune|merende|tome|bebi|entrene|jugue|hice|termine|me pese)\b/iu.test(q.trim()));
}

export function recordRequest(text: string, context?: RecordContext): boolean {
  const q = foldRecordText(text);
  if (recordInquiry(q)) return false;
  if (measurementRequest(q)) return true;
  // A short answer can supply a quantity without repeating the operation
  // or its unit. Restrict prose only. No amount is borrowed for validation.
  if (context?.continuing && context.topic && !/[¿?]/.test(q) &&
      /\d|\b(?:un|una|uno|dos|tres|medio|media|one|two|three|half|a glass|si|dale|confirmo|yes|confirm|ok|okay)\b/.test(q)) return true;
  if (explicitRecordRequest(text) || /\bme (?:registras|anotas|cargas|agregas|guardas)\b/.test(q)) return true;
  if (/[?¿]|\b(?:objetivos?|metas?|goals?|targets?|plan|if|si|promedio|average|ultimos|last|dias|days|semana|week)\b/.test(q)) return false;
  return /^(?:(?:hoy|today|ayer|yesterday)[, ]+)?(?:me pese|peso|mi peso|mis pasos|pasos|corregi|actualiza|my steps|steps|my (?:current )?weight|update|set)\b.*\d/.test(q)
    || /^\d[\d., ]*\s*(?:pasos|steps|ml|litros?|liters?)\b/.test(q)
    || /\b(?:tome|bebi|i drank|i weigh|i weighed|hice|i walked|suma)\b.*(?:\d|medio litro|half a liter)/.test(q);
}

// A model may suggest which detail is missing. It never authors the status
// of a write request, even if its caption uses an unfamiliar success idiom.
export function missingRecordReply(request: string, hint: string, today: string, language: Language): string {
  const text = foldRecordText(request);
  const water = mentionsWater(text);
  // Keep a legitimate quantity question for an unquantified drink. Render
  // it locally; a provider caption cannot supply an accompanying receipt.
  const q = foldRecordText(hint);
  const en = language === 'en';
  if (water && !absoluteWater(text) && !/\d|\b(?:vasos?|litros?|medio|half|cups?|glass|liters?|litres?)\b/.test(text)
      && /^(?:¿?cuanta agua tomaste|how much water did you drink)\?$/.test(q))
    return en ? 'How much water did you drink?' : '¿Cuánta agua tomaste?';
  if ((water || /\b(?:pasos|steps|peso|me pese|weigh|weight)\b/.test(text)) && habitDateIssue(text, today))
    return batchQuestion('date', language);
  if (uncertainAmounts(text.replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}:\d{2}\b/g, ' '))) return batchQuestion('uncertain', language);
  if (stepIncrement(text)) return batchQuestion('steps', language);
  if (water && absoluteWater(text)) return batchQuestion('waterTotal', language);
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
  // Legacy captions can describe the resulting state without using a
  // save verb. Do not relabel a negative statement or a historical fact.
  const positive = affirmative.replace(/\b(?:no|not|never|don't|doesn't)\b[^.!?\n]*/g, '');
  if (/\b(?:ya (?:figuran?|aparecen?|constan?)|(?:quedo|quedaron|fue|fueron) (?:ya )?incorporad[oa]s?)\b/.test(positive)
      || /\b(?:now|already) (?:appear|appears|show up|shows up|in|part of|on)\b.{0,48}\b(?:log|diary|records?|journal|tracker)\b/.test(positive)
      // Result-state assertions are also unsafe outside a recognized log
      // request. Directions to open the journal remain ordinary advice.
      || /\b(?:registro|datos?|pasos?|medicion|entrenamiento|comida)\b.{0,32}\bya (?:forman? parte|estan?|se encuentran?) (?:de|en) (?:tu |el )?(?:diario|historial|registro)\b/.test(positive)
      || /\b(?:entry|steps|data|measurement|workout|meal)\b.{0,32}\b(?:is|are|goes) (?:(?:safely|now|already|successfully) )?(?:in|on) (?:your |the )?(?:books|log|diary|journal|tracker)\b/.test(positive)) return true;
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
