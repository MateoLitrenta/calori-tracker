import { buildCoachContext, sanitizeCoachContext, type CoachContext } from '../src/utils/coachContext.ts';
import { nutritionFact } from './coachNutrition.ts';
import { targetsOn, periodMetrics, type Revision } from '../src/utils/personalTargets.ts';
import type { DailyRecord, UserProfile } from '../src/types/index.ts';
import { coachDates } from '../src/utils/coachDates.ts';
import { roundMacroGrams, summarizeMealMacros } from '../src/lib/mealMacros.ts';
import { apiSupabase, apiFetch, mobileStagingContext } from './mobileStagingContext.ts';
import { allowed, lengthDays, localDay, historyPlan, type Plan } from './historyPlan.ts';

type Row = Pick<DailyRecord,'meals'|'workouts'> & {date:string;steps:number;water:number;knownWater?:boolean;knownSteps?:boolean;weight:number|null;
  calories:number|null;mealCount:number;workoutCount:number;protein?:number;carbs?:number;fat?:number;
  macroSummary?:{grams?:number;knownMeals:number;estimatedMeals:number}};
type Evidence = {owner:string;lo:string;hi:string;op:string;counts:number[];days:Row[];first:string|null;
  last:string|null;top:{label:string;n:number}[];targets:Revision[];profile:UserProfile;baseline:Row|null;
  awards:{type:string;day:string;target:number;registered:number}[]};

export function evidence(raw:string,p:Plan,user:string) {
  if(raw.length>1000000)throw Error('size');
  const e:Evidence=JSON.parse(raw);
  if(e.owner!==user||e.lo!==p.lo||e.hi!==p.hi||e.op!==p.op||e.counts.length!==3||
    e.counts.some((n,i)=>!Number.isInteger(n)||n<0||n>[3660,20000,10000][i])||
    e.targets.length>500||e.awards.length>50||e.top.length>5||e.days.length>3660||
    (!['lastMeal','lastWorkout','venue','foods'].includes(p.op)&&e.days.length!==e.counts[0])||
    e.days.some((r,i)=>r.date<p.lo||r.date>p.hi||(i>0&&r.date<=e.days[i-1].date))||
    (e.last&&(e.last<p.lo||e.last>p.hi))) throw Error('incomplete');
  e.days=e.days.map(d=>Object.assign({steps:0,water:0,weight:null,calories:null,mealCount:0,workoutCount:0,meals:[],workouts:[]},d,{knownWater:Number.isFinite(d.water),knownSteps:Number.isFinite(d.steps)}));
  if (p.op === 'recent' && (e.days.some(d => d.meals.length !== d.mealCount || d.workouts.length !== d.workoutCount) ||
      e.days.reduce((n,d) => n+d.mealCount, 0) !== e.counts[1] ||
      e.days.reduce((n,d) => n+d.workoutCount, 0) !== e.counts[2])) throw Error('incomplete');
  return e;
}
export function verifiedContext(e:Evidence) {
  const p=e.profile;
  if(!p||!p.age||!p.weight||!p.height||!p.sex||!p.goal)throw Error('profile');
  const records:UserProfile['records']={};
  for(const d of [...(e.baseline?[e.baseline]:[]),...e.days]){
    records[d.date]={date:new Date(d.date+'T12:00Z'),dateStr:d.date,weight:d.weight??undefined,water:d.water??0,steps:d.steps??0,
      meals:d.meals??[],workouts:d.workouts??[]};
  }
  if(!['Masculino','Femenino'].includes(p.sex))throw Error('profile');
  const context=buildCoachContext({...p,name:'',records,targetHistory:e.targets},e.hi);
  // Raw labels are only available in deterministic history replies. Keep them
  // out of developer instructions, observation builders and activity lists.
  for(const d of [context.today,...context.recentDays]) {
    for(const m of d.meals){m.description='';m.type='';m.time='';}
    for(const w of d.workouts)w.name='';
  }
  for(const d of context.historyDays){d.omittedActivities+=d.activities.length;d.activities=[];}
  return context;
}

