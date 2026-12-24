import { foldRecordText } from './coachRecordIntent.ts';

// Recognize explicit amounts and common food names only as negative evidence:
// if a known item disappeared, never display a partial meal for confirmation.
const foodNames = /\b(?:huevos?|tostadas?|milanesas?|pure|empanadas?|cafe|medialunas?|bananas?|manzanas?|nueces|mates?|vacio|aceite|alfajor|pan|licuado|leche|ensalada|tomate|peras?|galletitas?|galletas?|pears?|cookies?|biscuits?|eggs?|toast|coffee|apples?|milk|bread|salad)\b/g;
export function foods(text: string) {
  return (foldRecordText(text).match(foodNames) ?? []).map(word => word.replace(/s$/, ''));
}

// A volume is a dimension, not a record type. Share this distinction
// between context tracking, meal checks and hydration validation.
export function liquidFood(text:string) {
  return /\b(?:caldos?|broths?|sopas?|soups?|leche|milk|jugos?|juice|zumo|cafe|coffee|cerveza|beer|soda|vino|wine|gaseosa|te helado|yogur|yogurt|aceite|oil|licuados?|smoothies?|batidos?|shakes?|limonada|lemonade)\b/.test(text);
}

export function mentionsFood(text:string) {
  return foods(text).length>0 || liquidFood(foldRecordText(text)) || /\b(?:arroz|rice|pollo|chicken|sandwich)\b/.test(foldRecordText(text));
}
