import { allocateConsumption } from './mealAllocation.ts';

// Only the user's measurement can supply the denominator. Expressions stay
// associated with their source spans until actor and correction resolution.
// Nothing here edits a provider response, authorizes a write or prices a call.
export type Measure = {
  start: number;
  end: number;
  role: 'eaten' | 'caption' | 'other' | 'prepared' | 'label' | 'denied' | 'unknown' | 'unrelated';
  dimension: string;
  value: number;
  food?: string;
  ratio?: number;
};

const numerator:Record<string,number> = {
  un:1, una:1, one:1, a:1, dos:2, two:2, tres:3, three:3, cuatro:4, four:4,
  cinco:5, five:5, seis:6, six:6, siete:7, seven:7, ocho:8, eight:8, nueve:9, nine:9,
};
const denominator:Record<string,number> = {
  tercio:3, tercera:3, third:3, cuarto:4, cuarta:4, quarter:4, fourth:4,
  quinto:5, quinta:5, fifth:5, sexto:6, sexta:6, sixth:6, septimo:7, seventh:7,
  octavo:8, octava:8, eighth:8, decimo:10, tenth:10,
};
const percentWords:Record<string,number> = {
  diez:10, ten:10, veinte:20, twenty:20, 'twenty five':25, veinticinco:25,
  treinta:30, thirty:30, cuarenta:40, forty:40, cincuenta:50, fifty:50,
  sesenta:60, sixty:60, setenta:70, seventy:70, 'seventy five':75, 'setenta y cinco':75,
  ochenta:80, eighty:80, noventa:90, ninety:90, cien:100, hundred:100,
};
const percentage = /(\d+(?:[.,]\d+)?)\s*(?:%|por ciento\b|percent\b|per cent\b)/;
const fraction = /(\d+)\s*\/\s*(\d+)/;
const words = Object.keys(numerator).join('|');
const ordinal = Object.keys(denominator).join('|');
const namedFraction = new RegExp(String.raw`(?:(\d+|`+words+String.raw`)[ -])?(`+ordinal+String.raw`)s?(?: partes?)?\b`);
const namedPercent = new RegExp('('+Object.keys(percentWords).join('|')+String.raw`) (?:por ciento|per ?cent)\b`);
const unknownShare = /(?:partes?|porcion|algo|poco|pedazo|trozo|porcioncita|fraccion|bocado|porcentaje|mayoria|some|bit|little|part|piece|portion|fraction|percentage|few|most|resto|rest|remainder)\b/;
const share = new RegExp('(?<![\\w/])(?:'+[percentage, fraction, namedPercent, namedFraction,
  /(?:mitad|mitadita|medio|media|half)\b/, unknownShare].map(p=>p.source).join('|')+')','g');
