export const foldRecordText = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
  .replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

/** A conversational reply alone cannot authorize a direct record write. */
export function withholdsRecordConsent(text: string): boolean {
  const normalized = foldRecordText(text).replace(/^[¿¡\s]+/, '');
  return /^(?:si|dale|de acuerdo|claro|confirmo|ok(?:ay)?|yes|yep|yeah|sure|go ahead|do it|confirm(?: it)?|no(?: thanks)?)(?:\s*,?\s*(?:please|por favor))?[\s!.,?]*$/.test(normalized)
    || /^(?:ya (?:lo |la )?(?:registre|cargue|anote|guardaste|registraste)|did (?:i|you) (?:already )?(?:log|save|record)|(?:have (?:i|you)) (?:already )?(?:logged|saved|recorded))\b/.test(normalized)
    || /\b(?:what if|suppose|hypothetically|if i|should i|what would|que (?:pasaria|pasa) si|y si|hipoteticamente|si (?:yo )?(?:comiera|entrenara|registrara|tomara|pesara|caminara))\b/.test(normalized)
    || /\b(?:(?:do not|don't|never)(?: want (?:you )?to)? (?:log|record|save|add|update|register|write|store)|no (?:(?:quiero|deseo|necesito) (?:que )?)?(?:(?:lo|la|los|las|me) )*(?:registr|anot|guard|cargu?|sum|agregu?|actualiz|actualic)(?:es|as|ar|arlo|arla)|sin (?:registrar|guardar|cargar|anotar)(?:lo|la)?|solo (?:te )?(?:cuento|comento)|just (?:mentioning|telling)|for (?:your )?information only)\b/.test(normalized);
}
