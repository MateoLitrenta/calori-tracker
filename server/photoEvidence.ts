import { containsServing, portionText, reviewPortions } from '../src/utils/mealPortions.ts';
import { visualPortionSufficient } from './visualPortion.ts';

const nutrient = /\b(?:(?:kilo|k)?cal(?:s|orias?|ories|ory|oric[ao]s?)?|kj|kilojoules?|proteins?|proteinas?|fats?|grasas?|carbs?|carbohidratos?|carbohydrates?|macros?|fibra|fiber|azucares?|sugar)\b/;
const quantityTerm = /\b(?:cantidad|porcion|peso|pesa|gramos?|amount|portion|serving|weighs?|weight|grams?)\b/;

// Units can come before the value, across a table cell or separated by a
// qualifier. Times and counts of ingredients alone are not nutrition estimates.
export function quantifiesMeal(reply: string): boolean {
  if (typeof reply !== 'string') return false;
  const text = portionText(reply).replace(/\b\d{1,2}:\d{2}\b/g, '');
  if (containsServing(text)) return true;
  return /\d|\b(?:cien|ciento|doscientos|trescientos|hundred|mil|thousand)\b/.test(text)
    && (nutrient.test(text.replace(/(\d)(?=[a-z])/g, '$1 ')) || quantityTerm.test(text));
}

const string = (value: unknown) => typeof value === 'string' ? value : '';

// Compare each proposed meal independently, then cross-check the public text.
// A measurement from the model can contradict evidence but cannot supply it.
function mealClaims(result: Record<string, unknown>, mode: 'chat' | 'estimate') {
  const actions = Array.isArray(result.actions) ? result.actions : [];
  const targets = mode === 'estimate' && string(result.description)
    ? [{name:string(result.description).slice(0,200),details:'',nutrition:result}]
    : actions.filter(a => a?.type === 'add_meal').map(a =>
      ({name:string(a.payload?.name),details:string(a.payload?.details),nutrition:a.payload}));
  const annotations = [string(result.reply), string(result.assumptions),
    ...(Array.isArray(result.assumptions) ? result.assumptions.map(string) : [])];
  return {targets,annotations};
}

export function hasPhotoQuantity(result: Record<string, unknown>, userText: string, mode: 'chat' | 'estimate'): boolean {
  const evidence = result.quantityEvidence;
  if (evidence !== 'supplied' && evidence !== 'visible' && !(mode === 'chat' && evidence === undefined)) return false;
  const {targets,annotations} = mealClaims(result,mode);
  const review = reviewPortions(userText,targets,annotations);
  if (review.status !== 'absent') return review.status === 'supported';
  return evidence === 'visible' && visualPortionSufficient(
    [userText, ...annotations, ...targets.flatMap(t => [t.name,t.details])], result.visualEvidence);
}

// Text-only estimates may still use customary servings. Do not silently
// replace an explicit portion, even when the model omits the evidence flag.
export function contradictoryPortion(result: Record<string, unknown>, text: string, mode: 'chat' | 'estimate'): boolean {
  const {targets,annotations} = mealClaims(result,mode);
  if (!targets.length) return false;
  const review = reviewPortions(text,targets,annotations);
  return review.status === 'conflict' || review.status === 'unresolved';
}
