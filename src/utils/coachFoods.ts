import { foldRecordText } from './coachRecordIntent.ts';

// Recognize explicit amounts and common food names only as negative evidence:
// if a known item disappeared, never display a partial meal for confirmation.
const foodNames = /\b(?:huevos?|tostadas?|milanesas?|pure|empanadas?|cafe|medialunas?|bananas?|manzanas?|nueces|mates?|vacio|aceite|alfajor|pan|licuado|leche|ensalada|tomate|peras?|galletitas?|galletas?|pears?|cookies?|biscuits?|eggs?|toast|coffee|apples?|milk|bread|salad)\b/g;
export function foods(text: string) {
  return (foldRecordText(text).match(foodNames) ?? []).map(word => word.replace(/s$/, ''));
}

export function mentionsFood(text:string) {
  return foods(text).length>0 || /\b(?:arroz|rice|pollo|chicken|sandwich)\b/.test(foldRecordText(text));
}