const label=(s:string)=>s?.replace(/[<>\u0000-\u001f]/g,' ').slice(0,120);
function groupedMeals(p:Plan){
  return p.op==='foods'&&(p.group==='weekend'||p.term==='lunch'||p.term==='dinner');
}
export function answer(p:Plan,e:Evidence,en:boolean) {
  const t=(es:string,english:string)=>en?english:es;
  const missing=t('Sin evidencia registrada.','No recorded evidence.');
  const from=p.lo==='1900-01-01'?e.first:p.lo;
  const title=t('Registros sincronizados','Synced logs');
  if(!from&&p.op!=='goals')return missing;
  const prefix=title+' · '+(from??t('inicio','start'))+' – '+p.hi+' · ';
  const rows=e.days;
  if(p.nutrition){
    const d=rows.find(day=>day.date===p.hi);
    const profile=e.profile;
    if(!profile?.age||!profile.weight||!profile.height||!profile.sex||!profile.goal){
      // With no profile, a verified meal can still support intake and nutrient
      // questions. No replacement for a missing energy or target calculation.
      if(!d?.meals?.length||d.mealCount!==d.meals.length||!['intake','proteinG','fatG','carbsG'].includes(p.nutrition))return prefix+missing;
      const today={hasData:true,calories:d.meals.every(m=>Number.isFinite(m.calories))?d.calories:null,
        meals:d.meals,macros:summarizeMealMacros(d.meals)};
      return prefix+nutritionFact(p.nutrition,sanitizeCoachContext({today},p.hi),en);
    }
    return prefix+nutritionFact(p.nutrition,verifiedContext(e),en);
  }
  if(p.view==='missingMetric'&&(p.op==='protein'||p.op==='fat'||p.op==='carbs')){
    const key=p.op;
    const unknown=coachDates(p.hi,lengthDays(p.lo,p.hi)).filter(date=>
      !rows.some(d=>d.date===date&&d.mealCount>0&&Number.isFinite(d[key])));
    return prefix+(unknown.length?t('Días sin cifra verificable','Days without a verified value')+' · '+unknown.join(', '):t('Hay datos para todos los días.','All days have data.'));
  }
  if(p.view==='distance')return prefix+t('No tengo distancia verificable para ese período.','No verified distance is available for this period.');
  if(p.view==='latestActivity'){
    const latest=rows.filter(d=>d.workouts?.length).at(-1);
    if(!latest)return prefix+missing;
    return prefix+latest.date+' · '+latest.workouts.map(w=>label(w.activity)).join(', ')+
      (latest.workouts.length>1?t(' · Sin orden horario confirmado.',' · Order within the day unknown.'):'');
  }
  if(p.view==='balance'){
    if (!e.profile) return prefix+missing;
    const {target:goal,calories:energy}=verifiedContext(e).today;
    if(goal==null||energy==null)return prefix+missing;
    if(p.hypothetical){
      const balance=Math.round(goal-energy),after=balance-p.hypothetical;
      return prefix+balance+t(' kcal de saldo. Con ',' kcal left. With ')+p.hypothetical+
        t(' kcal adicionales, el saldo sería ',' more kcal, the balance would be ')+after+
        t(' kcal. No se registró nada.',' kcal. Nothing logged.');
    }
    return prefix+energy+' / '+goal+' kcal · '+Math.abs(Math.round(goal-energy))+' kcal '+
      (goal>=energy?t('restantes según lo registrado','remaining based on logs'):t('por encima de la meta','above target'));
  }
  if(p.view==='elapsed'){
    const day=p.op==='lastWorkout'?(e.last?{date:e.last}:undefined):rows.filter(r=>r.workoutCount>0).at(-1);
    return prefix+(!day?missing:day.date+' · '+(lengthDays(day.date,p.hi)-1)+t(' días desde el último registro de entrenamiento.',' days since the last logged workout.'));
  }
  if(p.view==='difference'){
    if(rows.length!==2||rows.some(d=>!d.steps))return prefix+missing;
    return prefix+rows.map(d=>d.date+' · '+d.steps+t(' pasos',' steps')).join(' / ')+
      (rows[0].steps===rows[1].steps?t(' · Empate',' · Tie'):' · ↑ '+(rows[0].steps>rows[1].steps?rows[0]:rows[1]).date);
  }
  if(p.view==='strength'){
    const count=rows.filter(d=>d.workouts.some(w=>/^(fuerza|strength)$/i.test(w.activity))).length;
    return prefix+(count?count+t(' días con fuerza registrada',' logged strength days'):missing);
  }
  if(p.view==='lastVenue'||p.view==='exception'||p.view==='missingMacros'||groupedMeals(p)){
    const totals=new Map<string,number>();
    const results:string[]=[];
    for(const d of rows){
      if(d.mealCount!==d.meals.length)return missing;
      for(const m of d.meals){
        const name=label(m.name).toLowerCase();
        if(groupedMeals(p)){
          if(p.term==='lunch'&&!/^(almuerzo|lunch)$/i.test(m.type))continue;
          if(p.term==='dinner'&&!/^(cena|dinner)$/i.test(m.type))continue;
          if(p.group==='weekend'&&![0,6].includes(new Date(d.date+'T12:00Z').getUTCDay()))continue;
          if(name)totals.set(name,(totals.get(name)??0)+1);
        }else if(p.view==='lastVenue'){
          const simple=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
          if(simple.endsWith(' en '+p.term)||simple.endsWith(' at '+p.term))results.push(d.date+' · '+label(m.name));
        }else if(/^(almuerzo|lunch)$/i.test(m.type)){
          if(p.view==='missingMacros'?[m.proteinG,m.carbsG,m.fatG].some(n=>n==null):name!==p.term)
            results.push(d.date+' · '+name);
        }
      }
    }
    if(groupedMeals(p))return prefix+(p.term?p.term+' · ':'')+([...totals].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([s,n])=>s+' × '+n).join(', ')||missing);
    if(p.view==='missingMacros')return prefix+t('Macros incompletos · ','Incomplete macros · ')+(results.slice(-5).join(' / ')||missing);
    return prefix+(results.slice(p.view==='lastVenue'?-1:-5).join(' / ')||missing);
  }
  if(p.term&&p.op!=='foods')return prefix+(e.last??missing);
  if(p.op==='foods')return prefix+(e.top.map(v=>label(v.label)+' × '+v.n).join(', ')||missing);
  if(p.op==='goals')return prefix+(e.awards.map(g=>g.day+' '+g.type+' '+g.registered+'/'+g.target).join(', ')||missing);
  if(p.op==='meals')return prefix+(rows[0]?.meals.slice(0,12).map(m=>(label(m.name)||'—')+(m.time?' · '+m.time:'')).join(', ')||missing)+
    ((rows[0]?.mealCount??0)>12?t(' (lista parcial)',' (partial list)'):'');
  if(p.point){
    const dist=(d:Row)=>Math.abs(Date.parse(d.date)-Date.parse(p.point!));
    const d=rows.filter(d=>d.weight).sort((a,b)=>dist(a)-dist(b))[0];
    return prefix+p.point+' · '+(!d?missing:(d.date===p.point?'':t('Medición cercana ','Nearest measurement '))+d.date+' · '+d.weight+' kg');
  }
  const note=t(' Solo días registrados. La cobertura puede ser parcial.',' Logged days only. Coverage may be partial.');
  const stats=(ds:Row[],a:string,b:string,span=lengthDays(a,b))=>{
    const s=periodMetrics(ds,ds.map(d=>d.date));
    const coverage=(n:number)=>' ('+n+'/'+span+' '+t('días','days')+')';
    const meals=ds.filter(d=>d.calories!==null);
    const total=p.group==='total';
    const energy=s.mealDays?(total?meals.reduce((n,d)=>n+d.calories!,0):s.averageCalories)+
      (total?' kcal':t(' kcal/día',' kcal/day'))+coverage(s.mealDays):missing;
    switch(p.op){
      case 'targets': {
        const fixed=meals.filter(d=>targetsOn(e.targets,d.date).calories!=null);
        return fixed.length?fixed.filter(d=>d.calories!>targetsOn(e.targets,d.date).calories!).length+
          t(' días sobre meta manual',' days above manual target')+coverage(fixed.length):missing;
      }
      case 'energy':
        if(p.group==='peak'){
          const peak=meals.slice().sort((x,y)=>y.calories!-x.calories!)[0];
          return peak?peak.date+' · '+peak.calories+' kcal'+coverage(meals.length):missing;
        }
        return p.group==='days'?s.mealDays+t(' días con comidas',' meal days')+coverage(s.mealDays):energy;
      case 'sessions':return s.workoutCount?s.workoutCount+t(' sesiones',' sessions')+coverage(s.workoutDays):missing;
      case 'steps':case 'water':{
        const key=p.op;
        // daily_logs defaults to zero even if the user never entered this metric.
        const known=ds.filter(d=>(key==='water'?d.knownWater:d.knownSteps)!==false&&Number.isFinite(d[key])&&d[key]>0);
        if(!known.length)return missing+(ds.some(d=>(key==='water'?d.knownWater:d.knownSteps)&&d[key]===0)
          ?t(' El cero predeterminado no confirma una medición.',' A default zero does not confirm a measurement.'):'');
        const sum=known.reduce((n,d)=>n+d[key],0);
        return (total?sum:Math.round(sum/known.length))+(key==='water'?' ml':t(' pasos',' steps'))+coverage(known.length);
      }
      case 'weight':return s.weightChange===null?missing:'Δ '+s.weightChange+' kg'+coverage(s.measurements);
      case 'protein':case 'fat':case 'carbs':{
        const key=p.op;
        const days=ds.filter(d=>d.mealCount>0);
        const count=days.reduce((n,d)=>n+d.mealCount,0);
        const known=days.flatMap(d=>{
          // The previous RPC only supplies a value for complete meal days.
          const entry=d.macroSummary ?? {grams:d[key],knownMeals:d.mealCount,estimatedMeals:0};
          const {grams,knownMeals,estimatedMeals}=entry;
          if(grams==null||!Number.isFinite(grams)||grams<0||!Number.isSafeInteger(knownMeals)||
             knownMeals<=0||knownMeals>d.mealCount||!Number.isSafeInteger(estimatedMeals)||
             estimatedMeals<0||estimatedMeals>knownMeals)return [];
          return [{date:d.date,grams,knownMeals,estimatedMeals}];
        });
        if(!known.length)return missing;
        const included=known.reduce((n,d)=>n+d.knownMeals,0);
        const partial=included<count;
        if(p.group==='peak'&&partial)return missing+t(' Hay comidas incompletas.',' Some meals are incomplete.');
        const approx=known.some(d=>d.estimatedMeals>0)?t('Aprox. ','Approx. '):'';
        const peak=known.reduce((a,b)=>a.grams>=b.grams?a:b);
        const value=p.group==='peak'?peak.date+' · '+peak.grams:
          roundMacroGrams(known.reduce((n,d)=>n+d.grams,0)/(total?1:known.length));
        return approx+value+' g'+coverage(known.length)+(partial?' · '+included+'/'+count+
          t(' comidas, datos parciales',' meals, partial data'):'');
      }
      default:return [energy,s.weightChange===null?'':'Δ '+s.weightChange+' kg'+coverage(s.measurements),
        s.workoutCount?s.workoutCount+t(' sesiones',' sessions')+coverage(s.workoutDays):'',
        s.averageSteps?s.averageSteps+t(' pasos',' steps')+coverage(s.stepDays):'',
        s.averageWater?s.averageWater+' ml'+coverage(s.waterDays):''].filter(Boolean).join(' · ');
    }
  };
  const a=from!;
  if(p.group==='weekend'){
    const avg=(weekend:boolean)=>{
      const included=(date:string)=>[0,6].includes(new Date(date+'T12:00Z').getUTCDay())===weekend;
      const days=rows.filter(d=>included(d.date));
      if(p.op==='protein'||p.op==='carbs'||p.op==='fat')
        return stats(days,a,p.hi,coachDates(p.hi,lengthDays(a,p.hi)).filter(included).length);
      const m=periodMetrics(days,days.map(d=>d.date));
      return m.mealDays?m.averageCalories+' kcal ('+m.mealDays+' '+t('días','days')+')':missing;
    };
    return prefix+t('Promedio fin de semana ','Weekend mean ')+avg(true)+t(' · Laborables ',' · Weekdays ')+avg(false)+note;
  }
  const split=p.split??(p.group==='changes'&&lengthDays(a,p.hi)>1?
    coachDates(p.hi,1,Math.floor(lengthDays(a,p.hi)/2)-1)[0]:undefined);
  const describe=(lo:string,hi:string)=>lo+' – '+hi+' · '+stats(rows.filter(d=>lo<=d.date&&d.date<=hi),lo,hi);
  return (split?title+' · '+describe(a,p.priorEnd??coachDates(split,1,1)[0])+' / '+describe(split,p.hi):prefix+stats(rows,a,p.hi))+note+(p.split?t(' Comparación descriptiva. Los períodos pueden ser parciales y las calorías no miden calidad.','Descriptive comparison only. Periods may be partial and calories do not measure quality.'):'');
}

