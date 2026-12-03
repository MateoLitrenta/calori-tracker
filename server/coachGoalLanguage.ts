import { classifyGoalActivity, type WorkoutGoalActivity } from '../src/utils/workoutCategories.ts';

const monthNames = {
  january: 'enero', february: 'febrero', march: 'marzo', april: 'abril', may: 'mayo', june: 'junio',
  july: 'julio', august: 'agosto', september: 'septiembre', october: 'octubre', november: 'noviembre', december: 'diciembre',
} as const;
const englishMonths = Object.keys(monthNames).join('|');
const englishCounts: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17',
  eighteen: '18', nineteen: '19', twenty: '20', 'twenty-one': '21', 'twenty-two': '22', 'twenty-three': '23',
  'twenty-four': '24', 'twenty-five': '25', 'twenty-six': '26', 'twenty-seven': '27', 'twenty-eight': '28',
  'twenty-nine': '29', thirty: '30', 'thirty-one': '31',
};
const englishCount = new RegExp(`\\b(?:${Object.keys(englishCounts).sort((a, b) => b.length - a.length).join('|')})\\b`, 'g');
const namedRange = new RegExp(`\\b(?:from )?(${englishMonths}) (\\d{1,2})(?:,? (\\d{4}))? (?:through|to) (?:(${englishMonths}) )?(\\d{1,2})(?:,? (\\d{4}))?\\b`, 'g');
const namedMonth = new RegExp(`\\b(${englishMonths})(?: (\\d{4}))?\\b`, 'g');

export function foldGoalText(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
}

export function nonCommittingGoalText(text: string) {
  return /["“”«»]|(?:^|\s)'|\b(?:no|nunca|tampoco|si|quizas|tal vez|o|pero|supongamos|hipoteticamente|not|never|maybe|perhaps|or|if|unless|whether|but|except|hypothetically|suppose|pretend|imagine)\b/.test(text)
    || /\b(?:sin (?:guardar|registrar|aceptar)|without (?:saving|logging|confirming|accepting)|rather than|instead of|what about|what would happen|\w+n['’]t)\b/.test(text);
}

// Convert recognized goal phrases to the same vocabulary consumed by the goal
// rules. Unknown words remain, so a partial match cannot silently drop a restriction.
export function canonicalEnglishGoalText(text: string) {
  return text
    .replace(/\b(\d{1,3}(?:,\d{3})+) (?=steps?\b)/g, (_, n: string) => `${n.replaceAll(',', '.')} `)
    .replace(/\b(twenty|thirty) (one|two|three|four|five|six|seven|eight|nine)\b/g, '$1-$2')
    .replace(englishCount, word => englishCounts[word])
    .replace(namedRange, (_, first: keyof typeof monthNames, firstDay: string, firstYear: string | undefined,
      last: keyof typeof monthNames | undefined, lastDay: string, lastYear: string | undefined) =>
      `del ${firstDay} de ${monthNames[first]}${firstYear ? ' de ' + firstYear : ''} al ${lastDay} de ${monthNames[last ?? first]}${lastYear ? ' de ' + lastYear : ''}`)
    .replace(/\b(?:from )?(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?) (?:through|to) (\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/g, 'del $1 al $2')
    .replace(/\b(?:by|before|until) (?:the )?end of (?:this|the) month\b|\b(?:for )?the rest of (?:this|the) month\b/g, 'hasta fin de mes')
    .replace(/\b(?:the )?next (\d{1,3}) days?\b/g, 'proximos $1 dias')
    .replace(/\bthis week\b/g, 'esta semana').replace(/\bthis month\b/g, 'este mes').replace(/\bnext month\b/g, 'proximo mes')
    .replace(namedMonth, (_, name: keyof typeof monthNames, year: string | undefined) => monthNames[name] + (year ? ' de ' + year : ''))
    .replace(/^(?:sorry,? )?(?:actually,? )?(?:i meant|make that) |^(?:sorry,? )?actually,? /, 'quise decir ')
    .replace(/^i (?:want|prefer|choose|accept) (?:a )?(?:monthly )?total of /, 'prefiero un objetivo total de ')
    .replace(/^i (?:want|prefer|choose|accept) (?:the|a) weekly (?:option|goal)$/, 'prefiero la opcion semanal')
    .replace(/^(?:i want to save (?:my|the) goal|save my goal|can you save my goal)$/, 'guardar mi objetivo')
    .replace(/^(?:please,? )?(?:i (?:want|need|would like|plan) to|i'd like to|i want|i need|i would like|i'd like) /, 'quiero ')
    .replace(/^(?:my (?:personal )?(?:goal|target) (?:is|would be)(?: to)?) /, 'mi objetivo es ')
    .replace(/\b(?:set|create|establish|define) (?:a |my )?(?:new )?(?:goal|target) (?:of|to|for)\b/g, 'establecer un objetivo de')
    .replace(/\ba new (?:goal|target)\b/g, 'un nuevo objetivo')
    .replace(/\ba (?:goal|target) (?:of|to|for)\b/g, 'un objetivo de')
    .replace(/\b(\d{1,3}) (?:independent |new )?goals?(?=[:,]|$)/g, '$1 objetivos')
    .replace(/\b(?:set|create|establish|define) (?=\d{1,3} objetivos\b)/g, 'crear ')
    .replace(/\b(?:go to|visit) (?:the )?gym\b/g, 'ir al gimnasio')
    .replace(/\bthe gym\b/g, 'gimnasio').replace(/\bat (?=(?:gimnasio|gym)\b)/g, 'en ')
    .replace(/\bplay (?:soccer|association football)\b/g, 'jugar al futbol')
    .replace(/\b(\d{1,3}) (gym|running|swimming|walking|soccer) (?:sessions?|workouts?|visits?)\b/g, '$1 sesiones de $2')
    .replace(/\b(?:workout|training) sessions?\b/g, 'sesiones de entrenamiento')
    .replace(/\bworkouts?\b/g, 'entrenamientos').replace(/\bsessions?\b/g, 'sesiones').replace(/\b(?:visits?|times?)\b/g, 'veces')
    .replace(/\b(?:run|jog)\b/g, 'correr').replace(/\bswim\b/g, 'nadar').replace(/\bwalk\b/g, 'caminar').replace(/\btrain\b/g, 'entrenar')
    .replace(/\bsteps?\b/g, 'pasos').replace(/\bat least\b/g, 'al menos').replace(/\b(?:every day|each day|daily)\b/g, 'todos los dias')
    .replace(/\b(?:per week|every week|each week|a week|weekly)\b/g, 'por semana')
    .replace(/\bdays?\b/g, 'dias').replace(/\bin total\b/g, 'en total')
    .replace(/\band\b/g, 'y').replace(/\bnot\b/g, 'no').replace(/\b(?:for|during|over|in)\b/g, 'durante')
    .replace(/\b(?:do|complete|finish)\b/g, 'completar').replace(/\b(?:achieve|hit|reach)\b/g, 'alcanzar')
    .replace(/\b(?:starting|beginning) today\b/g, 'comenzando hoy');
}

const requestAliases: Readonly<Record<string, WorkoutGoalActivity>> = {
  'the gym': 'gym', 'association football': 'football', jog: 'running', jogging: 'running', swim: 'swimming', walk: 'walking',
};

export function goalRequestActivity(text: string) {
  return classifyGoalActivity(text) ?? (Object.hasOwn(requestAliases, text) ? requestAliases[text] : undefined);
}
