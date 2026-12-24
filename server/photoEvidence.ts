function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
}

// A free-text estimate also needs evidence, even if the model supplied no actions.
export function quantifiesMeal(reply: string): boolean {
  if (typeof reply !== 'string') return false;
  const text = normalize(reply);
  return /\d\s*(?:k?cal(?:s|orias?|ories?)?|kilocalorias?|kg|g|gramos?|grams?|ml)\b/.test(text)
    || /\b(?:k?cal(?:s|orias?|ories?)?|kilocalorias?|g|gramos?|grams?|proteins?|proteinas?|fat|grasas?|carbs?|carbohidratos?|carbohydrates?)\b(?: (?:totales?|total|estimad[ao]s?|estimated|aprox|approx|about|de|of))?[.:=~≈\s-]*\d/.test(text);
}

// Scope exclusions to each amount: "I weigh 74 kg, I ate 200 g" still has a serving.
function unrelatedAmount(before: string, amount: string, after: string): boolean {
  if (/[-−]\s*$/.test(before)) return true;
  const clause = before.split(/[.,;!?]|\b(?:pero|sino|but|instead)\b/).at(-1) ?? '';
  if (/\b(?:no|not|never|nunca|ni|didn't|wasn't|weren't|don't know|unsure|uncertain)\b/.test(clause)) return true;
  if (/kg$/.test(amount) && /\b(?:peso|me pese|pesaba|weigh|weighed|my weight)\b/.test(clause)) return true;
  if (/\b(?:por|cada|per)\s*$/.test(clause)) return true;
  if (/\b(?:frasco|envase|paquete|etiqueta|rotulo|label|package|jar) (?:dice|indica|declara|says|lists|shows)\b/.test(clause)) return true;
  return /^\s*(?:(?:de|of) )?(?:proteinas?|proteins?|grasas?|fat|carbs?|carbohidratos?|carbohydrates?|por porcion|per serving)\b/.test(after);
}

// A time, calorie count or model-generated serving is not a user amount.
function suppliedAmount(userText: string): boolean {
  const text = normalize(userText);
  const amount = /\b(?<!\d[.,])(?:(\d+(?:[.,]\d+)?)\s*(?:kg|g|ml|l|gramos?|grams?)|(?:(\d+)|una?|one|dos|two|media|half)\s+(?:porcion(?:es)?|milanesas?|bananas?|manzanas?|apples?|empanadas?|portions?|platos?|plates?|tazas?|cups?|huevos?|eggs?|unidades?|pieces?|slices?))\b/g;
  for (const match of text.matchAll(amount)) {
    const value = Number((match[1] ?? match[2] ?? '1').replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) continue;
    const i = match.index;
    if (!unrelatedAmount(text.slice(0, i), match[0], text.slice(i + match[0].length))) return true;
  }
  return false;
}

function contradictsVisibility(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const text = normalize(value).replace(/\b(?:not cropped|no (?:esta |fue )?recortad[oa]s?)\b/g, '');
  return /\b(?:sin|no hay|falta|no se (?:ve|aprecia|puede ver|alcanza a ver)) (?:una? |la |el )?(?:escala|referencia de (?:escala|tamano)|porcion|plato)\b/.test(text)
    || /\b(?:recortad[oa]s?|estandar|porcion incompleta|(?:plato|porcion|escala) no (?:es |esta )?(?:completamente )?visible)\b/.test(text)
    || /\b(?:no|without|missing|cannot see|can't see) (?:a |the |any )?(?:scale|size reference|reference for scale|(?:full|entire) (?:plate|portion))\b/.test(text)
    || /\b(?:cropped|standard (?:portion|serving)|cannot tell|can't tell|(?:not|isn't) (?:fully )?visible|partially visible)\b/.test(text);
}

// Shared gate for estimates and Coach proposals. It never authorizes a write.
// In chat only, older envelopes can omit the marker when the user supplied the amount.
export function hasPhotoQuantity(result: Record<string, unknown>, userText: string, mode: 'chat' | 'estimate'): boolean {
  const evidence = result.quantityEvidence;
  if (evidence === 'supplied' || (mode === 'chat' && evidence === undefined)) return suppliedAmount(userText);
  if (evidence !== 'visible') return false;
  if ([result.reply, result.description, result.assumptions].some(contradictsVisibility)) return false;
  if (Array.isArray(result.assumptions) && result.assumptions.some(contradictsVisibility)) return false;
  return !Array.isArray(result.actions) || !result.actions.some(action =>
    contradictsVisibility(action?.payload?.details) || contradictsVisibility(action?.payload?.name));
}
