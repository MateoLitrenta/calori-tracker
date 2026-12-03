/** A conversational reply alone cannot authorize a direct record write. */
export function withholdsRecordConsent(text: string): boolean {
  const normalized = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'").trim();
  return /^(?:[¡¿]\s*)?(?:si|dale|de acuerdo|claro|confirmo|ok(?:ay)?|yes|yep|yeah|sure|go ahead|do it|confirm(?: it)?|no(?: thanks)?)(?:\s*,?\s*(?:please|por favor))?[\s!.,?]*$/.test(normalized)
    || /^(?:what if|suppose|hypothetically|if i|should i|what would|que (?:pasaria|pasa) si|si (?:yo )?(?:comiera|entrenara|registrara))\b/.test(normalized)
    || /\b(?:(?:do not|don't|never) (?:log|record|save|add)|no (?:lo |la |me )?(?:registres|anotes|guardes|cargues))\b/.test(normalized);
}
