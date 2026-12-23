import { coach } from '../i18n/coach.ts';
import type { Language } from '../i18n/language.ts';

type ProposalKind = 'record' | 'goal' | 'goals' | 'none';

// Secondary protection for unstructured replies and old conversations. Fold
// the accents first: JS \b alone is not a word boundary after an accented é.
export function claimsWrite(reply: string): boolean {
  const text = reply.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[’‘]/g, "'").replace(/[*_~\u200b-\u200d]/g, '').replace(/\s+/g, ' ').trim();
  const affirmative = text
    .replace(/\b(?:nothing|no (?:medical )?(?:records?|details|changes|data|entries|logs?)) (?:was|were|has been|have been) (?:saved|logged|recorded|changed|deleted)\b/g, '')
    .replace(/\bno (?:(?:lo|la|te|se|he) )*(?:guarde|registre|anote|cargue|actualice|modifique|elimine|cancele|borre|agregue|sume)\b/g, '');
  return /^(?:listo|hecho|done|all set)[.! ]*$/.test(affirmative)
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
