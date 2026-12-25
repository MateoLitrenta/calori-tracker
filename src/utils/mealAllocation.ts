import type { Measure } from './mealShare.ts';

// Origin and consumer are independent. A numeric fact never changes owner to
// become the user's share. Derived quantities are separate consumption events.
type Operation = 'total'|'prepared'|'served'|'stored'|'discarded'|'leftover'|'consumed'|'unbound';
type Event = {
  kind: Operation;
  owner: 'self'|'group'|'other'|'unknown';
  source: Measure;
  subject: string;
};
type Reference = 'total'|'serving'|'remaining'|'other'|'implicit';
type Part = { start:number; end:number; ratio:number; rest:boolean };
const portion = /\b(?:me (?:servi|sirvieron|puse|habia servido)|mi (?:plato|bol|tazon|porcion|racion|parte)|i (?:served myself|was served|plated|poured|helped myself to|had served myself)|my (?:plate|bowl|serving|portion|share))\b/;
const batch = /\b(?:compart\w+|repart\w+|habia|en total|total de|entre todos|shared|split|in total|total of|there (?:was|were)|started with)\b/;
const cooked = /\b(?:cocine|cocinamos|cocinaron|prepare|preparamos|prepararon|hice|hornee|cocinar|preparar|roasted|packed|made|prepared|cooked|baked|boiled)\b/;
const kept = /\b(?:guard(?:e|amos|o|aron|ado|ada)|reserve|apart[eoa]|deje|dejamos|ahorre|separe|congele|guardar|apartar|reservar|saved|kept|put aside|set aside|put away|stored|reserved|left|froze|refrigerated)\b/;
const disposed = /\b(?:descart[eoa]|deseche|descartar|tirar|tir[eoa]|tire a la basura|desperdicie|bot[eoa]|discarded|threw (?:out|away)|tossed|dumped|wasted)\b/;
const remaining = /\b(?:sobr(?:o|aron|aba|aban|as)|qued(?:o|aron|aba|aban)|restaban?|leftovers?|remained|remaining|(?:was|were) left)\b/;
const self = /\b(?:comi+|bebi|tome|consumi|desayune|merende|almorce|cene|ingeri|termine|he (?:comido|consumido|bebido|tomado)|i(?:'ve| have| had)? (?:(?:just|then|only|also|actually|finally|personally|really) ){0,3}(?:ate|eaten|drank|drunk|had|consumed|finished))\b/;
const someone = /\b(?:comio|consumio|bebio|comieron|consumieron|bebieron|almorzo|ingirio|(?:ella|el|mi \w+) tomo|ate|drank|had|consumed|finished)\b/;
const uncertain = /\b(?:no|sin|ni|nunca|not|never|didn't|don't|did not|might|maybe|perhaps|about|roughly|almost|nearly|mas de|menos de|more than|less than|casi|aprox|aproximadamente|creo|quizas?|tal vez|if|o|or)\b/;
const planned = /\b(?:(?:voy a|pienso|planeo|quiero|iba a|deberia) (?:comer|consumir|tomar|beber|cenar|almorzar)|comere|consumire|tomare|bebere|cenare|almorzare|(?:will|would|shall|might|'ll|going to|plan to|planning to|want to) (?:eat|have|drink|consume)|tomorrow|manana (?!temprano\b)(?:me )?(?:como|bebo|tomo|ceno|almuerzo))\b/;
const revoked = /\b(?:(?:no|nunca) (?:me )?(?:lo |la |los |las )?(?:comi|tome|consumi|bebi|termine)|(?:did not|didn't|never) (?:eat|drink|have|consume|finish|ate|drank|had|consumed|finished))\b/;
const differentDish = /\b(?:otr[oa]|another|different|separate|someone else's|su|his|her|their) (?:plato|fuente|comida|racion|porcion|bol|vaso|bowl|plate|serving|portion|dish|share)\b/;
const change = /\b(?:corrijo|correccion|perdon|en realidad|me equivoque|actually|correction|sorry|i meant)\b/;

function sourceEvent(text:string, source:Measure, index:number, all:Measure[]):Event {
  const start=Math.max(text.lastIndexOf(';',source.start)+1, all[index-1]?.end??0);
  const prefix=text.slice(start,source.start);
  const suffix=text.slice(source.end).split(';')[0];
  const event=(kind:Operation,owner:Event['owner']):Event=>({kind,owner,source,subject:prefix});
  if (['denied','unknown','label','unrelated'].includes(source.role)) return event('unbound','unknown');
  if (disposed.test(prefix) || /\b(?:discarded|thrown away|tirados?|descartados?)\b/.test(suffix))
    return event('discarded','unknown');
  if (remaining.test(prefix) || /^\s*(?:left over|remained|sobrantes?|of leftover)\b/.test(suffix) && !/\b(?:ate|drank|comi|consumi|tome)\b/.test(prefix)) return event('leftover','unknown');
  if (kept.test(prefix) && !self.test(prefix)) return event('stored','unknown');
  if (source.role==='eaten' && (self.test(prefix))) return event('consumed','self');
  if (portion.test(prefix) || /\bque me sirvieron\b/.test(suffix)) return event('served','self');
  if (source.role==='other' && someone.test(prefix)) return event('consumed','other');
  const introduced=index===0 && source.role==='caption' && all.length>1 &&
    /\b(?:de (?:los|las|esos|esas)|of the|out of the|from the)\s*$/.test(prefix);
  if (introduced || batch.test(prefix) || /\b(?:en total|in total|que compartimos)\b/.test(suffix)) return event('total','group');
  if (cooked.test(prefix) && source.role!=='other') return event('prepared','unknown');
  return event('unbound','unknown');
}

function reference(after:string):Reference|undefined {
  const object=/^\s*(?:de|del|of|from|out of)\s+([^;]+)/.exec(after)?.[1];
  if (!object) return;
  if (/^(?:(?:el |la |the )?(?:(?:grand |original |initial )?total|whole|batch|full (?:amount|batch)|original (?:amount|batch)|cantidad (?:total|original|inicial))|todo|lo (?:preparado|cocinado))\b/.test(object)) return 'total';
  if (/^(?:mi (?:propia? )?(?:plato|porcion|parte|racion|tazon|vaso)|lo que me (?:servi|sirvieron|puse)|lo servido|my (?:own )?(?:portion|share|serving|plate|bowl|glass)|what i (?:served|plated|poured))\b/.test(object)) return 'serving';
  if (/^(?:(?:el |las |los |the |esas? )?(?:resto|restante|sobrantes?|sobras|rest|remaining|remainder|leftovers?)|lo que (?:me |nos )?(?:quedo|quedaba|sobro|sobraba|restaba)|what (?:was left|remained|remains)|what's left)\b/.test(object)) return 'remaining';
  if (/^(?:lo que (?:(?:ella|el|mi \w+|\w+) )?(?:comio|consumio|tomo|bebio)|what (?:he|she|they|my \w+|\w+) (?:ate|drank|consumed|had))\b/.test(object)) return 'other';
}

// Resolve only if there is a unique operand. Neither ordering nor the
// provider's proposed amount is a tie-breaker.
function operand(events:Event[], ref:Reference, object:string) {
  const totals=events.filter(e=>e.kind==='total'||e.kind==='prepared');
  const servings=events.filter(e=>e.kind==='served');
  const third=events.filter(e=>e.owner==='other');
  const deductions=events.filter(e=>e.kind==='stored'||e.kind==='discarded'||e.owner==='other');
  const leftovers=events.filter(e=>e.kind==='leftover');
  const unique=(rows:Event[])=>rows.length===1 ? rows[0].source : undefined;
  const total=unique(totals);
  const served=unique(servings);
  const food=new Set(events.map(e=>e.source.food).filter(Boolean));
  if (food.size>1 || events.some(e=>e.kind==='unbound'||e.kind==='consumed' && e.owner==='self')
      || new Set(events.map(e=>e.source.dimension)).size!==1 || totals.length>1 || servings.length>1) return;
  const deducted=deductions.reduce((n,e)=>n+e.source.value,0);
  if (total && (deducted>total.value || served && served.value>total.value)) return;
  let base:Measure|undefined;
  let value:number|undefined;
  switch (ref) {
    case 'total': base=total; break;
    case 'serving': base=served; break;
    case 'other': {
      // A named diner must match. A pronoun needs a single antecedent.
      const person=/(?:what |lo que (?:comio |consumio |tomo |bebio )?)(?:my |mi )?(\w+)/.exec(object)?.[1];
      const pronoun=person && /^(?:he|she|they|el|ella|ellos|ellas)$/.test(person);
      const matches=person&&!pronoun?third.filter(e=>e.subject.split(/\s+/).includes(person)):third;
      base=unique(matches);
      break;
    }
    case 'remaining': {
      if (leftovers.length) {
        base=unique(leftovers);
        if (!base || total && (base.value>total.value || deductions.length && base.value!==total.value-deducted)) return;
      } else {
        if (!deductions.length || (served && total && third.length)) return;
        base=served??total;
        if (!base) return;
        value=base.value-deducted;
      }
      break;
    }
    case 'implicit':
      if (events.length!==1) return;
      base=served??total??unique(leftovers);
  }
  if (!base) return;
  const original=total??served??base;
  return {base, value:value??base.value, original, food:[...food][0], deducted};
}

export function allocateConsumption(text:string, measures:Measure[], parts:Part[], foods:ReadonlyMap<string,string>):boolean|undefined {
  // Plans and corrections are clause-scoped. A superseded intention must
  // not invalidate a later measured intake of the same or another food.
  const last=measures.at(-1);
  if (last) {
    const tail=text.slice(last.end);
    const revokedIntake=tail.split(';').some(clause=>revoked.test(clause) &&
      !clause.split(/[^a-z]+/).some(w=>foods.has(w)&&measures.every(m=>m.food!==foods.get(w))));
    if (revokedIntake) return false;
    for (const m of measures) {
      const clause=text.slice(text.lastIndexOf(';',m.start)+1).split(';')[0];
      if (planned.test(clause)) m.role='denied';
    }
  }
  if (parts.length && planned.test(text)) return false;
  const events=measures.map((m,i)=>sourceEvent(text,m,i,measures));
  // A stored or discarded quantity on its own is never a diary caption.
  for (const {kind,source} of events) {
    if (kind==='stored'||kind==='discarded'||kind==='leftover'||kind==='total'||kind==='prepared'||
        kind==='served' && (source.role!=='eaten' || parts.length>0))
      source.role='prepared';
  }
  const removed=events.some(e=>e.kind==='stored'||e.kind==='discarded');
  // In 'half of the rest', rest names the operand of the fraction.
  parts=parts.filter((part,i)=>!(part.rest && i && /^\s*(?:del|of the|of)\s*$/.test(text.slice(parts[i-1].end,part.start))));
  const requests=parts.flatMap(part=>{
    const before=text.slice(0,part.start);
    const subject=before.slice(before.lastIndexOf(';')+1);
    const after=text.slice(part.end).split(';')[0];
    const ref=part.rest?'remaining':reference(after);
    // Exclude a leading fraction with a measured object (“half of 200 g”).
    if (!part.rest && measures.some(m=>m.start>=part.end && !text.slice(part.end,m.start).includes(';'))) return [];
    if (!self.test(subject)) return [];
    return [{part,ref,subject,after}];
  });
  const targeted=requests.some(r=>r.ref) || (requests.length && events.length>1 &&
    events.some(e=>e.owner==='other'||e.kind==='served'||e.kind==='stored'||e.kind==='discarded'));
  if (!targeted) {
    if (parts.length && (kept.test(text)||disposed.test(text)) && !self.test(text) &&
        (!/\b(?:left|deje)\b/.test(text) || someone.test(text))) return false;
    if (removed && !events.some(e=>e.kind==='consumed'&&e.owner==='self')) return false;
    return;
  }
  // An unmeasured deduction prevents computing a remainder, even if
  // other servings are quantified. Work in clause spans, not keywords
  // from a different event or from the provider's estimate.
  if (requests.some(r=>r.ref==='remaining')) {
    let start=0;
    for (const clause of text.split(';')) {
      const end=start+clause.length;
      const unmeasured=!measures.some(m=>m.start>=start && m.end<=end);
      const fractional=parts.some(p=>p.start>=start && p.end<=end && !p.rest);
      if (unmeasured && !self.test(clause) && (someone.test(clause) ||
          (!fractional && (kept.test(clause)||disposed.test(clause))))) return false;
      start=end+1;
    }
  }
  // Storing/discarding a fraction can define a complement only if
  // consumption of the remainder is explicit.
  if (parts.length===2 && measures.length===1 && !removed && requests.length===1 &&
      requests[0].part.rest && !parts[0].rest) {
    const clause=text.slice(0,parts[0].start).split(';').at(-1)!;
    if ((!kept.test(clause) && !disposed.test(clause)) || uncertain.test(clause) ||
        someone.test(clause) || !(parts[0].ratio>0 && parts[0].ratio<1)) return false;
    const whole=events[0];
    if (!['served','prepared','total'].includes(whole.kind)) return false;
    const source=whole.source;
    events.push({kind:disposed.test(clause)?'discarded':'stored',owner:'unknown',subject:clause,
      source:{...source,role:'prepared',value:source.value*parts[0].ratio}});
    parts=parts.slice(1);
  }
  if (requests.length!==1 || parts.length!==1 || !events.length) return false;
  const {part,ref,subject,after}=requests[0];
  if (uncertain.test(subject) || uncertain.test(after) || events.some(e=>uncertain.test(e.subject))
      || change.test(text) || /[-+~]$/.test(subject)) return false;
  if (differentDish.test(text) || part.rest && reference(after)) return false;
  if (ref==='remaining' && /\b(?:de|of) (?:mi|su|sus|my|his|her|their)\b/.test(after)) return false;
  const resolved=operand(events,ref??'implicit',after);
  if (!resolved) return false;
  const {base,original,food,deducted}=resolved;
  // A qualifying dish can restrict a reference but never supply its base.
  if (ref!=='other' && after.split(/[^a-z]+/).some(w=>foods.has(w)&&foods.get(w)!==food)) return false;
  const value=resolved.value*part.ratio;
  if (!(part.ratio>0 && part.ratio<=1 && value>0 && Number.isFinite(value))) return false;
  const bounded=original!==base || ref!=='other';
  if (bounded && value+deducted>original.value+Number.EPSILON*4*original.value) return false;
  measures.push({start:part.start,end:part.end,dimension:base.dimension,food,role:'eaten',
    value,ratio:value/original.value});
  return true;
}
