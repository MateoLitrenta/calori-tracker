import { consumptionTiming, reviewPortions } from '../src/utils/mealPortions.ts';
import { foods } from '../src/utils/coachFoods.ts';
export { mentionsFood } from '../src/utils/coachFoods.ts';
import { coachDates } from '../src/utils/coachDates.ts';
import type { DataAction } from '../src/lib/coachActions.ts';

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const clock = /\b(?:([01]?\d|2[0-3]):([0-5]\d)|(?:a las? |at )([01]?\d|2[0-3])(?!:)|([01]?\d|2[0-3])\s*hs?)\b(?:\s*([ap])\.?m\.?)?|\b(?:al mediodia|at noon)\b/g;

const hourNames = ['cero','una','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez','once','doce','trece','catorce','quince','dieciseis','diecisiete','dieciocho','diecinueve','veinte','veintiuna','veintidos','veintitres'];
const minutes:Record<string,number>={cinco:5,diez:10,cuarto:15,quince:15,veinte:20,veinticinco:25,media:30,treinta:30,cuarenta:40,cincuenta:50};
const verbalClock = new RegExp('\\ba las? ('+hourNames.join('|')+')(?: (y|menos) ('+Object.keys(minutes).join('|')+'))?(?: de la (tarde|noche|manana))?\\b','g');
// Normalize a spoken clock before segmentation, including times preceding a verb.
function normalizeTimes(text:string){
  return normalize(text).replace(verbalClock,(_,h:string,op:string,m:string,period:string)=>{
    let hour=hourNames.indexOf(h);
    if(period&&hour<=12)hour=hour%12+(period==='manana'?0:12);
    const total=(1440+hour*60+(op==='menos'?-1:1)*(minutes[m]??0))%1440;
    return 'a las '+Math.floor(total/60)+':'+String(total%60).padStart(2,'0');
  });
}
export function timesIn(text: string) {
  return [...normalizeTimes(text).matchAll(clock)].map(([,hh,mm,hour,hs,meridiem]) => {
    let h = Number(hh ?? hour ?? hs ?? 12);
    if (meridiem) h = h % 12 + (meridiem === 'p' ? 12 : 0);
    return String(h).padStart(2, '0') + ':' + (mm ?? '00');
  });
}

const clockDelimiter=/(?:a las? |at )?\d{1,2}:\d{2}(?:\s*[ap]m)?[, .]*/g;
const instructions = ['¿A qué hora fue', 'Please tell me the time for'];
type Turn = {role: string; text: string};

