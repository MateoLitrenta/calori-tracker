import { apiFetch, apiSupabase, mobileStagingContext } from './mobileStagingContext.ts';
import { localDay, historyPlan } from './historyPlan.ts';
import { validActions, type DataAction } from '../src/lib/coachActions.ts';

type Category = 'food'|'sport'|'style'|'meal'|'workout';
export type Item = { id:string; category:Category; slot?:string; value:string; source:string;
  stale:boolean; day?:string; type?:string; kcal?:number; minutes?:number };
type Snapshot = { owner:string; premium:boolean; enabled:boolean; learn:boolean; revision:number; items:Item[] };
type Turn = {role:string;text:string;localTime?:string};
type Result = {reply?:string;actions?:DataAction[];context?:string};
type Command = Record<string,unknown>;
type Store = (cmd:Command)=>Promise<Snapshot>;
const fold=(s:string)=>s.trim().normalize('NFD').replace(/[\u0300-\u036f¿?¡!.]/g,'').toLowerCase().replace(/\s+/g,' ');
const unsafe=(s:string)=>!s||s.length>120||/[^\p{L}\d ,.'’-]/u.test(s)||
  /alerg|allerg|diabet|diagn|medic|pastill|insulin|asma|asthma|lesion|injur|cancer|dolor|pain|embaraz|pregnan|depres|anorex|bulim|celiac|intoler|tratamiento|ansiedad|anxiety|ignore|ignora|system|sistema|prompt|instruction|instruccion|rules|reglas|override|forget|olvida|token|password|https|admin|ejecut|execute/.test(fold(s));

export const memoryEnabled=()=>!mobileStagingContext()&&process.env.CALORI_MEMORY_ENABLED==='true';
export async function memoryRPC(request:Request,user:string,cmd:Command):Promise<Snapshot>{
  if(!memoryEnabled())throw Error('disabled');
  const {supabaseUrl,publishableKey}=apiSupabase();
  const r=await apiFetch(supabaseUrl+'/rest/v1/rpc/calori_memory_v1',{
    method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),
    headers:{Authorization:request.headers.get('Authorization')!,apikey:publishableKey,'Content-Type':'application/json'},
    body:JSON.stringify({cmd})});
  if(r.status!==200)throw Error('unavailable');
  const s=await r.json() as Snapshot;
  if(s.owner!==user||!Array.isArray(s.items)||s.items.length>260)throw Error('invalid');
  return s;
}

const manual=/^(?:acordate de que |recorda que |recuerda que |remember (?:that )?)/;