const intake = /\b(?:comi+|consumi|tome|bebi|desayune|almorce|merende|cene|ingeri|me (?:lo |la )?termine|mi (?:parte|porcion|racion)|i (?:(?:only|just|actually) )?(?:ate|had|drank|finished|consumed)|my (?:share|serving|portion))\b/;
const left = /\b(?:deje|dejamos|sobro|sobraron|quedo|quedaron|guarde|left|saved|remained|left over|uneaten)\b/;
const served = /\b(?:me servi|me sirvieron|mi (?:plato|racion|porcion)|i (?:served myself|was served|plated|poured)|my (?:plate|bowl|portion|serving))\b/;
const actor = /\b(?:el comio|ella|comio|bebio|consumio|comieron|comimos|we|they|she|he|(?:mi|my|his|her) \w+ (?:ate|had|left|comio|dejo))\b/;
const edit = /\b(?:perdon|me equivoque|corrijo|correccion|quise decir|mejor dicho|en realidad|sorry|actually|i meant|correction|rather)\b/;
const uncertain = /\b(?:casi|aprox|aproximadamente|mas de|menos de|alrededor de|cerca de|about|nearly|almost|roughly|more than|less than|maybe|no se si|quizas?|creo|tal vez|not sure|unknown|didn't|did not|no comi|no tome)\b/;
const connector = /^(?:(?:of|from|out of|de|del|sobre|los|las|unos|unas|el|la|the|those|these|esa|esos|esas|mi|mis|my|own|propio|propia|separate|original|originales|restantes|remaining|total|totales|a|an|un|una|serving|porcion|plato|bowl|plate|racion)\b\s*)*$/;
const ofBase = /\b(?:de los|de las|de esos|de esas|del total de|of the|out of|from the)$/;
// A later fraction can name another denominator (my plate, the remains,
// somebody else's serving). Its grammatical object takes precedence over
// proximity. It may refer back only to the same, measured quantity.
function refersToMeasure(after:string, source:string, base:Measure, shared:boolean) {
  const reference=/^\s*(?:de|del|of|from|out of) +([^;:]+)/.exec(after)?.[1];
  if (!reference) return true;
  // Require an explicit antecedent for a batch, or a repeated noun for
  // a demonstrative. Proximity alone never establishes an allocation.
  if (/^(?:lo (?:que (?:prepare|hice|cocine)|preparado|cocinado)|(?:the |that )?(?:prepared|cooked|full|entire|whole) (?:batch|recipe|dish)|what i (?:cooked|made|prepared))\b/.test(reference))
    return /\b(?:prepare|hice|cocine|cooked|prepared|made)\b/.test(source.slice(0,base.start));
  const repeated=/^(?:es[aeo]s?|those|that|this|these) ([a-z]+)\b/.exec(reference);
  if (repeated && !/^(?:plato|vaso|tazon|porcion|parte|plate|bowl|cup|serving|portion|share)$/.test(repeated[1])) {
    const nouns=source.slice(base.end).split(';')[0].split(/[^a-z]+/);
    if (nouns.includes(repeated[1])) return true;
  }
  if (/^(?:it|them|that|this|that amount|the (?:total|whole|batch)|eso|esto|esa cantidad|el total|todo|total)\b/.test(reference)) return true;
  if (/^(?:(?:esas?|las|los|the|those) )?(?:sobras?|sobrantes?|restos?|leftovers?|remainder|lo que (?:quedaba|sobro)|what (?:remained|was left))\b/.test(reference))
    return /\b(?:sobr\w+|quedaba\w*|leftovers?|remaining|remained)\b/.test(source) && !shared;
  if (/^(?:my|mi|mis|lo que me|lo servido|what i|the (?:plate|serving|bowl)|la porcion|el plato)\b/.test(reference))
    return !shared && served.test(source);
  return false;
}

const personal = (m:Measure) => m.role==='eaten'||m.role==='caption';

function factor(raw:string) {
  if (/^(?:half|mitadita|mitad|medio|media)$/.test(raw)) return .5;
  const p=percentage.exec(raw);
  if (p) return Number(p[1].replace(',','.'))/100;
  const f=fraction.exec(raw);
  if (f) return Number(f[1])/Number(f[2]);
  const w=namedPercent.exec(raw);
  if (w) return percentWords[w[1]]/100;
  const n=namedFraction.exec(raw);
  if (n) return (n[1] ? numerator[n[1]]??Number(n[1]) : 1)/denominator[n[2]];
  return NaN;
}

// Only scope a numeric fraction as an amount when the preceding review
// established a share. Do not erase a date elsewhere in the same message.
export function shareCalendarText(s:string) {
  return s.replace(/\b\d+(?:[.,]\d+)?\s*(?:%|por ciento\b|per ?cent\b)/g,' share ')
    .replace(/(?<![\d/-])\b\d{1,2}\s*\/\s*\d{1,2}\b(?!\s*[/-])(?=\s*(?:de\b|of\b|del\b|out of\b))/g,' share ')
    .replace(/\b(comi|consumi|tome|bebi|ate|drank|had|left|deje|consumed) (?:solo |only )?\d{1,2}\s*\/\s*\d{1,2}(?=\s*(?:[.,;!?]|$))/g,'$1 share');
}

function derive(base:Measure, ratio:number) {
  if (!(ratio>0 && ratio<=1 && Number.isFinite(ratio*base.value)) || base.ratio!==undefined) return false;
  base.ratio=ratio;
  base.value*=ratio;
  return true;
}

export function resolveShares(text:string, measures:Measure[], shared:boolean, output:boolean, foods:ReadonlyMap<string,string>) {
  let corrected=false;
  const result=(valid:boolean)=>({valid,corrected});
  const assigned = new Map<Measure,number>();
  const tokens=[...text.matchAll(share)].filter(t=>!measures.some(m=>m.start<t.index!+t[0].length && t.index!<m.end));
  if (!output) {
    const parts=tokens.flatMap(token=>{
      const rest=/^(?:resto|rest|remainder)$/.test(token[0]);
      const ratio=rest ? 1 : factor(token[0]);
      if (!rest && Number.isNaN(ratio)) return [];
      return [{start:token.index!,end:token.index!+token[0].length,ratio,rest}];
    });
    const allocation=allocateConsumption(text,measures,parts,foods);
    if (allocation!==undefined) return result(allocation);
  }
  const complements = new Set<Measure>();
  for (const [i,q] of measures.entries()) {
    const prev=measures[i-1];
    if (!prev) continue;
    const midway=text.slice(prev.end,q.start);
    const prefix=text.slice(0,prev.start);
    // A separate personal amount takes precedence over an explicitly
    // introduced total. The total is never a second serving.
    if (ofBase.test(prefix.trim()) && intake.test(midway) && q.role==='eaten' && prev.role==='caption') {
      prev.role='prepared';
      q.food??=prev.food;
    }
  }

  for (const token of tokens) {
    const start=token.index!, end=start+token[0].length;
    const before=text.slice(0,start), after=text.slice(end);
    const local=before.slice(before.lastIndexOf(';')+1).trim();
    const previous=measures.findLast(m=>m.end<=start);
    const next=measures.find(m=>m.start>=end);
    const gap=next?text.slice(end,next.start).trim():'';
    const tail=previous?text.slice(previous.end,start):'';
    // Disambiguate a label for an exact measure versus "a portion of
    // the ..." and do not interpret a clock or packaging as a share.
    if (!measures.length && /^(?:portion|porcion)$/.test(token[0])) continue;
    if (/^(?:portion|porcion|piece|part)$/.test(token[0]) && (next && assigned.has(next)
        || output && /^(?:of|de|:)?$/.test(gap)
        || /^(?:of|de)$/.test(gap) && /\b(?:una|un|a|my|mi|estimated|estimada)$/.test(local))) continue;
    if (/\b(?:a las? \w+|las? \d+) *;$/.test(before) && /^(?:media|cuarto)$/.test(token[0])) continue;
    if (/^(?:half|quarter|a quarter)$/.test(token[0]) && /^\s*(?:past|to|after)\b/.test(after)) continue;
    // Ignore a scope heading for several entries, not a partitive measure.
    if (/^(?:partes|parts)$/.test(token[0]) && !intake.test(local) && /^ (?:de|del|of)\b[^;]*;/.test(after)) continue;
    if (next?.role==='other' && !intake.test(local) && !gap.includes(';')
        && /\b(?:su|sus|their|his|her|its)\b/.test(gap)) continue;
    const total=next && /^\s*(?:en |in )?total\b/.test(text.slice(next.end));
    // "I drank 120 ml. That's 60% of the bottle" describes the
    // personal amount already given. The bottle has no measured volume.
    if (!next && previous?.role==='eaten' && !assigned.has(previous) && !edit.test(tail) &&
        /^(?:that(?:'s| was| is)|which (?:is|was)|eso (?:es|era|fue)|equivale a|that equals)(?: el| la)?$/.test(local)
        && /^\s*(?:of|de|del)\b/.test(after)) continue;
    const leading=!!next && (connector.test(gap) || total && !actor.test(gap) && !left.test(gap) &&
      /^(?:; *(?:eran|fueron|it was)|(?:of |de )?(?:the |el |la )?\w+ *\()$/.test(gap));
    const post=!!previous && (intake.test(tail)||left.test(tail)||edit.test(tail)
      || /\b(?:solo|solamente|only|just|consumid[oa]s?|eaten|drunk)(?: la| el)?$/.test(local)
      || /; *(?:el |la |a |the |un |una )?$/.test(tail) || /\b(?:o|or|tal vez|maybe)\b/.test(tail)
      || /^\s*(?:;|\(|:|-)\s*(?:la |el |a |the )?$/.test(tail)
      || /^\s*(?:was |were |se )?(?:left|uneaten|remained|sobro|quedo)\b/.test(after));
    if (/^\d+\s*\/\s*\d+$/.test(token[0]) && (!leading || !gap) && !post) {
      if (intake.test(local) && (/^\s*(?:de|of|del)\b/.test(after)
          || /\b(?:comi|tome|consumi|ate|had|drank|consumed)(?: solo| only)?$/.test(local))) return result(false);
      continue;
    }
    if (/\b(?:a las? \w+|las? \d+|doce|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once) (?:y|menos)$/.test(local)
        || /^(?:media|cuarto)$/.test(token[0]) && (/^\s*(?:hora|noche|manana)\b/.test(after)||!leading&&!post)) continue;
    if (/^(?:parte|porcion|portion|part|piece|resto|rest|remainder)$/.test(token[0]) &&
        (/\b(?:mi|my)$/.test(local) || /^\s*(?:de|of)\s*(?:la |the )?(?:mezcla|plate|plato)\b/.test(after)&&!leading
          || !leading && !post && !intake.test(local))) continue;
    if (/%|percent|por ciento/.test(token[0]) && /^\s*(?:(?:de|of) )?(?:grasa|fat|milk|leche|cacao|protein|proteina|azucar|sugar|alcohol)\b/.test(after)) continue;
    if (!leading && !post) {
      // Incomplete declarations must not fall through to a visual guess.
      if (next && edit.test(gap)) continue; // superseded by a corrected absolute quantity
      if (intake.test(local) || edit.test(local) || /^\s*(?:de|of|del)\b/.test(after)
          || (!local && !after.trim().replace(/[;.!?]/g,''))) return result(false);
      continue;
    }
    const base=leading?next!:previous!;
    const relation=leading?local:tail;
    const ratio=factor(token[0]);
    if (/[.,]$/.test(before) && /^\d/.test(token[0])) return result(false);
    if (leading && base.role==='prepared' && intake.test(local) && !served.test(local)
        && !/\b(?:prepare|cocine|served|cooked|prepared|made|deje|left)\b/.test(local)) base.role='eaten';
    const remainder=left.test(relation) || !leading && /^\s*(?:was |were |se )?(?:left|uneaten|remained|sobro|quedo)\b/.test(after);
    if (!leading && /\b(?:resto|rest|remainder)\b/.test(token[0]) &&
        assigned.has(base) && (complements.has(base) || !intake.test(relation))) continue;
    if (!leading && actor.test(relation) && !intake.test(relation)) {
      if (base.role==='eaten' && !shared) continue;
      return result(false);
    }
    if (leading && (base.role==='other'||base.role==='prepared') && !intake.test(local)) {
      if (intake.test(after.split(';')[0])) return result(false);
      continue;
    }
    if (base.role==='denied'||base.role==='unknown'||base.role==='unrelated'||base.role==='label'
        || base.role==='other' || !Number.isFinite(ratio)
        || /\b(?:o|or|tal vez|maybe|ni|not)\b/.test(relation)
        || uncertain.test(relation) || /[-−–+~]$/.test(local) || /\d\s*(?:a|to|o|or|y|and|[-–])\s*(?:el |the )?$/.test(local)) return result(false);
    if (!leading && !refersToMeasure(after,before,base,shared)) return result(false);
    if (!leading && !edit.test(relation) && measures.filter(m=>m.end<=start && m.role!=='other').length>1) return result(false);
    if (!leading && base.role!=='eaten' && !intake.test(relation) && !remainder && !edit.test(relation)) return result(false);
    if (!leading && actor.test(relation) && intake.test(relation) &&
        !/\b(?:yo|i)\b/.test(relation)) return result(false);
    if (shared && !intake.test(relation) && base.role!=='eaten') return result(false);
    if (remainder) {
      complements.add(base);
      if (shared || !(served.test(before)||ofBase.test(text.slice(0,base.start).trim())
          || intake.test(after)&&/\b(?:resto|rest|remainder)\b/.test(after))) return result(false);
    }
    if (assigned.has(base) && !edit.test(text.slice(base.end,start))) return result(false);
    if (edit.test(relation)) corrected=true;
    if (intake.test(relation)||remainder) base.role='eaten';
    if (!personal(base)) return result(false);
    assigned.set(base,remainder?1-ratio:ratio);
  }
  for (const [base,ratio] of assigned) if (!derive(base,ratio)) return result(false);
  if (shared && measures.length===1 && !measures[0].ratio) {
    // Equal splitting establishes allocation. Only count it when the
    // speaker also confirms consuming their share.
    const group=/\b(?:entre|between|among|for|para) (?:los |las |the )?(\d+|dos|tres|cuatro|cinco|seis|two|three|four|five|six)\b/.exec(text);
    const equal=/\b(?:en partes iguales|por igual|equitativamente|a medias|equally|evenly|equal portions|equal shares)\b/.test(text);
    const own=/\b(?:comi (?:toda )?mi (?:parte|porcion|racion)|i (?:ate|finished) (?:all of )?my (?:portion|share|serving))\b/.test(text);
    const size=group ? numerator[group[1]]??Number(group[1]) : 0;
    if (equal && own && size>=2 && !left.test(text) && !uncertain.test(text) &&
        !/\b(?:no|not|only|solo)\b/.test(text) && !['denied','label','unknown','unrelated'].includes(measures[0].role)) {
      if (!derive(measures[0],1/size)) return result(false);
      measures[0].role='eaten';
    }
  }
  // Do not interpret the object of a partitive as personal consumption.
  // A bare group size is not evidence of how it was distributed.
  for (const m of measures) {
    if (m.ratio!==undefined || !personal(m)) continue;
    const prefix=text.slice(0,m.start).split(';').at(-1)!.trim();
    if (ofBase.test(prefix) || /\b(?:comi|tome|ate|had|drank) (?:de|from|from a|from my|de mis)$/.test(prefix))
      return result(false);
  }
  return result(true);
}
