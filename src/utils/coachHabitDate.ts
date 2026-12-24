import { coachDates } from './coachDates.ts';
import { englishOtherDate } from './coachEnglishQueries.ts';

const weekdays = ['domingo', 'sunday', 'lunes', 'monday', 'martes', 'tuesday', 'miercoles', 'wednesday',
  'jueves', 'thursday', 'viernes', 'friday', 'sabado', 'saturday'];
const weekdayPattern = new RegExp('\\b(last )?(' + weekdays.join('|') + ')( pasado)?\\b', 'g');
const dayCounts: Record<string, number> = { un: 1, a: 1, one: 1, dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4,
  cinco: 5, five: 5, seis: 6, six: 6, siete: 7, seven: 7 };

// History can resolve intervals. A single write cannot choose a day within
// them. Also ask about locale-dependent numeric dates instead of guessing.
const unresolvedDate = [
  /\b(?:manana|maniana|que viene|otr[ao] (?:dia|fecha|noche|manana)|ese dia|esa noche|noche anterior|al dia siguiente|siguiente dia|dia despues|dentro de|anteanoche|antes de anoche|the other (?:day|night)|that day|that night|next day|following day)\b/,
  /\b(?:dias|semanas?|finde|mes(?:es)?|anos?|days|weeks?|weekends?|months?|years?|sabados|domingos|(?:mon|tues|wednes|thurs|fri|satur|sun)days)\b/,
  /\b(?:enero|febrero|marzo|abril|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre)\b/,
  /\b\d{1,2}\s*(?:ene|jan|feb|mar|abr|apr|may|jun|jul|ago|aug|sep|oct|nov|dic|dec)\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\.? \d{1,2}\b/,
  /\b(?:en|durante|\d{1,2} de) mayo\b|\bmayo (?:de )?\d/,
  /(?:^|\b(?:el|on|last|next) )(?:lun|mar|mie|jue|vie|sab|dom|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\b(?!-)/,
  /\b(?:dia \d{1,2}|on (?:the )?\d{1,2}(?:st|nd|rd|th)|(?:el|del) \d{1,2}(?:\.\d{1,2})?(?![.,]\d))\b/,
  /\b(?:en|durante|in|from|del?|of|desde) (?:19|20)\d{2}\b(?! *(?:pasos|steps|ml|kcal|calorias|calories)\b)/,
  /^(?:19|20)\d{2}(?:[:,;]| (?:tome|me pese|hice|i ))/,
  /\b\d{1,4}\s*[-/]\s*\d{1,2}\b|\b\d{1,2}\.\d{1,2}\.\d{2,4}\b/,
];

// The app resolves the user's civil day before sending the request. Use
// the same UTC-noon calendar as historyPlan without granting its read scope.
function dayMismatch(text: string, target: string, today: string, habit: boolean, copying = false): boolean {
  let statedDay = /\b(?:hoy|today|esta manana|esta madrugada|this morning)\b/.test(text);
  if (statedDay && target !== today) return true;

  // Consume exact references before testing for unresolved dates. Every
  // reference must agree, even if the model only returned one of two actions.
  let mismatch = false;
  let weekdaySeen = false;
  const expected = (day: string) => {
    statedDay = true;
    if (!day || day !== target) mismatch = true;
    return ' ';
  };
  const offset = (days: number) => today && Number.isSafeInteger(days) && days >= 0 && days <= 366 * 9999
    ? coachDates(today, 1, days)[0] : '';
  const dayOfWeek = new Date(today + 'T12:00Z').getUTCDay();
  const remaining = text
    .replace(/\b(?:esta|por la|a la|de la|en la) manana\b/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, expected)
    .replace(/\b(?:anteayer|antier|antes ?de ?ayer|anteanoche|antes de anoche|(?:the )?day before yesterday)\b/g, () => expected(offset(2)))
    .replace(/\b(?:ayer|anoche|yesterday|last night)\b/g, () => expected(offset(1)))
    .replace(/\b(?:hace (\d+|[a-z]+) dias?|(\d+|[a-z]+) days? ago)\b/g, (_, es, en) =>
      expected(offset(dayCounts[es ?? en] ?? Number(es ?? en))))
    .replace(weekdayPattern, (_, last, name, pasado) => {
      weekdaySeen = true;
      const diff = (dayOfWeek + 7 - Math.floor(weekdays.indexOf(name) / 2)) % 7;
      // A bare weekday matching today could refer to the previous week.
      if (!diff && !statedDay && !last && !pasado) return expected('');
      return expected(offset(diff || (last || pasado ? 7 : 0)));
    });

  if (mismatch || (copying && !statedDay && target !== today)) return true;
  if (!statedDay && /\b(?:medianoche|media noche|madrugada|midnight)\b/.test(remaining)) return true;
  // Only mask unambiguous quantities. For example, 2025 can be a step
  // count and 1/2 cup should not become a February date.
  const cues = remaining
    .replace(/\bpasos(?: de hoy)? en \d{4}\b/g, ' ')
    .replace(/\b\d\/\d (?=(?:tazas?|cups?|vasos?|litros?|kg|porcion|serving)\b)/g, ' ');
  if (englishOtherDate(cues) || unresolvedDate.some(pattern => pattern.test(cues))) return true;
  // Removing a weekday leaves its qualifier. "Next Monday" must never
  // become last Monday; qualifiers for copied portions are not dates.
  if (weekdaySeen && /\b(?:proxim[oa]|next|every|cada|last|anterior|pasad[oa]|previous|desde|since)\b/.test(remaining)) return true;
  return habit && /\b(?:hace|cada dia|para despues|luego de medianoche|at midnight|desde|since)\b/.test(remaining);
}

/** Input has already passed through foldRecordText. */
export function habitDateIssue(text: string, today?: string): boolean {
  return dayMismatch(text, today ?? '', today ?? '', true);
}

/** A date attached to the source of a copied dish or workout is not the
 * target of the new proposal. This check applies only to the initial proposal. */
export function entryDateMismatch(text: string, date: string, today: string): boolean {
  const template = '(?:repeti(?:r)?|repite|mism[oa]|otra porcion|nueva porcion|repeat|same|another (?:portion|serving)|copy)';
  const sourceDay = '(?:ayer|anoche|anteayer|yesterday|last night|\\d{4}-\\d{2}-\\d{2}|' + weekdays.join('|') + ')';
  const source = new RegExp('(\\b' + template + '\\b[^,.!?]{0,60}?)\\b(?:del?|que|as|from|of) (?:el |comi |hice )?' + sourceDay + '\\b', 'g');
  const target = text.replace(source, '$1 ').replace(/\b(?:repeat|copy) yesterday's\b/g, ' ');
  return dayMismatch(target, date, today, false, target !== text);
}
