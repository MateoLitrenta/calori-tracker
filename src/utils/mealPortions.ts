import { resolveShares, type Measure } from './mealShare.ts';
import { consistentShareNutrition } from './mealShareNutrition.ts';
import { differentSubject, foldRecordText } from './coachRecordIntent.ts';

// Quantities are evidence about one food and one event. Do not carry
// permission to register or nutritional values through this representation.
type Quantity = { dimension: string; value: number; food?: string };
type Role = Measure['role'];
type Fact = Measure & { indefinite?: boolean };
export type PortionTarget = { name: string; details?: string; nutrition?: Record<string,unknown> };
export type PortionReview = {
  status: 'absent' | 'supported' | 'conflict' | 'unresolved';
  personal: boolean;
  corrected: boolean;
  mixed: boolean;
  share?: true;
};

export function portionText(s: string): string {
  return foldRecordText(s.replace(/\bw\/o(?=\s|\d)/gi, 'without ').replace(/\bw\/(?=\s|\d)/gi, 'with ').replace(/(\d)\s*\*\s*(?=\d)/g,'$1 × ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|thinsp|#160);/gi, ' ')
    .replace(/[*_\x60~\\\u200b-\u200d\ufeff]/g, '').replace(/(\d)(?=[¼½¾⅓⅔])/g, '$1 ')
    .replace(/[’‘]/g, "'")).replace(/[⁄∕]/g, '/');
}

const cardinal = new Map<string,number>();
for (const [value, words] of [
  [0.5,'medio media half'],[1,'un una uno one'],[2,'dos two'],[3,'tres three'],
  [4,'cuatro four'],[5,'cinco five'],[6,'seis six'],[7,'siete seven'],[8,'ocho eight'],
  [9,'nueve nine'],[10,'diez ten'],[11,'once eleven'],[12,'doce twelve'],
] as const) for (const word of words.split(' ')) cardinal.set(word,value);

// Convert only exact units within the same dimension. No density, serving
// mass, spoon capacity or portion-to-weight assumption is implicit here.
const units = new Map<string, {dimension:string; scale:number; food?:string}>();
function define(dimension:string, scale:number, aliases:string, food?:string) {
  for (const name of aliases.split(' ')) units.set(name,{dimension, scale, food});
}
define('mass',1,'g gr grs gramo gramos gram grams gm gms');
define('mass',1000,'kg kgs kilo kilos kilogramo kilogramos kilogram kilograms');
define('mass',0.001,'mg miligramos milligrams');
define('mass',28.349523125,'oz ounce ounces onza onzas');
define('mass',453.59237,'lb lbs pound pounds libra libras');
define('volume',1,'ml mls cc cm3 mililitro mililitros milliliter milliliters millilitre millilitres');
define('volume',10,'cl');
define('volume',1000,'l lt lts litro litros liter liters litre litres');
define('cup',1,'taza tazas cup cups');
define('tbsp',1,'cucharada cucharadas tbsp tbsps tablespoon tablespoons');
define('tsp',1,'cucharadita cucharaditas tsp tsps teaspoon teaspoons');
define('glass',1,'vaso vasos glass glasses');
define('bowl',1,'bol bowl bowls tazon tazones');
define('plate',1,'plato platos plate plates');
define('piece',1,'unidad unidades unit units pieza piezas piece pieces');
define('slice',1,'rebanada rebanadas rodaja rodajas tajada tajadas slice slices');
define('serving',1,'porcion porciones racion raciones serving servings portion portions');

const foods = new Map<string,string>();
function foodGroup(labels:string, countable=false) {
  const key=labels.split(' ')[0];
  for (const word of labels.split(' ')) foods.set(word,key);
  if (countable) define('piece',1,labels,key);
}
for (const group of ['huevo huevos egg eggs','manzana manzanas apple apples','banana bananas platano platanos',
  'empanada empanadas','milanesa milanesas','tostada tostadas toast toasts','pera peras pear pears',
  'arepa arepas','taco tacos','burrito burritos','tamal tamales','dumpling dumplings',
  'croqueta croquetas croquette croquettes','raviol ravioles ravioli','nugget nuggets','churro churros',
  'sandwich sandwiches','tostado tostados','bagel bagels','croissant croissants','muffin muffins',
  'scone scones','dona donas donut donuts doughnut doughnuts','bunuelo bunuelos','pancito pancitos',
  'medialuna medialunas','panqueque panqueques pancake pancakes','tortilla tortillas','galletita galletitas galleta galletas cookie cookies biscuits']) foodGroup(group,true);
for (const group of ['arroz rice','cereal cereales','licuado smoothie smoothies','yogur yogurt yoghurts yoghurt yogures','avena oats oatmeal',
  'agua water','sopa soup','caldo broth','guiso stew','choclo corn','garbanzos chickpeas','leche milk','jugo juice','cafe coffee','pollo chicken','pescado fish','lentejas lentils',
  'bread pan','carne beef','salad ensalada','granola','pure mash','pasta fideos','aceite oil','tomate tomato',
  'queso cheese','atun tuna','salmon','nueces walnuts','miel honey','quinoa','papa papas potato potatoes']) foodGroup(group);

// Resolve an article only as part of a measured unit, and modifiers
// only in front of a recognized countable food. Keep the noun and all
// quantities. “Half a cup” must remain half, not become a whole cup.
const countedFood = [...units].filter(([,u])=>u.food).map(([word])=>word).join('|');
const countedPhrase = new RegExp('\\b(\\d+|'+[...cardinal.keys()].join('|')+
  ') ((?:fish|chicken|beef|pork|bean|shrimp|veggie|vegetable|cheese|corn|rice|potato|flour|small|large|medium) )('+countedFood+')\\b','g');
function measuredPhrases(text:string) {
  return text
    .replace(/\b(?:medi[oa] (?:porcion|racion)|half (?:a )?(?:portion|serving)) (?:de|of) (?=\d)/g,'half of ')
    .replace(/\b(half|\d+\/\d+|\d+(?:[.,]\d+)?) (?:a|an) /g,'$1 ')
    .replace(/\b(?:a|an) (?=cup\b|tablespoon\b|teaspoon\b|slice\b|glass\b)/g,'one ')
    .replace(countedPhrase,'$1 $3 of $2');
}

const number = String.raw`(?:\d+ \d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?|[.,]\d+)`;
const amount = new RegExp('(?<![\\w/])(?<!\\d[.,])('+number+'|'+[...cardinal.keys()].join('|')+
  ')\\s*(?:an?\\s+|[-–]\\s*)?('+[...units.keys()].join('|')+')\\b','g');
export function containsServing(text:string):boolean { return measuredPhrases(text).search(amount)>=0; }
function parseValue(raw:string):number {
  if (cardinal.has(raw)) return cardinal.get(raw)!;
  const [a,b='1']=raw.replace(',','.').split('/');
  const parts=a.split(' ').map(Number);
  return (parts.length===2?parts[0]:0)+parts.at(-1)!/Number(b);
}

// Headings such as “Cereal (g): 80” carry the same claim as “80 g”.
// Limit the inversion to physical units, never times or nutritional data.
const heading = new RegExp('\\b('+[...units].filter(([,u])=>['mass','volume'].includes(u.dimension))
  .map(([word])=>word).join('|')+')\\b\\s*\\)?\\s*[:=|]\\s*('+number+')(?![\\w.,]\\d)','g');
// Possessors and recipients are relations, not a closed list of relatives.
const belongsElsewhere = /\b(?:(?:era[n]?|fue(?:ron)?|son|es|del plato|para) (?:de )?(?:mi|su|otra?|el|ella) (?!parte|plato|porcion|racion|desayuno|almuerzo|merienda|cena)|(?:belong(?:s|ed)? to|for|from) (?:my (?!plate|serving|portion|share|lunch|meal|breakfast|dinner)|his |her |their |him\b|someone\b))\b/;
const shared = /\b(?:compart\w*|repart\w*|entre (?:dos|tres|varios)|para (?:dos|tres|varios)|family.style|shar(?:e|ing|ed)|split|between us|for (?:two|three|everyone))\b/;
const consumedAll = /\b(?:me (?:lo |la )?termine|comi|me comi|i (?:finished|ate|had)) (?:todo|toda|el plato entero|all|it all|the whole|the entire)\b/;
const contextBreak = /[;!?¡¿+]|[.,](?!\d)|\b(?:pero|sino|but|instead|however|y|and|luego|then)\b/;
const personal = /\b(?:comi+|consumi|tome|bebi|desayune|almorce|merende|cene|ingere|ingeri|mi (?:porcion|racion|parte)|i (?:(?:\w+ly|just|only|also|did) ){0,3}(?:ate|eat|had|drank|consumed|finished)|my (?:portion|share|serving))\b/;
const other = /\b(?:(?:mi|su|my|his|her|their|our) (?:herman[oa]|hij[oa]|pareja|amig[oa]|madre|padre|novi[oa]|espos[oa]|mama|papa|brother|sister|son|daughter|child|friend|partner|wife|husband|mother|father|mom|dad)|ella|ellos|ellas|nosotros|he|she|they|we|compartimos|shared|repartimos|comieron|consumieron|comio|consumio|bebio|ingirio|desayunaron|almorzaron|cenaron|merendaron|(?:mi|su) \w+ (?:almorzo|desayuno|merendo|ceno)|ate|had|drank|eats|consumed)\b/;
// A preparation may have its own date, time or yield. These cues are
// shared by the quantity and calendar checks, never used to infer intake.
function preparationVerbs(text:string) {
  // Past perfect and present perfect describe the same non-intake event.
  return text.replace(/\b(?:he|has|ha|hemos|han|habia|habias|habiamos|habian) (?:preparado|cocinado|horneado|hervido|servido|exprimido|licuado|hecho|puesto|traido)\b/g,'prepared');
}
const preparation = /\b(?:quedaban?|sobraron|sobro|leftovers?|remained|prepare|cocine|cocinamos|preparamos|hornee|hervi|hice|exprimi|licue|mezcle|servi|sirvieron|puse|cooked|prepared|made|baked|squeezed|blended|juiced|brewed|served|poured|put|plated|trajo|trajeron|brought|delivered|received)\b/;
const prep = /\b(?:quedaban?|remained|servi|servimos|sirvio|sirvieron|pusieron|dieron|prepare|preparamos|cocine|cocinamos|hice|reparti|puse|pese|compre|exprimi|licue|sobro|sobraron|leftovers?|served|made|prepared|cooked|baked|roasted|boiled|bought|gave|poured|plated|put|squeezed|juiced|blended|brewed|shared|packed|weighed|left|trajeron|trajo|traje|recibi|recibimos|recibio|brought|received|delivered|got|came with|there (?:was|were))\b/;
const packaging = /\b(?:frasco|envase|paquete|bolsa|caja|botella|etiqueta|rotulo|contenido neto|peso neto|sugerid[oa]s?|recomendad[oa]s?|sugiere|fabricante|recomienda|declara|net (?:wt|weight)|label|package|pack|packet|bag|bottle|box|jar|contains|serving size|recommended|suggested|per serving|por porcion|cada|per|suggestion|recommendation|recommends?)\b/;
const body = /\b(?:me pese|mi peso|estoy en|peso corporal|peso hoy|pesaba|my weight|i weigh|i'm(?: at)?|i am(?: at)?|meta|objetivo|goal|target|pesas?|peso muerto|deadlift|weighs?)\b/;
const nutrient = /\b(?:proteinas?|proteins?|grasas?|fats?|carbs?|carbohidratos?|carbohydrates?|azucar|sugar|fibra|fiber|sodio|sodium)\b/;
const denied = /\b(?:no|ni|nunca|sin|not|never|didn't|wasn't|weren't|don't|without|none)\b/;
const uncertain = /\b(?:quizas?|tal vez|puede que|if|maybe|might|should|could have|unsure|uncertain|perhaps|desconozco|ignoro|no se si|si (?:como|comiera|tomara|ingiero))\b/;
const correction = /\b(?:en realidad|quise decir|perdon|me equivoque|corrijo|correccion|mejor dicho|sorry|i meant|correction|rather|actually|instead)\b/;
const unknown = /\b(?:no (?:se|recuerdo|conozco|medi)|desconozco|ignoro|unsure|not sure|(?:don't|do not) know|can't remember|unknown)\b.{0,45}\b(?:cuant[oa]s?|cantidad|porcion|racion|how much|how many|portion|amount|serving)\b/;

function classify(before:string, after:string, prior:Role|undefined):Role {
  // Supplying someone else and naming the capacity of a vessel are not
  // declarations of the speaker's intake, even when the food is shared.
  if (/\b(?:les? (?:di|dimos|servi|servimos|deje|puse|pase)|di a \w+|(?:gave|served) (?:him|her|them|my \w+))\b/.test(before)) return 'other';
  if (/\b(?:(?:del?|en el) (?:plato|vaso|bol|tazon|recipiente) de|(?:from|out of) (?:a|the))$/.test(before)
      && (!/\b(?:from|out of)\b/.test(before) || /\b(?:bowl|glass|plate|container)\b/.test(after))) return 'prepared';
  if (/\b(?:jarra|botella|recipiente|tazon|plato|vaso) (?:de \w+ ){0,3}de$/.test(before)
      && !personal.test(before)) return 'prepared';
  if (belongsElsewhere.test(after) || /\b(?:mi|su|my|his|her|their) \w+['’]s\b/.test(before)) return 'other';
  if (/\b(?:de (?:los|las)|of (?:the|a)|out of (?:the|a))$/.test(before) &&
      /\b(?:que|that|i|we) (?:\w+ )?(?:cocine|hice|prepare|prepared|made|cooked)\b/.test(after)) return 'prepared';
  if (/\b(?:a|to) (?:mi|ella|otra?|otra persona|my|her|him|someone)\b/.test(after)) return 'other';
  if (packaging.test(after) && !personal.test(before)) return 'label';
  if (/(?:^| )(?:entre|between|por|per|cada|o|or|to)$/.test(before) || /\d+ a$/.test(before) ||
      /[-−–/]$/.test(before) || /^(?:[-–]|(?:o|or|to) \d)/.test(after)) return 'unknown';
  if (/^(?:de |of )?(?:peso corporal|body weight|peso muerto|pesas|deadlift)\b/.test(after)) return 'other';
  if (/^(?:por (?:cada|porcion)|per (?:serving|pack)|net(?:os?)?)\b/.test(after)) return 'label';
  // Postposed predicates also establish who ate the measured portion.
  if (/^(?:(?:that )?i (?:ate|consumed|drank)|que (?:yo )?(?:comi|consumi|bebi|tome))\b/.test(after)
      && !denied.test(before) && !uncertain.test(before) && !prep.test(before)
      && !packaging.test(before) && !other.test(before)) return 'eaten';
  // A meal label can look like a verb after accent folding.
  if (/\b(?:almorzo|ceno|merendo|desayuno)$/.test(before) &&
      !/\b(?:mi|su|el|de|al|para|en|como|registra\w*|anota\w*|carga\w*) (?:almorzo|ceno|merendo|desayuno)$/.test(before)) return 'other';
  const index = before.search(personal);
  if (uncertain.test(before)) return 'unknown';
  if (index>=0) {
    const prefix=before.slice(0,index);
    if (denied.test(prefix) && !/\b(?:sin|without) \w+ $/.test(prefix)) return 'denied';
    const scope=before.slice(index);
    if (denied.test(scope) && !/\bno .+ with my$/.test(scope)) return 'denied';
    if (packaging.test(scope) || /^(?:box|bag|package|pack|paquete|envase|bolsa|caja)\b/.test(after)) return 'label';
    if (prep.test(scope)) return 'prepared';
    return 'eaten';
  }
  if (body.test(before) || /\bpeso$/.test(before)) return 'unrelated';
  if (packaging.test(before) || packaging.test(after)) return 'label';
  if (prep.test(before)) return 'prepared';
  if (differentSubject(before) || other.test(before) || /\b(?:tomo|come|comio|ingirio)\b/.test(before)) return 'other';
  if (denied.test(before) && !/\b(?:no|without|sin) \w+ (?:with my|in my|en mis)$/.test(before)) return 'denied';
  if (/^(?:yo|para mi|mine|me|my share)\b/.test(before)) return 'eaten';
  if (prior && /^(?:con|with|mas|plus|de|of)?$/.test(before)) return prior;
  return 'caption';
}

function foodKey(before:string, after:string, unitFood?:string):string|undefined {
  if (unitFood) return unitFood;
  const tokens=after.replace(/^[\s:(-]+/,'').split(/\b(?:con|with|out|del|para|for|from|a|at|en|in)\b/)[0].split(/[^a-z]+/);
  const explicit=tokens[0]==='de'||tokens[0]==='of';
  const name=tokens.find(w=>w&&!/^(?:de|of|el|la|the|mi|my|este|esta|this|that|del)$/.test(w));
  const noun=tokens.find(token=>foods.has(token));
  if (noun) return foods.get(noun);
  if ((explicit || tokens.length===1 && !personal.test(after) && !other.test(after)) && name && !/^(?:hoy|ayer|today|yesterday|aprox|aproximadamente|aproximados|exactos|exactly|only|solamente|producto|product|comida|food|almuerzo|desayuno|cena|merienda|dinner|breakfast|lunch|esto|eso|it|them|ese|esa|foto|mezcla|mix|este|esta)$/.test(name))
    return name;
  // A trailing measure after a compound dish must use the same head as
  // a leading measure. Start anew after an explicit ingredient boundary.
  const phrase=before.split(/\b(?:con|with|mas|plus)\b/).at(-1)!;
  // A subject can share a spelling with a food after case/accent folding.
  // Only look for dish names in the object of an intake verb.
  const object=phrase.split(/\b(?:comio|comieron|comi|bebi|bebio|tome|tomo|consumi|consumio|ate|drank|had|consumed)\b/).at(-1)!;
  const topic=/^(?:de |del |of |from )/.test(phrase)?phrase:object;
  const preceding=topic.split(/[^a-z]+/).find(w=>foods.has(w));
  return preceding && foods.get(preceding);
}

// An English diary fragment may omit “I”. A coordinated predicate can
// inherit it only inside a sentence with a single, explicit first person.
// Decimal points are not sentence boundaries.
const diaryVerb = /^(?:(?:just|also|only|actually|finally|then|really|personally) ){0,3}(?:ate|had|drank|consumed|finished)\b/;
const otherActor = /\b(?:he|she|we|they|you|(?:my|our|his|her|their|and|but|then) (?!only |just |also |actually )\w+ (?:had|ate|drank|consumed|finished|cooked|made|served))\b/;
function diarySubjects(text:string) {
  const singleActor=!otherActor.test(text);
  return text.replace(/(?:[^.!?;]|\.(?=\d))+/g,sentence=>{
    const statement = sentence.trimStart();
    const first = diaryVerb.test(statement) && singleActor ? 'i '+statement : statement;
    if (!/\bi\b/.test(first)) return sentence;
    return first.replace(/\b(?:but|and|then|however)\s+/g,(join,i:number)=>{
      if (!diaryVerb.test(first.slice(i+join.length))) return join;
      const subject=first.slice(0,i).split(/\bi\b/);
      const span=subject.at(-1)!;
      if (subject.length<2 || otherActor.test(span) || uncertain.test(span)) return join;
      return join+'i ';
    });
  });
}

// A date/time of preparation is not evidence of when a meal was eaten.
// Only separate complete preparation clauses from an explicit personal
// event. Never discard another consumption, an instruction or a negation.
const day = /\b(?:hoy|ayer|anoche|anteayer|today|yesterday|last night|this morning|\d{4}-\d\d-\d\d)\b/;
export function consumptionTiming(text:string) {
  const normalized=preparationVerbs(portionText(text));
  if (!preparation.test(normalized)) return normalized;
  const clauses=diarySubjects(normalized).split(/([;!?]|[.,](?!\d)|\b(?:pero|but|y|and|then|luego)\b)/);
  const scoped=clauses.map(part=>{
    if (!preparation.test(part) || denied.test(part) || uncertain.test(part)) return part;
    const relative=part.search(/\b(?:que (?:yo )?|(?:that )?i )(?:cocine|prepare|hornee|cooked|made|prepared|baked)\b/);
    if (relative>0 && personal.test(part.slice(0,relative)) && !personal.test(part.slice(relative))) {
      return part.replace(/\b(?:para (?:el|la) (?:finde|fin de semana|semana)|for the (?:week|weekend)|ayer|hoy|anoche|today|yesterday|last night)\s*$/, ' ');
    }
    // In a past perfect construction “had” is an auxiliary.
    const event=part.replace(/\bi had (?=put|served|prepared|cooked|made|poured|plated|baked|squeezed|blended|brewed)/g,'i ');
    if (personal.test(event) || /\b(?:registra\w*|anota\w*|carga\w*|suma\w*|record|log|add|entrene|workout|steps|pasos)\b/.test(part)) return part;
    return ' ';
  }).join('').trim();
  if (!personal.test(scoped)) return normalized;
  // Today's default is still valid when the only calendar reference in
  // the turn was today. Do not apply this to a past preparation date.
  const today=normalized.match(/\b(?:hoy|today)\b/);
  if (!day.test(scoped) && today
      && !/\b(?:ayer|anoche|anteayer|yesterday|last night|ago|hace|tomorrow|manana|\d{4}-\d\d-\d\d)\b/.test(normalized))
    return today[0]+' '+scoped;
  return scoped;
}

function scan(text:string, output=false) {
  const facts:Fact[]=[];
  let prior:Role|undefined, lastFood:string|undefined, correcting=false, corrected=false, invalid=false;
  // Split independent events before interpreting numbers. A coordinator may
  // carry a subject only from a matching event, never a quantity.
  const normalized=preparationVerbs(portionText(text));
  const narration=normalized
    .replace(/\b(?:he|habia) (comido|bebido|tomado|consumido)\b/g,(_,v:string)=>({comido:'comi',bebido:'bebi',tomado:'tome',consumido:'consumi'}[v]??v))
    .replace(/\bi(?:'ve| have| had) (eaten|drunk|consumed|finished)\b/g,(_,v:string)=>'i '+(v==='eaten'?'ate':v==='drunk'?'drank':v));
  const parts=diarySubjects(measuredPhrases(narration).replace(heading,' $2 $1'))
    .replace(/\bsetenta y cinco por ciento\b/g,'75 por ciento')
    .replace(/\b(?:sino|instead)\b/g,'; correction ')
    .replace(/\b(\d)\s*(?:x|×)\s*(?=\d)/g,'$1 × ')
    .replace(/\b(?:came with|venia con) (?=\d)/g,'served ')
    .replace(/\b(?:con|with) (?=\d)/g,' + ').split(contextBreak);
  const stream=parts.map(p=>p.trim()).join(';');
  let offset=-1;
  for (const part of parts) {
    const clause=part.trim();
    const start=offset+1;
    offset=start+clause.length;
    if (!clause) continue;
    const matches=[...clause.matchAll(amount)];
    if (!matches.length) {
      if (correction.test(clause)) correcting=true;
      if (personal.test(clause)) prior=denied.test(clause) && !/\bi had no\b/.test(clause)?'denied':'eaten';
      else if (packaging.test(clause)) prior='label';
      else if (prep.test(clause) || other.test(clause)) prior='other';
      lastFood=foodKey(clause,'')??lastFood;
      continue;
    }
    for (const [i,m] of matches.entries()) {
      const before=clause.slice(i?matches[i-1].index!+matches[i-1][0].length:0,m.index).trim();
      const after=clause.slice(m.index!+m[0].length,matches[i+1]?.index).trim();
      const u=units.get(m[2])!;
      if (nutrient.test(after.replace(/^(?:de|of)\s+/,'').split(/[\s,;]+/)[0])
          || nutrient.test(before.split(/[\s:|]+/).filter(Boolean).at(-1)??'')) continue;
      // "Una porción de 40 g" is a single portion, not two claims.
      if (matches[i+1] && /^(?:serving|bowl|plate|glass|cup|piece)$/.test(u.dimension)
          && /^(?:(?:exacta?|exact|individual) )?(?:de|of)?$/.test(after)
          && parseValue(m[1])===1) {
        lastFood=u.food??lastFood;
        prior=classify(before,after,prior);
        continue;
      }
      // A factor, denominator, or remainder is not the quantity consumed.
      if (/\d\s*[×x]$/.test(before)
          || /^(?:[x×]\s*\d|(?:cada un[oa]|each)\b)/.test(after)) invalid=true;
      const value=parseValue(m[1])*u.scale;
      if (!(value>0&&Number.isFinite(value)) || /[-−–/]$/.test(before)) {invalid=true;continue;}
      let role=classify(before,after,correcting ? undefined : prior);
      let food=foodKey(before,after,u.food);
      const edit=correcting || correction.test(before);
      const carriesFood = role==='eaten' && facts.length>0 || i>0 && /^(?:de|of)$/.test(before)
        || edit || /\b(?:eran?|fueron|was|actually|instead)\b/.test(before);
      if (!food && carriesFood) {
        // “of it” cannot disambiguate multiple possible dishes.
        if (!edit && role==='eaten' && new Set(facts.map(f=>f.food).filter(Boolean)).size>1) invalid=true;
        else food=lastFood;
      }
      if (!output && role==='caption' && edit && facts.some(f=>f.role==='denied')) {
        role='eaten';
        corrected=true;
      }
      if (!output && edit && (role==='eaten'||role==='caption')) {
        const previous=facts.findLastIndex(f=>isPersonal(f) && (!food||!f.food||f.food===food));
        if (previous!==-1) {
          const old=facts.splice(previous,1)[0];
          food??=old.food;
          if(old.role==='eaten') role='eaten';
          corrected=true;
        }
      }
      const indefinite=output && /^(?:un|una)$/.test(m[1]) && !!u.food &&
        /\b(?:asume|assume[ds]?|supone|assumption)\b/.test(before);
      const at=start+m.index!;
      facts.push({dimension:u.dimension,value,food,role,indefinite,start:at,end:at+m[0].length});
      prior=role;lastFood=food;correcting=false;
    }
  }
  // A single serving can be ratified later. Never equate cooking with eating.
  if (!output && facts.length===1 && facts[0].role==='prepared' &&
      /\b(?:me servi|i served myself)\b/.test(normalized) && consumedAll.test(normalized)
      && !denied.test(normalized) && !shared.test(normalized) && !differentSubject(normalized)) facts[0].role='eaten';
  const relation=resolveShares(stream,facts,shared.test(normalized),output,foods);
  const share=!relation.valid || facts.some(f=>f.ratio!==undefined);
  // A returned denominator is not an explicit personal amount. Require the
  // model to identify the final measure in the destination, not in a reply.
  return {facts,corrected:corrected||relation.corrected,invalid:invalid||!relation.valid||output&&share,share};
}

// Permit only a clearly delimited self-log. Do not exempt a question,
// another account, a read request, or any other mention of the partner.
export function ownMealWithCompanion(text:string):boolean {
  const q=portionText(text);
  if (/[?¿]|\b(?:no|sin|si|cuant\w*|historial|registro\w*|cuenta\w*|datos?|perfil\w*|su|sus|usuario)\b/.test(q)) return false;
  const clauses=q.split(contextBreak).map(part=>part.trim()).filter(Boolean);
  const selfLog=/^(?:por favor )?(?:registra|anota|carga|suma|agrega)(?:me)? (?:solo )?(?:lo mio|mi (?:parte|porcion|racion|comida|almuerzo|cena|merienda|desayuno))(?: por favor)?$/;
  const otherMeal=/^(?:hoy |ayer )?mi (?:pareja|novi[oa]|espos[oa]) (?:comio|almorzo|ceno|desayuno|merendo|consumio|bebio|tomo) /;
  const ownMeal=/^(?:hoy |ayer )?(?:yo )?(?:comi|almorce|cene|desayune|merende|consumi|bebi|tome) /;
  if (clauses.length!==3 || !clauses.some(c=>selfLog.test(c))) return false;
  for (const event of [otherMeal,ownMeal]) {
    const clause=clauses.find(c=>event.test(c));
    if (!clause) return false;
    const portion=clause.replace(event,'');
    const measure=portion.matchAll(amount).next().value;
    if (measure?.index!==0) return false;
    const food=portion.slice(measure[0].length).trim().replace(/^de /,'');
    if (food && !foods.has(food)) return false;
  }
  const {facts,invalid}=scan(q);
  return !invalid && facts.length===2 && facts.some(f=>f.role==='other') && facts.some(f=>f.role==='eaten' && f.food);
}

export function missingConsumptionDate(text:string, scoped:string) {
  return day.test(text) && !day.test(scoped);
}

const isPersonal=(q:Fact)=>q.role==='eaten'||q.role==='caption';
const same=(x:Quantity,y:Quantity)=>x.dimension===y.dimension
  && Math.abs(x.value-y.value)<=Number.EPSILON*4*Math.max(x.value,y.value);
function mentions(label:string,food:string) {
  return label.split(/[^a-z]+/).some(w=>w===food || foods.get(w)===food || w===food+'s' || w+'s'===food);
}

function matchesClaim(claim:Quantity, candidates:Quantity[]) {
  const possible=claim.food?candidates.filter(q=>!q.food||q.food===claim.food):candidates;
  return possible.length===1&&same(possible[0],claim);
}

// A free-form reply can repeat a measurement, but cannot lend it to another
// action. Cross-check every destination and each quantity in the public text.
export function reviewPortions(text:string, targets:PortionTarget[], annotations:string[]=[], requireMeasures=false):PortionReview {
  const normalized=portionText(text);
  const {facts,corrected,invalid,share}=scan(normalized);
  const personalFacts=facts.filter(isPersonal);
  const mixed=facts.some(f=>f.role==='other'||f.role==='prepared');
  const verdict=(status:PortionReview['status']):PortionReview=>({
    status,personal:personalFacts.some(f=>f.role==='eaten'),mixed,corrected,...(share?{share:true as const}:{}),
  });
  // A photograph of shared food establishes nothing about an individual's share.
  if (share && unknown.test(normalized) && !corrected) return verdict('unresolved');
  if (shared.test(normalized) && !personalFacts.some(q=>q.role==='eaten')) return verdict('unresolved');
  if (!facts.length && !invalid) return verdict('absent');
  const range=/\b(?:entre|between) \d+(?:[.,]\d+)? (?:y|and) \d/.test(normalized);
  if (range || invalid || !personalFacts.length || facts.some(f=>f.role==='unknown')) return verdict('unresolved');
  if (normalized.split(contextBreak).some(part=>unknown.test(part)) && personalFacts.every(f=>f.role!=='eaten'||!f.food||['agua','leche','jugo','cafe'].includes(f.food)))
    return verdict('unresolved');
  const labels=targets.map(t=>portionText(t.name));
  const bound=new Set<Quantity>();
  for (const [i,t] of targets.entries()) {
    const detail=portionText(t.details??'');
    const eligible=personalFacts.filter(({food})=>{
      if (!food) return targets.length===1;
      if (labels.some(label=>mentions(label,food))) return mentions(labels[i],food);
      return mentions(detail,food);
    });
    if (!eligible.length || eligible.some(q=>bound.has(q))) return verdict('conflict');
    if (eligible.some((x,j)=>eligible.some((y,k)=>k!==j && x.food===y.food && !same(x,y)))) return verdict('unresolved');
    for (const q of eligible) bound.add(q);
    const fields=[t.name,t.details??''];
    if (!consistent(fields,eligible)) return verdict('conflict');
    if (requireMeasures || share) {
      const claims=fields.flatMap(field=>scan(field,true).facts);
      if (eligible.some(q=>(q.ratio!==undefined || requireMeasures && (q.dimension==='mass'||q.dimension==='volume')) &&
          !claims.some(claim=>!claim.indefinite && matchesClaim(claim,[q])))) return verdict('conflict');
      const ratio=eligible.find(q=>q.ratio!==undefined)?.ratio;
      if (ratio!==undefined && t.nutrition) {
        // Only a single denominator can supply a nutritional reference.
        // Multi-item dishes still require consistent fields and energy.
        const single=targets.length===1 && eligible.length===1;
        if (!consistentShareNutrition(single?text:'',ratio,t.nutrition,
          targets.length===1?[...fields,...annotations]:fields)) return verdict('conflict');
      }
    }
  }
  if (!consistent(annotations,personalFacts)) return verdict('conflict');
  // Hydration is a distinct record. A declared drink cannot license
  // another dish, nor erase a fully measured meal in the same message.
  if (targets.length && personalFacts.some(q=>!bound.has(q) && q.food!=='agua')) {
    const focus=normalized.split(contextBreak).find(part=>/\b(?:only|solo|solamente|unicamente)\b/.test(part));
    if (!focus || ![...bound].every(q=>q.food && mentions(focus,q.food)) ||
        personalFacts.some(q=>!bound.has(q) && (!q.food || mentions(focus,q.food)))) return verdict('unresolved');
  }
  return verdict('supported');
}

function consistent(fields:string[], evidence:Quantity[]) {
  for (const field of fields) {
    const {facts,invalid}=scan(field,true);
    if (invalid || facts.some(f=>{
      // An indefinite article is also a noun determiner. “Una porción”
      // is not a second measurement of a single dish.
      if (f.indefinite && evidence.length===1 && evidence[0].dimension==='mass'
          && evidence[0].food===f.food) return false;
      if (f.dimension==='serving' && f.value===1 && evidence.length===1
          && evidence[0].dimension==='piece' && evidence[0].value===1) return false;
      return !matchesClaim(f,evidence);
    })) return false;
  }
  return true;
}


// A short follow-up can disambiguate a portion. Retain only a unique food
// from the immediately preceding user request, never quantities from the bot.
export function portionFollowup(source:string, answer:string):string | undefined {
  const text=portionText(answer);
  if (!containsServing(text) || /[?¿]|\b(?:otra|otro|tambien|ademas|also|another|new|cancel\w*|descart\w*|olvid\w*|instead)\b/.test(text)) return;
  const unique=new Set(portionText(source).split(/[^a-z]+/).map(w=>foods.get(w)).filter(Boolean));
  if (unique.size!==1) return;
  const [food]=unique;
  const {facts,invalid}=scan(text);
  if (invalid || facts.length!==1 || !isPersonal(facts[0]) || facts[0].food && facts[0].food!==food) return;
  return facts[0].food ? answer : food+' '+answer;
}

// Only a time or preparation answer may reuse a bound user measurement.
// The question identifies the gap. Neither its text nor its numbers ever
// become evidence for the serving.
export function priorServing(source:string, question:string, answer:string) {
  const prompt=portionText(question);
  const current=portionText(answer);
  if (!/\?/.test(prompt) || !/\b(?:hora|horario|what time|when|prepar\w*|cocin\w*|cooked)\b/.test(prompt)) return;
  if (!/\b(?:\d{1,2}:\d{2}|horno|plancha|frito|hervid[oa]|baked|grilled|roasted|boiled|fried|steamed)\b/.test(current)
      || /[?¿]|\b(?:cancel\w*|otra|otro|tambien|ademas|also|new|instead|another|forget|descart\w*)\b/.test(current)
      || containsServing(current) || other.test(current) || denied.test(current) || shared.test(current)) return;
  const {facts,invalid}=scan(source);
  if (invalid || facts.length!==1 || !isPersonal(facts[0]) || !facts[0].food) return;
  const food=facts[0].food;
  if (current.split(/[^a-z]+/).some(w=>foods.has(w) && foods.get(w)!==food)) return;
  return source;
}