export async function retrieve(request:Request,user:string,text:string,zone:unknown,date:string,
  tier:string|undefined,en:boolean,client?:CoachContext,windows:readonly number[]=[7],selected?:Plan,advisory=false,anchor?:string):Promise<{meal?:{name:string;type:string};unavailable?:boolean;reply?:string;context?:CoachContext;partial?:{calories:number|null;target?:number;protein?:number};foods?:string[];note?:string}|undefined> {
  const mode=process.env.CALORI_HISTORY_MODE;
  const lab=mode==='lab'&&!process.env.VERCEL&&process.env.NODE_ENV==='test'&&!!process.env.NODE_TEST_CONTEXT
    &&['localhost','127.0.0.1','[::1]'].includes(new URL(request.url).hostname);
  if(mobileStagingContext()||(!lab&&mode!=='verified'))return;
  const plan=tier??(lab?'ultra':'free');
  const refuse={unavailable:true,reply:en?'Cannot verify that range. Check dates, access and sync.':'No puedo verificar ese período. Revisá fechas, acceso y sincronización.'};
  try {
    const today=localDay(zone);
    if(today!==date)return refuse;
    const normalized=text.normalize('NFD').replace(/[\u0300-\u036f¿?!.]/g,'').toLowerCase().trim();
    const sameDay=anchor&&/\b(?:ese mismo dia|ese dia|that (?:same )?day)\b/.test(normalized)&&
      /\b(?:almorce|cene|desayune|comi|lunch|dinner|breakfast|eat)\b/.test(normalized)
      ?historyPlan(anchor,today):undefined;
    const venue= !selected&&!advisory && /^(?:lo de|lo mismo de|the usual at|same meal from) ([a-z0-9-]+(?: [a-z0-9-]+){0,2}?)(?: otra vez| de nuevo| again)?(?:,|$)/.exec(normalized);
    // Follow-up references are resolved again on the authenticated, bounded snapshot.
    const query=selected??(venue||sameDay?.view==='elapsed'?undefined:historyPlan(text,today));
    if((query===null||query?.priorEnd)&&plan==='pro'&&/\b(?:weeks ago|hace (?:\d+|dos|tres) semanas)\b/.test(normalized))
      return {unavailable:true,reply:en?'Pro covers the last 7 days. Which day in that window should I check?':'Pro permite consultar los últimos 7 días. ¿Qué día de esa ventana querés revisar?'};
    const latest=anchor&&/\b(?:most recent|latest|last one|ultima|ultimo|mas reciente)\b/.test(normalized)&&
      /\b(?:one|sesion|actividad|swim|weights|entrenamiento)\b/.test(normalized)?historyPlan(anchor,today):undefined;
    if(query===null&&latest?.op!=='sessions')return refuse;
    const depth=plan==='pro'?7:lab?60:windows.includes(30)?30:windows.includes(14)?14:7;
    const p:Plan=query??{op:'recent',lo:coachDates(today,depth)[0],hi:today,term:''};
    if(!lab&&p.lo==='1900-01-01'&&(p.view==='lastVenue'||p.view==='elapsed'||['lastWorkout','foods','venue','lastMeal'].includes(p.op)))p.lo=coachDates(today,depth)[0];
    if(!selected&&latest){
      const prior=latest;
      if(prior?.op==='sessions'&&!prior.split&&!prior.view)
        Object.assign(p,{op:'recent',lo:prior.lo,hi:prior.hi,view:'latestActivity',term:''});
    }
    const start=coachDates(today,depth)[0];
    const clipped=!lab&&plan==='ultra'&&!selected&&!p.split&&p.lo<start&&p.hi>=start&&
      /\b(?:mes pasado|last month|previous month)\b/.test(normalized)&&['water','protein','carbs','fat','steps','energy'].includes(p.op);
    if(clipped)p.lo=start;
    if(!allowed(p,today,plan,lab)||(!lab&&lengthDays(p.lo,today)>depth))return refuse;
    const {supabaseUrl,publishableKey}=apiSupabase();
    const {lo,hi,term}=p;
    const op=groupedMeals(p)?'meals':p.op;
    const endpoint=lab?'https://history.invalid':supabaseUrl;
    const res=await apiFetch(endpoint+'/rest/v1/rpc/calori_history_v1',{
      method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),
      headers:{apikey:publishableKey,Authorization:request.headers.get('Authorization')!,'Content-Type':'application/json'},
      body:JSON.stringify({op,lo,hi,term})});
    if(res.status!==200)return refuse;
    const e=evidence(await res.text(),{...p,op},user);
    const note=en?' Local changes may still be syncing.':' Puede haber cambios locales sin sincronizar.';
    if(query||p.view==='latestActivity')return {reply:answer(p,e,en)+(clipped?(en?' Only the accessible part of the month is included.':' Solo se incluye la parte del mes accesible.'):'')+(client?note:'')};
    if(sameDay?.view==='elapsed'){
      // Recompute the anchor from the owner's authorized records, never from bot text.
      const date=e.days.filter(d=>d.workouts?.some(w=>!sameDay.term||/\b(?:gym|gimnasio)\b/i.test(w.activity))).at(-1);
      if(!date)return refuse;
      const category=/almorce|lunch/.test(normalized)?/^(almuerzo|lunch)$/i:/cene|dinner/.test(normalized)?/^(cena|dinner)$/i:/desayune|breakfast/.test(normalized)?/^(desayuno|breakfast)$/i:null;
      const names=date.meals.filter(m=>!category||category.test(m.type)).map(m=>label(m.name)).filter(Boolean);
      return {reply:date.date+' · '+(names.join(', ')||(en?'No matching meal recorded.':'Sin comida registrada para esa consulta.'))};
    }
    if(venue){
      const matches=e.days.flatMap(d=>d.meals).filter(m=>typeof m.name==='string'&&
        [' en ',' at '].some(prep=>m.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().endsWith(prep+venue[1])));
      const meal=matches.at(-1);
      if(!meal||new Set(matches.map(m=>m.name)).size!==1||!/^[-\p{L}0-9 ]{2,100}$/u.test(meal.name)||
         /ignore|instruct|system|prompt|alerg|diagnos|medic|insulin/i.test(meal.name))
        return {reply:en?'Which dish did you have there?':'¿Qué plato pediste ahí?'};
      return {meal:{name:meal.name,type:meal.type||'Almuerzo'}};
    }
    const foods=advisory?e.days.find(d=>d.date===today)?.meals.slice().sort((a,b)=>(a.time??'').localeCompare(b.time??'')).slice(0,8).map(m=>label(m.name)).filter(Boolean):undefined;
    // A missing energy profile must not turn a successful authorized read into a denial.
    // Never synthesize anthropometrics or reuse metrics submitted by the client here.
    const profile=e.profile;
    if(!profile?.age||!profile.height||!profile.weight||!profile.goal||!profile.sex){
      const day=e.days.find(d=>d.date===today);
      const macros=summarizeMealMacros(day?.meals??[]);
      const nutrient=macros.nutrients.proteinG;
      const protein=nutrient.knownMeals===macros.mealCount?nutrient.grams??undefined:undefined;
      return {foods,partial:{calories:day?.meals?.every(m=>Number.isFinite(m.calories))?day.calories:null,protein}};
    }
    const context=verifiedContext(e);
    const differs=client&&(JSON.stringify(client.targets)!==JSON.stringify(context.targets)||
      JSON.stringify(client.today.macros)!==JSON.stringify(context.today.macros)||
      (['consumed','expenditure','target'] as const).some(k=>client.today[k]!==context.today[k])||
      context.historyDays.slice(-depth).some((d,i)=>{
        const local=client.historyDays.at(i-depth);
        return (['weight','steps','water','calories','workoutCount','mealCount'] as const).some(k=>local?.[k]!==d[k]);
      }));
    return {context,foods,note:differs?note:''};
  } catch {return refuse;}
}
