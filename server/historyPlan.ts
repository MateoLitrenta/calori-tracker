import { coachDates } from '../src/utils/coachDates.ts';
import { metricDates } from '../src/utils/personalTargets.ts';
import { nutritionQuery, type NutritionMetric } from './coachNutrition.ts';

export type Operation = 'recent'|'weight'|'sessions'|'lastWorkout'|'lastMeal'|'venue'|'foods'|'meals'|
  'goals'|'targets'|'energy'|'steps'|'water'|'protein'|'carbs'|'fat'|'summary';
export type Plan = {op:Operation;lo:string;hi:string;term:string;point?:string;split?:string;priorEnd?:string;hypothetical?:number;view?:'missingMetric'|'latestActivity'|'distance'|'elapsed'|'difference'|'missingMacros'|'exception'|'lastVenue'|'strength'|'balance';
  nutrition?: NutritionMetric; group?:'weekend'|'peak'|'total'|'days'|'changes'|'average'};
const dayMs = 86400000;
export const lengthDays = (lo:string,hi:string) => 1+(Date.parse(hi)-Date.parse(lo))/dayMs;
const shift = (date:string,n:number) => coachDates(date,1,-n)[0];
const valid = (s:string) => /^\d{4}-\d\d-\d\d$/.test(s) && s>='1900-01-01' && coachDates(s,1)[0]===s;
const beginning = '1900-01-01';
const months = 'enero january febrero february marzo march abril april mayo may junio june julio july agosto august septiembre september octubre october noviembre november diciembre december'.split(' ');
export function localDay(zone:unknown, now=new Date()) {
  if(typeof zone!=='string'||zone.length>64||!zone) throw Error('zone');
  return new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(now);
}
function before(date:string,n:number) {
  const d=new Date(date+'T12:00Z'),day=d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth()-n+1,0);
  d.setUTCDate(Math.min(day,d.getUTCDate()));
  return d.toISOString().slice(0,10);
}

function period(q:string,today:string) {
  q=q.replace(/\b(?:current|ongoing) (week|month)\b/g,'this $1')
    .replace(/\b(?:semana|mes) (?:actual|en curso)\b/g,m=>m.startsWith('mes')?'este mes':'esta semana');
  const dates=q.match(/\d{4}-\d{2}-\d{2}/g)??[];
  if(dates.length) return dates.length<=2 ? [dates[0],dates.at(-1)!] : [];
  if(/\d\/\d/.test(q)) return [];
  if((q.match(/\b(?:hoy|today|ayer|yesterday|este mes|this month|mes pasado|last month|esta semana|this week|last week|semana pasada)\b/g)??[]).length>1)return [];
  const week=metricDates(today,'week')[0];
  if(/ayer y anteayer|yesterday and the day before/.test(q))return [shift(today,-2),shift(today,-1)];
  if(/\b(ayer|yesterday)\b/.test(q)) return [shift(today,-1),shift(today,-1)];

  const weekdays='domingo sunday lunes monday martes tuesday miercoles wednesday jueves thursday viernes friday sabado saturday'.split(' ');
  const weekday=weekdays.findIndex(w=>q.split(' ').includes(w));
  if(weekdays.filter(w=>q.split(' ').includes(w)).length>1)return [];
  if(weekday>=0&&!/pasado|last|next|proximo|tomorrow|manana/.test(q)){
    const date=shift(today,-((new Date(today+'T12:00Z').getUTCDay()+7-Math.floor(weekday/2))%7));
    return /\b(?:desde|since|from) |\bde (?:el )?\w+ (?:para aca|hasta (?:ahora|hoy)|en adelante)\b/.test(q)?[date,today]:[date,date];
  }
  if(/viernes pasado|last friday/.test(q)){
    const d=shift(today,-((new Date(today+'T12:00Z').getUTCDay()+2)%7||7));return [d,d];
  }
  if(/semana pasada|last week/.test(q)) return [shift(week,-7),shift(week,-1)];
  if(/esta semana|this week/.test(q)) return [week,today];
  if(/mes pasado|last month/.test(q)) return [before(today.slice(0,8)+'01',1),shift(today.slice(0,8)+'01',-1)];
  if(/este mes|this month/.test(q)) return [today.slice(0,8)+'01',today];
  const rolling=/\b(\d+|tres|seis|doce|three|six|twelve) (meses|months|dias|days)\b/.exec(q);
  if(rolling){
    const n=Number(rolling[1])||(/tres|three/.test(rolling[1])?3:/six|seis/.test(rolling[1])?6:12);
    if(n<1||n>(rolling[2][0]==='m'?12:366))return [];
    const start=rolling[2][0]==='m'?before(today,n):shift(today,-n);
    return /hace | ago/.test(q)?[start,start]:[shift(start,1),today];
  }
  const year=q.match(/\b(?:19|20)\d\d\b/)?.[0];
  const m=months.findIndex(x=>q.split(' ').includes(x));
  if(m>=0){
    const month=String(1+Math.floor(m/2)).padStart(2,'0');
    const start=(year??String(+today.slice(0,4)-Number(month>today.slice(5,7))))+'-'+month+'-01';
    return [start,start.slice(0,7)===today.slice(0,7)?today:shift(before(start,-1),-1)];
  }
  if(year||/este ano|this year|last year|ano pasado/.test(q)){
    const y=year??String(+today.slice(0,4)-Number(/last year|ano pasado/.test(q)));
    return [y+'-01-01',y===today.slice(0,4)?today:y+'-12-31'];
  }
  if(/hoy|today/.test(q))return [today,today];
  if(/desde que|desde el inicio|since i|all time|ever|ultima vez|last (?:time|eat|train|work)|frecuen|most often/.test(q))return [beginning,today];
  return undefined;
}