// Text and editable dictation share the same bounded conversation. Resolve a
// follow-up only when it answers our own clarification with exactly N times.
export function mealTiming(messages: Turn[], today: string, en: boolean) {
  const latest = messages.at(-1)!.text;
  const followup = messages.at(-2)?.role === 'bot' && instructions.some(prefix => messages.at(-2)!.text.startsWith(prefix))
    && messages.at(-3)?.role === 'user' && timesIn(latest).length > 0 &&
    !/\b(?:ayer|yesterday|manana|tomorrow|registra|anota|log|record|hace|ago)\b/.test(normalize(latest)) &&
    foods(latest).every(item=>foods(messages.at(-3)!.text).includes(item));
  const source = followup ? messages.at(-3)!.text : latest;
  const clean = normalizeTimes(source).trim().replace(/^(a las? \d{1,2}:\d\d) (comi|desayune|almorce|cene)\b/,'$2 $1');
  if (!/^(?:che,? |please )?(?:anota(?:me)?|registra(?:me)?|log|record|comi|desayune|almorce|cene|i ate|i had)\b/.test(clean) ||
      !/\b(?:huevos?|tostadas?|milanesa|empanadas?|cafe|medialunas?|banana|manzana|comida|almuerzo|cena|desayuno|peras?|galletitas?|galletas?|yogur|sandwich|eggs?|toast|coffee|apple|pears?|cookies?|biscuits?|lunch|dinner|breakfast)\b/.test(clean) ||
      /\b(?:recien|ahora|just now|right now|hace|ago)\b/.test(clean)) return;
  const when = consumptionTiming(clean);
  const date = /\b(?:ayer|anoche|yesterday|last night)\b/.test(when) ? coachDates(today, 2)[0] : today;
  if (/\b(?:anteayer|manana|tomorrow|lunes|martes|miercoles|jueves|viernes|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\d[/-]\d/.test(clean)) return;
  const parts = clean.replace(/(?:fui a entrenar y a la vuelta|i worked out and then) /g,'').split(/\b(?:al rato|un rato despues|despues|mas tarde|later|afterwards|para la cena|for dinner|al salir del laburo|after work)\b/)
    .filter(piece=>!/^\s*(?:sali a (?:caminar|correr)|fui al (?:gym|gimnasio)|entrene|i (?:went for a (?:walk|run)|worked out))[. !]*$/.test(piece));
  // When a clarification explicitly assigns an item to a later moment,
  // move its original quantity with it. Never copy a single item into both.
  if(followup&&parts.length>1){
    const answers=normalizeTimes(latest).split(clockDelimiter).filter(Boolean);
    const gaps=parts.flatMap((part,i)=>timesIn(part).length?[]:[i]);
    if(answers.length===gaps.length)answers.forEach((answer,index)=>{
      const destination=gaps[index];
      for(const item of foods(answer)){
        const origins=parts.flatMap((part,i)=>foods(part).includes(item)?[i]:[]);
        if(origins.length!==1||origins[0]===destination)continue;
        const source=origins[0];
        const phrase=parts[source].match(new RegExp('\\b(?:[0-9]+ (?:g|ml|gramos) de )?'+item+'s?\\b(?:,? (?:unos? )?[0-9]+ (?:gramos|g|ml))?'));
        if(!phrase)continue;
        parts[source]=parts[source].replace(phrase[0],'');
        parts[destination]+=' '+phrase[0];
      }
    });
  }
  const supplemental = followup ? timesIn(latest) : [];
  const times: string[] = [], missing: string[] = [];
  for (const part of parts) {
    const found = timesIn(consumptionTiming(part));
    if (found.length) times.push(...found);
    else if (supplemental.length) times.push(supplemental.shift()!);
    else {
      const label = part.replace(/^(?:che,? |please )?(?:anota(?:me)?|registra(?:me)?|log|record) /, '').trim()
        .replace(/^(?:me tome|tome|comi|i ate|i had) /, '').split(/[.!?]/)[0].replace(/^(?=.{161})(.{1,155})\s.+$/u, '$1…').slice(0,160);
      missing.push('«' + label + '»');
    }
  }
  if (missing.length || supplemental.length) {
    const question = instructions[en ? 1 : 0] + (en ? ' ' : missing.length > 1 ? ' cada consumo: ' : ' el consumo de ') +
      missing.join(' / ') + '?';
    return { question: followup ? (en ? 'Specify each meal with its time.' : 'Indicá cada comida con su hora.') : question };
  }
  return { times, date, parts, followup };
}

const measure = /\b\d+(?:[.,]\d+)?\s*(?:kilogramos?|kg|gramos?|grams?|g|mililitros?|ml|litros?|liters?|l)\b/;

// A log explicitly segmented by the user can describe one personal recipe.
// The ingredient after “with” belongs to that recipe. Never turn a quantity
// prepared for a group, or a batch weight, into an individual serving.
function timedIngredients(event:string) {
  const recipe = /^(?:me prepare (?:un|una)|i made myself (?:a|an)) [a-z ]{1,70} (?:con|with) (?=\d)/;
  return normalize(event).trim().replace(recipe,'');
}

// Reattach quantities only when the returned name independently covers the same foods.
// Never use the prompt itself to prove that a missing or swapped meal was recognized.
export function sameMealFoods(source:string, label:string) {
  const requested=foods(source),proposed=foods(label);
  return requested.length>0&&requested.every(w=>proposed.includes(w))&&proposed.every(w=>requested.includes(w));
}

export function missingMealItems(timing: NonNullable<ReturnType<typeof mealTiming>>, actions: DataAction[]) {
  if (!timing.parts || actions.length !== timing.parts.length) return false;
  return actions.some(({ payload }, index) => {
    const present = foods(String(payload.name) + ' ' + String(payload.details ?? ''));
    const requested=foods(timing.parts![index]);
    return requested.some(item=>!present.includes(item))||present.some(item=>
      !requested.includes(item)&&timing.parts!.some(part=>foods(part).includes(item)));
  });
}

export function matchesMeals(timing: NonNullable<ReturnType<typeof mealTiming>>, actions: DataAction[]) {
  if (!timing.times || actions.length !== timing.times.length) return false;
  return actions.every(({type, payload}, i) => {
    if (type !== 'add_meal' || payload.dateStr !== timing.date || payload.time !== timing.times![i]) return false;
    const evidence = timing.parts!.length === actions.length ? timing.parts![i] : '';
    const details = String(payload.name) + ' ' + String(payload.details ?? '');
    const counts=(s:string)=>[...normalize(s).matchAll(/\b(\d+|dos|tres|cuatro|two|three|four) (huevos?|eggs?|tostadas?|toast|empanadas?|medialunas?|peras?|galletitas?|galletas?|pears?|cookies?|biscuits?)\b/g)]
      .map(([,n,w])=>String(({dos:2,tres:3,cuatro:4,two:2,three:3,four:4} as Record<string,number>)[n]??n)+w.replace(/s$/,''));
    const portion=reviewPortions(timedIngredients(evidence),[{name:String(payload.name),details:String(payload.details??''),nutrition:payload}],[],true);
    if (portion.share) return portion.status==='supported';
    const requestedCounts=counts(evidence),presentCounts=counts(details);
    if(requestedCounts.some(c=>!presentCounts.includes(c))||requestedCounts.length&&presentCounts.some(c=>!requestedCounts.includes(c)))return false;
    // Compare consumed quantities per timed event. Requiring all measures
    // avoids matching a set of numbers with ingredients in the wrong order.
    if (measure.test(normalize(evidence))) {
      return portion.status==='supported';
    }
    return true;
  });
}