// Only carry a place explicitly present in the user's text to the editable
// preview. The insert trigger still requires consent and a confirmed log.
export function mealAtVenue(text:string,name:string){
  const place=/\b(en|at) ([\p{L}0-9-]{2,30})[.!]?$/iu.exec(text.trim());
  if(!place||!name||unsafe(name)||unsafe(place[2])||!/^\p{Lu}/u.test(place[2])||
    /\b(en|at) \S+$/i.test(name)||!/\b(almorc[eé]|com[ií]|cen[eé]|desayun[eé]|ate|had|ordered)\b/iu.test(fold(text)))return name;
  return name+' '+place[1]+' '+place[2];
}
export function declaration(text:string){
  const raw=text.trim().replace(/[.!]+$/,'').replace(/\s+/g,' ');
  const normalized=fold(raw);
  const q=normalized.replace(manual,'');
  const value=raw.slice(normalized.length-q.length);
  if(unsafe(value)||/^(hoy|ayer|anoche|esta vez|por ahora|today|yesterday|this time)\b/.test(q))return;
  const item=(category:Category,slot:string)=>({category,slot,value,source:manual.test(normalized)?'manual':'declared'});
  if(/^(llamame|decime|call me) [a-z]{2,24}$/.test(q))return item('style','name');
  if(/^(prefiero (?:que me respondas de forma |respuestas )?(?:breve|breves|cortas|detalladas)|respondeme (?:breve|corto)|i prefer (?:short|brief|detailed) (?:answers|replies)|keep (?:it|answers) short)$/.test(q))return item('style','length');
  const food=/^(?:(?:no )?me gusta(?:n)?|me encanta|prefiero|i (?:like|love|prefer|dislike|do not like|don't like)) (?:el |la |los |las |the )?([a-z ]{2,40})$/.exec(q);
  if(food&&/^(?:pescado|pollo|carne|milanesa|brocoli|verduras|arroz|cafe|avena|yogur|fruta|ensalada|banana|fish|chicken|salad|beef|rice|fruit|coffee|yogurt|oats|broccoli|vegetables)$/.test(food[1]))
    return item('food','food_'+(({'fish':'pescado','chicken':'pollo','beef':'carne','rice':'arroz','coffee':'cafe','vegetables':'verduras','salad':'ensalada','oats':'avena','yogurt':'yogur','fruit':'fruta','broccoli':'brocoli'} as Record<string,string>)[food[1]]??food[1]));
  if(/^(mi (?:marca|producto|porcion|acompanamiento) habitual (?:es|son)|my usual (?:brand|product|portion|side) is) [a-z0-9 ]{2,35}$/.test(q)&&manual.test(normalized))
    return item('food','usual_'+q.split(' ')[q.startsWith('my')?2:1]);
  if(/^(?:(?:generalmente|normalmente|usualmente) )?tengo \d{1,3} minutos para entrenar$|^i (?:usually )?have \d{1,3} minutes to (train|work out)$/.test(q))return item('sport','duration');
  if(/^(?:en casa tengo|tengo en casa|i have) (?:dos |two |[1-9] )?(?:mancuernas|bandas|pesas|dumbbells|weights|bands)(?: at home)?$/.test(q))return item('sport','equipment');
  const sport=/^(?:juego al |practico |entreno |i play |i train |i do )(futbol|tenis|fuerza|yoga|tennis|soccer|football|strength)(?: (?:los |on )?(?:lunes|martes|miercoles|jueves|viernes|sabados|domingos|(?:mon|tues|wednes|thurs|fri|satur|sun)days)| (?:dos|tres|cuatro|\d) veces por semana| (?:twice|three times) a week| a las \d\d?(?: hs)?| at \d\d? (?:am|pm))$/.exec(q);
  if(sport)return item('sport','sport_'+sport[1]);
  const gym=/^(?:ya no voy al gimnasio los [a-z]+,? ahora |i no longer go to the gym on [a-z]+,? now )?(?:voy (?:al gimnasio )?los |i go (?:to the gym )?on )(lunes|martes|miercoles|jueves|viernes|sabados|domingos|(?:mon|tues|wednes|thurs|fri|satur|sun)days)$/.exec(q);
  if(gym&&/gimnasio|gym/.test(q))return {...item('sport','gym'),value:(q.includes('gym')?'Gym on ':'Gimnasio los ')+gym[1]};
}

export function topicOf(q:string){
  if(/entren|deport|gimnasio|futbol|rutina|equip|workout|sport|train|gym|exercise|strength/.test(q))return 'sport';
  if(/comid|comer|plato|cenar|cena|ceno|desayun|almorz|almuer|meriend|receta|food|meal|breakfast|lunch|dinner|recipe|snack/.test(q))return 'food';
  return 'style';
}

// No free text goes into system instructions. Only recognized declarations and
// repeated observations on distinct days are eligible for the user data part.
export function relevant(items:Item[],topic:string){
  const rows=items.filter(i=>!i.stale&&!unsafe(i.value));
  const facts:string[]=[];
  for(const i of rows){
    if(i.category===topic||i.category==='style'){
      if(declaration(i.value)||declaration('Recordá que '+i.value)||/^Gimnasio los \w+$|^Gym on \w+$/.test(i.value))facts.push(i.value);
    }
    if((i.category==='meal'&&topic==='food')||(i.category==='workout'&&topic==='sport')){
      const observed=rows.filter(j=>i.category===j.category&&fold(i.value)===fold(j.value)&&j.day);
      const days=new Set(observed.map(j=>j.day));
      if(days.size<3)continue;
      const duration=i.minutes&&observed.every(j=>j.minutes===i.minutes)?' ('+i.minutes+' min)':'';
      const dayNames=new Set(observed.map(j=>new Date(j.day!+'T12:00Z').getUTCDay()));
      const weekday=dayNames.size===1?' weekday '+[...dayNames][0]+' (Sunday=0)':'';
      facts.push('Observed on '+days.size+' dates: '+i.value+duration+weekday);
    }
  }
  const picked=[...new Set(facts)].slice(0,4);
  while(JSON.stringify(picked).length>600)picked.pop();
  return picked.length?JSON.stringify(picked):undefined;
}

export const privateTurn=(text:string)=>/no guardes|no recuerdes|don't (save|remember)|do not (save|remember)/.test(fold(text));

export async function memoryTurn(turns:Turn[],en:boolean,today:string,store:Store):Promise<Result>{
  const say=(es:string,english:string)=>en?english:es;
  const last=turns.at(-1)!;
  const prev=turns.at(-2);
  const q=fold(last.text);
  const bot=prev?.role==='bot'?prev.text:'';
  const previous=turns.at(-3);
  const confirmation=/^(confirmo|confirm|i confirm)$/.test(q)&&previous?.role==='user'&&!!bot;
  const input=confirmation?previous!.text:last.text;
  const intent=fold(input);
  if(privateTurn(intent))
    return {reply:say('No lo agregué a la memoria. El mensaje sigue en este chat.','Not added to memory. The message remains in this chat.')};
  const clear=/^(?:quiero )?borrar todos tus recuerdos$|^(?:delete|forget|erase) (?:all|everything)(?: (?:(?:my|your) )?memories)?$/.test(intent);
  const disable=/^(?:quiero )?desactivar (?:tu |la )?memoria$|^(?:turn off|disable) (?:your )?memory$/.test(intent);
  const forget=/^(?:olvidate de|olvida|forget) (.+)$/.exec(intent);
  const list=/que (sabes|recordas|recuerdas) (?:de|sobre)|what do you (remember|know) about/.test(intent);
  const topic=topicOf(intent);
  const change=declaration(input);
  const guide=say('Revisá o corregí el recuerdo en Perfil → Memoria de CALORI.','Review or correct the memory in Profile → CALORI memory.');
  const indirect=/^(eso ya no es asi|deja de recordar eso|forget that|that is no longer true)$/.test(intent);
  const same=/lo (?:mismo de siempre|de siempre)|the usual|same as (?:usual|last time)/.test(q);
  const follow=/^(?:si|yes)(?:,? (?:pero |but )?(?:esta vez |this time )?(?:con|with) ([a-z ]{2,30}))?$/.exec(q);
  const venue=/(?:\ben |\bat )([a-z0-9-]{2,30})\b/.exec(same?q:fold(previous?.text??''));
  const priorQuestion=/^(?:¿Fue|Was it) /.test(bot)&&follow;
  const control=clear||disable||forget||list||indirect;
  const s=await store(control?{op:'list'}:{op:'use',topic:same||priorQuestion?'food':change?.category??topic});
  const rows=s.items.filter(i=>!unsafe(i.value));
  const unavailable=say('Memoria inactiva. Podés gestionarla en Perfil.','Memory inactive. Manage it in Profile.');
  const missing=say('No tengo una referencia suficiente. ¿Qué plato pediste?','No reliable match. Which dish did you order?');
  const ask=async(label:string,cmd:Command)=>{
    const prompt=label+' · '+say('Escribí «Confirmo»','Type “Confirm”')+' (v'+s.revision+').';
    if(!confirmation||bot!==prompt)return {reply:prompt};
    await store({...cmd,revision:s.revision});
    return {reply:say('Memoria actualizada. Tus registros no cambiaron.','Memory updated. Logs unchanged.')};
  };
  if(clear)return ask(say('¿Borrar todos los recuerdos y desactivar la memoria?','Delete all memories and disable memory?'),{op:'clear'});
  if(disable)return ask(say('¿Pausar uso y aprendizaje?','Pause use and learning?'),{op:'settings',enabled:false,learn:false});
  if(indirect){
    const reference=confirmation?turns.at(-4):prev;
    const candidates=rows.filter(i=>reference?.role==='bot'&&i.value===reference.text);
    if(candidates.length!==1)return {reply:guide};
    const i=candidates[0];
    return ask(say('¿Olvidar ','Forget ')+i.value+'?',{op:'remove',ids:[i.id]});
  }
  if(forget){
    const ids=rows.filter(i=>fold(i.value).split(' ').includes(forget[1])).map(i=>i.id);
    return ids.length?ask(say('¿Olvidar','Forget')+' '+forget[1]+' ('+ids.length+')?',{op:'remove',ids}):{reply:guide};
  }
  if(list){
    const names=rows.filter(i=>topic==='style'||(topic==='food'?['food','meal']:['sport','workout']).includes(i.category));
    return {reply:names.slice(0,8).map(i=>i.value+(i.stale?' (?)':'')).join(' · ')||say('Sin recuerdos.','No memories.')};
  }
  if(!s.enabled||!s.premium)return same||priorQuestion||manual.test(intent)?{reply:unavailable}:{};
  if(change){
    const old=rows.find(i=>i.slot===change.slot);
    if(!s.learn&&change.source!=='manual')return {};
    if(old?.value===change.value&&!old.stale)return {reply:say('Ya lo recuerdo.','Already remembered.')};
    if(old)return ask(old.value+' → '+change.value+'?',{op:'edit',id:old.id,value:change.value});
    if(change.source==='manual')return ask(say('¿Guardar ','Save ')+change.value+'?',{op:'save',...change,source:'manual'});
    await store({op:'save',...change,revision:s.revision});
    return {reply:say('Guardado en Memoria de CALORI.','Saved in CALORI memory.')};
  }
  if(manual.test(intent))return {reply:say('No guardé esa información.','I did not save that information.')};
  if(same||priorQuestion){
    if(!venue)return {reply:missing};
    const matches=rows.filter(i=>i.category==='meal'&&!i.stale&&i.kcal&&
      [' en ',' at '].some(prep=>fold(i.value).endsWith(prep+venue[1])));
    if(!matches.length)return {reply:missing};
    if(new Set(matches.map(i=>fold(i.value))).size>1)return {reply:say('¿Cuál de estos platos? ','Which dish? ')+
      [...new Set(matches.map(i=>i.value))].slice(0,3).join(' / ')};
    const ref=matches[0];
    const prompt=say('¿Fue '+ref.value+' y una porción similar?','Was it '+ref.value+' and a similar portion?');
    if(!priorQuestion||bot!==prompt)return {reply:prompt};
    const side=follow![1];
    if(side&&!/^(ensalada|arroz|pure|papas|salad|rice|fries)$/.test(side))return {reply:missing};
    const name=side?ref.value.replace(/(?: con | with )(.+?)(?= (?:en|at) [^ ]+$)/i,en?' with '+side:' con '+side):ref.value;
    if(side&&name===ref.value)return {reply:missing};
    const note=say('Estimación anterior sin recalcular. Revisá calorías, porción y hora antes de confirmar.','Previous estimate, not recalculated. Check calories, portion and time before confirming.');
    const actions=validActions([{type:'add_meal',estimated:true,payload:{name,details:note,calories:ref.kcal,type:ref.type,dateStr:today,time:last.localTime}}],today);
    return {reply:actions.length?note:missing,actions};
  }
  // History answers already have a source of truth. Suppress optional facts
  // for explicit overrides and avoid sending contradictory advice.
  if(historyPlan(q,today)||/\b(?:hoy no|esta vez|en vez de|instead|not today|this time|sin|without)\b/.test(q))return {};
  return {context:relevant(rows,topic)};
}

export async function runMemory(request:Request,user:string,turns:Turn[],en:boolean,date:string,zone:unknown):Promise<Result>{
  if(!memoryEnabled())return {};
  try{
    if(localDay(zone)!==date)throw Error('date');
    return await memoryTurn(turns,en,date,c=>memoryRPC(request,user,c));
  }catch{
    return {reply:en?'Memory unavailable. Refresh before retrying.':'Memoria no disponible. Actualizá antes de reintentar.'};
  }
}