// undefined keeps the established coach flow. null means clarify without generation.
export function historyPlan(text:string,today:string):Plan|null|undefined {
  const read = nutritionQuery(text);
  if (read) {
    const hi = read.yesterday ? shift(today,-1) : today;
    return { op:'recent', lo:read.metric === 'week' ? metricDates(hi,'week')[0] : hi, hi, term:'', nutrition:read.metric };
  }
  const q=text.normalize('NFD').replace(/[\u0300-\u036f¿?!.,]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
  if(/\b(?:hace cuantos? dias|cuantos? dias (?:desde|pasaron)|how many days since|how long ago)\b/.test(q)&&/\b(?:gym|gimnasio|sesion|workout|training|entrenamiento)\b/.test(q)&&!/\b(?:no|except|sin|never|\d+)\b/.test(q)){
    const gym=/\b(?:gym|gimnasio)\b/.test(q);
    return {op:gym?'lastWorkout':'sessions',lo:beginning,hi:today,term:gym?(q.includes('gym')?'gym':'gimnasio'):'',view:'elapsed'};
  }
  if(q==='ultima sesion registrada')return {op:'sessions',lo:beginning,hi:today,term:'',view:'elapsed'};
  if((/\b(?:quedan|faltan|restan|left|remaining|restantes|saldo|disponibles)\b/.test(q)&&/calor|kcal/.test(q)&&
      !/(ayer|yesterday|semana|week|mes|month|tomorrow|manana|\d|lunes|martes|miercoles|jueves|viernes|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday|last|anterior|pasado)/.test(q)&&
      !months.some(m=>q.split(' ').includes(m)))||
    /diferencia.*(?:meta|objetivo).*anotado/.test(q)&&/hoy/.test(q))
    return {op:'recent',lo:today,hi:today,term:'',view:'balance'};
  // One bounded hypothetical amount. Never use a client-supplied target.
  if(/\b(?:alcanz\w*|alcan\w*|margen|entraria|cabe|quedaria\w*|would|room for|fit|afford)\b/.test(q)&&/\b(?:kcal|calorias|calories)\b/.test(q)){
    const amount=/\b([1-9]\d{0,3})\s*(?:kcal|calorias|calories)\b/.exec(q);
    const dates=period(q,today);
    if(amount&&text.match(/\d+/g)?.length===1&&(!dates||dates[0]===today&&dates[1]===today)&&
       !/\b(?:ayer|yesterday|last|tomorrow|manana|pasado|previous|burn|quemar|exercise|entren\w*)\b/.test(q))
      return {op:'recent',lo:today,hi:today,term:'',view:'balance',hypothetical:Number(amount[1])};
  }
  const range=period(q.replace(/seven days/,'7 days'),today);
  const order=/(?:que (?:pedi|comi|ordene)|what did i (?:order|eat|have)) (?:la ultima vez |last time )?(?:en|at|from) ([a-z0-9-]+(?: [a-z0-9-]+){0,3})$/.exec(q);
  if(order&&/^(?:que |what )/.test(q)&&/ultima vez|last time/.test(q))return {op:'meals',lo:beginning,hi:today,term:order[1],view:'lastVenue'};
  const venue=/ultima vez que (?:fui|visite) (?:a )?([a-z0-9-]{2,32})$/.exec(q);
  if(venue&&!/gym|gimnasio/.test(q))return {op:'meals',lo:beginning,hi:today,term:venue[1],view:'lastVenue'};
  if(range?.length===2&&range[0]&&range[1]){
    const [lo,hi]=range;
    if(/ayer y anteayer|yesterday and the day before/.test(q)&&/steps|pasos/.test(q))return {op:'steps',lo,hi,term:'',view:'difference'};
    if(/lunch|almuerzo/.test(q)&&/macros/.test(q)&&/missing|falt/.test(q))return {op:'meals',lo,hi,term:'',view:'missingMacros'};
    const other=/(?:distinto de[l]? |other than )([a-z ]+?)(?: en | in |$)/.exec(q);
    if(other&&/almuerzo|lunch/.test(q))return {op:'meals',lo,hi,term:other[1],view:'exception'};
    if(/fuerza|strength/.test(q)&&/dias|days/.test(q))return {op:'recent',lo,hi,term:'',view:'strength'};
  }
  if(!range&&/\b(pasado|pasada|hace|ago|last|anterior|yesterday|previous)\b/.test(q))return null;
  const last=/(?:ultima vez que (comi|entrene)|(?:last time i (ate|trained)|last (eat|train|work out))) (.+)$/.exec(q);
  const weekend=/fines de semana|weekends/.test(q);
  const compare=/compara|compare|vs\b|versus/.test(q);
  const op:Operation|undefined=last?(/entrene|train|work out/.test(last[0])?'lastWorkout':/ (en|at) /.test(last[0])?'venue':'lastMeal')
    :/frecuen|most often/.test(q)?'foods'
    :/pase.*meta de energia|super.*(calor|kcal)|exceed.*(calor|kcal)|calorie (goal|target)|objetivo calorico/.test(q)?'targets'
    :/logros|achievements|objetivos cumpli|goals (did i (meet|achieve)|met)/.test(q)?'goals'
    :/evoluc|habitos|habits|progress|evolv/.test(q)?'summary'
    :/pesaba|peso|weigh/.test(q)?'weight'
    :/que almorce|que comi|what did i eat/.test(q)?'meals'
    :/entren|workout|train|exercis|ejercit/.test(q)?'sessions'
    :/pasos|steps/.test(q)?'steps':/agua|water/.test(q)?'water'
    :/protein/.test(q)?'protein':/grasas|\bfat\b/.test(q)?'fat':/carb/.test(q)?'carbs'
    :weekend||/calor|kcal|comiendo|eating|registre comidas|log meals/.test(q)?'energy':undefined;
  if(!range&&!weekend&&!compare&&op!=='goals'&&!(op==='targets'&&/dias|days/.test(q)))return;
  if(weekend&&op!=='energy'&&op!=='foods')return null;
  if(range?.[0]&&range[1]&&!compare&&/\b(?:distance|distancia|kilometros|kilometers|metros|meters)\b/.test(q)&&/nad[ea]|swim|swam|corr[iy]|run|ran|bici|cycl/.test(q))
    return {op:'recent',lo:range[0],hi:range[1],term:'',view:'distance'};
  if(!op)return range&&range[0]!==today?null:undefined;
  if(/faltan?|left|remaining|quedan?|need|restantes|balance/.test(q))return range?.[0]===today||!range?undefined:null;
  let [lo,hi]=range??[weekend?beginning:shift(today,-29),today];
  if(!lo||!hi||!valid(lo)||!valid(hi)||lo>hi||hi>today)return null;
  const term=op==='foods'?(/desayuno|breakfast/.test(q)?'breakfast':
    /almuerzo|lunch/.test(q)?'lunch':/cena|dinner/.test(q)?'dinner':''):last?last.at(-1)!.replace(/^(en|at) /,''):'';
  if(last&&/\b(?:no|never|didnt|didn't|nunca|excepto|without|sin)\b/.test(q))return null;
  if(last&&(!/^[a-z0-9 ]{2,60}$/.test(term)||range?.[0]!==beginning))return null;
  const plan:Plan={op,lo,hi,term};
  if(!compare&&['protein','fat','carbs'].includes(op)&&/\b(?:missing|sin dato|sin registro|no figure|no (?:protein|fat|carbs)|faltante)\b/.test(q))
    return {...plan,view:'missingMetric'};

  if(op==='weight'&&lo===hi){
    plan.point=lo;plan.lo=shift(lo,-7);plan.hi=[today,shift(lo,7)].sort()[0];
  }
  if(op==='meals'&&lo!==hi)return null;
  if(compare){
    if(!range||lengthDays(lo,hi)>366||last||weekend||plan.point||!['energy','summary','water','steps','sessions','weight'].includes(op))return null;
    plan.split=lo;
    const offset=/(?:hace (\d+|dos|tres|cuatro) semanas|(\d+|two|three|four) weeks ago)/.exec(q);
    if(offset&&/esta semana|this week/.test(q)){
      const count=offset[1]??offset[2]??'';
      const n=Number(count)||(/dos|two/.test(count)?2:/tres|three/.test(count)?3:4);
      if(n<1||n>52||count==='0')return null;
      plan.lo=shift(lo,-7*n);
      plan.priorEnd=shift(plan.lo,6);
      return plan;
    }
    plan.lo=/este mes|this month/.test(q)?before(lo,1):/esta semana|this week/.test(q)?shift(lo,-7):shift(lo,-lengthDays(lo,hi));
  }
  plan.group=weekend?'weekend':/mas calorias|most calories|mas prote|most protein|highest|mas carb|mas grasa/.test(q)?'peak':
    /\b(?:total\w*|sumame|sumar|sum|suma|acumul\w*|combined)\b/.test(q)&&!/promedio|average|mean/.test(q)?'total':/dias registre|days did i log/.test(q)?'days':op==='summary'?'changes':'average';
  return plan;
}

export function allowed(plan:Plan,today:string,tier:string,lab:boolean) {
  if(!valid(plan.lo)||!valid(plan.hi)||plan.lo>plan.hi||plan.hi>today)return false;
  const days=lengthDays(plan.lo,today);
  return (tier==='pro'||tier==='ultra')&&(days<=7||
    (tier==='ultra'&&(lab||days<=30&&!plan.split)));
}
