import { foldRecordText } from '../src/utils/coachRecordIntent.ts';

// The provider observes the pixels. The server checks the scope of that observation
// and its consistency with every claim that might reach a user.
const allowed = new Set(['foodIdentified', 'wholePortion', 'scale', 'reference', 'confidence']);
function observation(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  if (Object.keys(row).some(k => !allowed.has(k)) || row.foodIdentified !== true
      || row.wholePortion !== true || row.confidence !== 'sufficient'
      || (row.scale !== 'known_reference' && row.scale !== 'countable')) return null;
  const reference = row.reference;
  if (reference !== undefined && (typeof reference !== 'string' || reference.length > 160)) return null;
  return { scale: row.scale, reference: typeof reference === 'string' ? reference.trim() : '' };
}

const dish = /\b(?:porcion(?:es)?|racion|platos?|bol|tazon|comida|alimento|contenido|portion|serving|plate|dish|bowl|food|meal|contents)\b/;
const whole = /\b(?:enter[oa]|complet[oa]|por completo|totalidad|integra|todo el|toda la|entire|whole|full|fully|completely|all of)\b/;
const utensil = /\b(?:cucharas?|cucharitas?|tenedor|cubierto|(?:table|tea)?spoons?|fork|utensil)\b/;
const scale = /\b(?:escala|referencias?|tamano|proporcion|medida|balanza|scale|references?|size|ruler|measurement)\b/;
const amount = /\b(?:cantidad|peso|volumen|cuant[oa]s?|cuantificar|gramos?|gramaje|quantity|amount|volume|weight|grams?|how much|how (?:large|big)|estimate|estimar)\b/;
const framed = /\b(?:visible|ven?|veo|aprecia|muestra|distingue|foto|imagen|encuadre|see|shows?|photo|image|frame|view)\b/;
const known = /\b(?:estandar|conocid[ao]|reconocible|identificable|normal|convencional|standard|known|recogni[sz]able|identifiable|regular|cm|mm)\b/;
const missing = /\b(?:carece|faltan?|ausencia|ausente|missing|lacks?|no|not|never|cannot|can't|couldn't|isn't|aren't|doesn't|don't|hasn't|unable|imposible|impossible|dificil|hard to|difficult to)\b/;
const unreliable = /\b(?:invisible|irreconocible|desconocid[ao]|inciert[ao]|indeterminad[ao]|borros[ao]|desenfocad[ao]|dudos[ao]|insuficiente|ilegible|inservible|poco (?:clar[oa]|fiable|visible)|unrecogni[sz]able|blur(?:ry|red)?|unknown|uncertain|unclear|unreliable|unusable|ambiguous|unidentified|unidentifiable|insufficient|indistinct|out of focus|fuera de foco)\b/;
const cropped = /\b(?:recortad[oa]s?|cropped|cut off|out of frame|fuera de (?:cuadro|encuadre))\b/;
const partial = /\b(?:parcial(?:mente)?|incomplet[ao]|ocult[ao]|tapad[ao]|part(?:ial(?:ly)?)?|incomplete|obscured|hidden|occluded)\b/;
const fragment = /\b(?:parte|mitad|fraccion|half|fraction|section)\b/;
const guessed = /\b(?:estandar|tipic[oa]|habitual|supuesta|standard|typical|assumed|average)\b/;

function normalize(s: string) {
  return foldRecordText(s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`\u200b-\u200d]/g, '').replace(/&(?:nbsp|thinsp|#160);/gi, ' '))
    .replace(/\b(?:not cropped|no (?:esta |fue )?recortad[oa]s?|sin recortar|uncropped)\b/g, '');
}

// Separate ingredient exclusions ("sin leche", "without sugar") from missing
// evidence ("sin escala"). A negative clause cannot lend certainty to another one.
function contradicts(clause: string) {
  if (cropped.test(clause) || /\b(?:cannot tell|can't tell)\b/.test(clause)) return true;
  const target = dish.test(clause);
  const reference = scale.test(clause) || utensil.test(clause);
  const relevant = target || reference || amount.test(clause) || framed.test(clause);
  if (!relevant) return false;
  if (unreliable.test(clause) || partial.test(clause)) return true;
  if (fragment.test(clause) && (framed.test(clause) || target && !whole.test(clause))) return true;
  if (target && guessed.test(clause) && !reference && !framed.test(clause)) return true;
  const scoped = clause.replace(/\b(?:sin|without|no hay|there (?:is|are) no)\s+.*?(?=\s+(?:junto|con|en|with|on|in|beside|ocupa|fills|covers|se ve|se observa|se muestra|is visible)\b|$)/g,
    phrase => scale.test(phrase) || utensil.test(phrase) || amount.test(phrase)
      || dish.test(phrase) || framed.test(phrase) ? ' missing ' : ' ');
  return missing.test(scoped);
}

// Distinguish portion mass from nutrient grams. A reference in an image supports
// an approximation at most. Human-supplied measurements are checked separately.
const nutrient = /\b(?:protein(?:as?|s)?|grasas?|fats?|carbohidratos?|carbohydrates?|carbs?|fibra|fiber|azucar(?:es)?|sugars?)\b/;
const measurement = /\d+(?:[.,]\d+)?\s*(?:k?g|grs?|(?:kilo)?gram(?:os?|s)?|ml|mililitros?|milliliters?|oz|onzas?|ounces?)\b/g;
const exact = /\b(?:exact\w*|precis\w*|verified|confirmad[ao]|verificad[ao])\b/;
const estimated = /[≈~]|\b(?:aprox\w*|estim\w*|alrededor|unos|unas|cerca|approximat\w*|approx|about|around|roughly|rough|circa)\b/;
function overstatesPrecision(sentence: string) {
  if (exact.test(sentence) && /\b(?:peso|weight|gramos?|grams?|mililitros?|milliliters?)\b/.test(sentence)) return true;
  for (const match of sentence.matchAll(measurement)) {
    const head = sentence.slice(0, match.index).replace(/[:=\s]+$/, '');
    const tail = sentence.slice(match.index + match[0].length).replace(/^\s*(?:(?:de|of) )?/, '');
    if (nutrient.test(head.split(' ').at(-1) ?? '') || nutrient.test(tail.split(' ')[0])) continue;
    if (exact.test(sentence) || !estimated.test(sentence)) return true;
  }
  return false;
}

export function visualPortionSufficient(fields: readonly string[], evidence: unknown): boolean {
  const data = observation(evidence);
  if (evidence !== undefined && !data) return false;
  if (data?.reference) {
    const ref = normalize(data.reference);
    if (!/[a-z]/.test(ref) || unreliable.test(ref) || missing.test(ref)
        || /^(?:none|nada|desconocida|n\/a|sin referencia)$/.test(ref)) return false;
  }
  const sentences = [...fields, data?.reference ?? ''].map(normalize)
    .flatMap(s => s.split(/[!?;]|\.(?!\d)/));
  let entire = !!data, instrument = false, identified = false;
  for (const sentence of sentences) {
    if (sentence.split(/,(?!\d)|\b(?:but|pero|and|y)\b/).some(contradicts)) return false;
    if (overstatesPrecision(sentence)) return false;
    if (dish.test(sentence) && whole.test(sentence) ||
        /\b(?:veo tod[oa]s? (?:l[oa]s?|el)|(?:i can )?see all (?:the|of the)) \w+/.test(sentence)) entire = true;
    if (utensil.test(sentence)) {
      if (unreliable.test(sentence)) return false;
      instrument = true;
      if (known.test(sentence) || scale.test(sentence)) identified = true;
    }
  }
  if (data?.scale === 'known_reference' && !data.reference && !identified) return false;
  // Legacy visible responses can omit the structured observation. Any explicit
  // reliance on a utensil still requires a complete view and a usable reference.
  return !instrument || (entire && (identified || data?.scale === 'known_reference'));
}
