export const foldRecordText = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
  .replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

/** A conversational reply alone cannot authorize a direct record write. */
export function withholdsRecordConsent(text: string): boolean {
  const normalized = foldRecordText(text).replace(/^[¿¡\s]+/, '');
  const priorReceipt = /\b(?:ya (?:(?:lo|la|los|las) )?(?:tengo |tenia |he )?(?:registr|anot|carg|guard|sum|agreg)(?:e|ue|ad[oa]s?)|already (?:logged|recorded|added|saved|entered))\b/;
  if (priorReceipt.test(normalized)) return true;
  if (/\b(?:no (?:tome|bebi|comi|almorce|cene|entrene|hice|corri|camine|pese|me pese|fueron|fue)|(?:did not|didn't|never) (?:have|do|eat|drink|weigh|play|run|walk|exercise|train)|(?:si (?:yo )?|if i )(?:tomo|peso|hago|camino|como|entreno|log|weigh|drink)|no (?:quiero que |me )?(?:registres|anotes|guardes|cargues|sumes|agregues|actualices)|(?:no|sin) (?:guardar|anotar|sumar|agregar|cargar|registrar))\b/.test(normalized)) return true;
  return /^(?:si|dale|de acuerdo|claro|confirmo|ok(?:ay)?|yes|yep|yeah|sure|go ahead|do it|confirm(?: it)?|no(?: thanks)?)(?:\s*,?\s*(?:please|por favor))?[\s!.,?]*$/.test(normalized)
    || /^(?:ya (?:lo |la )?(?:registre|cargue|anote|guardaste|registraste)|did (?:i|you) (?:already )?(?:log|save|record)|(?:have (?:i|you)) (?:already )?(?:logged|saved|recorded))\b/.test(normalized)
    || /\b(?:what if|suppose|hypothetically|if i|should i|what would|que (?:pasaria|pasa) si|y si|hipoteticamente|si (?:yo )?(?:comiera|comiese|entrenara|registrara|anotara|guardara|tomara|pesara|caminara|registro|anoto|agrego))\b/.test(normalized)
    || /\b(?:(?:do not|don't|never)(?: want (?:you )?to)? (?:log|record|save|add|update|register|write|store)|no (?:(?:quiero|deseo|necesito) (?:que )?)?(?:(?:lo|la|los|las|me) )*(?:registr|anot|guard|cargu?|sum|agregu?|actualiz|actualic)(?:es|as|ar|arlo|arla)|sin (?:registrar|guardar|cargar|anotar)(?:lo|la)?|solo (?:te )?(?:cuento|comento)|just (?:mentioning|telling)|for (?:your )?information only)\b/.test(normalized);
}

// Ambiguity belongs to the entire turn. An alternative can span two units,
// two clauses, or two different action types.
export function uncertainAmounts(text: string, resolvedCorrection = false): boolean {
  if (!/\d|\b(?:medio|un|dos|tres|half|one|two|three)\b/.test(text)) return false;
  // The “o” of English shorthand does not offer a choice of amounts.
  text = text.replace(/\bw\/o(?=\s|\d)/g,'without ');
  // Mask standalone fractional servings, preserving alternatives such as
  // 250/500 ml. Fractions in habits will still need exact quantity support.
  text = text.replace(/\b[1-3]\/[2348] (?=(?:cups?|tazas?|porciones?|porcion|servings?|platos?|pieces?|rebanadas?)\b)/g, ' ');
  if (/\d.*\bno\b.*\d/.test(text)) return true;
  return /\b(?:o|u|or|either|quizas?|tal vez|no se si|no recuerdo|creo|calculo|estimo|habre|puede que|may have|might have|aprox|aproximadamente|mas o menos|maybe|perhaps|not sure|around|about|roughly|i think|possibly)\b/.test(text)
    || /\b(?:entre|between)\b.{0,48}\b(?:y|and)\b/.test(text)
    || /\d\s*(?:ml|kg|l|min|pasos|steps)?\s*(?:[–—/-]|a|to)\s*\d/.test(text)
    || !resolvedCorrection && /\d.*\b(?:perdon|quise decir|me equivoque|en realidad|mejor dicho|en vez de|actually|sorry|i meant|instead of|rather)\b.*\d/.test(text);
}

export function differentSubject(text: string): boolean {
  if (/\b(?:hizo|bebio|camino|consumio|comio|tomo) \d/.test(text) &&
      !/^(?:hoy |recien |ahora )?(?:camino|tomo) \d/.test(text)) return true;
  return /\b(?:(?:mi|su|my|our) (?:herman[oa]|abuel[oa]|prim[oa]|ti[oa]|companero|companera|grandmother|grandfather|grandma|grandpa|cousin|mama|papa|madre|padre|hij[oa]|amig[oa]|pareja|espos[ao]|brother|sister|mom|dad|mother|father|son|daughter|friend|partner|wife|husband)|(?:he|she|they) (?:drank|ate|did|walked|weighs?|had|ran)|(?:ella|el|ellos) (?:tomo|comio|hizo|camino|pesa|pesan))\b/.test(text);
}

export function nonMeasurement(text: string): boolean {
  return /\b(?:objetivos?|metas?|targets?|goals?|me falta\w*|me quedan?|por tomar|por beber|estoy pensando|puedo tomar|recomendaron|tendria que|necesito (?:beber|tomar)|restante\w*|faltan|pendiente\w*|remaining|left to|need to|still need|quiero (?:tomar|pesar|caminar|llegar)|deberia|tengo que|voy a (?:tomar|hacer|caminar)|planeo|i plan|i will|i want to (?:drink|weigh|walk)|cuant\w*|how (?:many|much)|did i|have i)\b/.test(text)
    || /[¿?]/.test(text) && !/\b(?:podes|podrias|me anotas|me registras|can you|could you|please)\b/.test(text);
}
