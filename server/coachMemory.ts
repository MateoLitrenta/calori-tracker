import { advice } from './conversation.ts';
import { apiFetch, apiSupabase, mobileStagingContext } from './mobileStagingContext.ts';
import { localDay, historyPlan } from './historyPlan.ts';
import { type DataAction } from '../src/lib/coachActions.ts';

type Category = 'food'|'sport'|'style'|'meal'|'workout';
export type Item = { id:string; category:Category; slot?:string; value:string; source:string;
  stale:boolean; day?:string; type?:string; kcal?:number; minutes?:number };
type Snapshot = { owner:string; premium:boolean; enabled:boolean; learn:boolean; revision:number; items:Item[] };
type Turn = {role:string;text:string;localTime?:string};
type Result = {sessionOnly?:boolean;reference?:{name:string;kcal:number;type:string;revision:number}; revision?:number;reply?:string;actions?:DataAction[];context?:string};
type Command = Record<string,unknown>;
type Store = (cmd:Command)=>Promise<Snapshot>;
const fold=(s:string)=>s.replace(/’/g,"'").trim().normalize('NFD').replace(/[\u0300-\u036f¿?¡!.]/g,'').toLowerCase().replace(/\s+/g,' ');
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
// Closed bilingual aliases only. User-provided strings never become patterns or slot identifiers.
const foodAliases:Record<string,string[]>={
 pescado:['fish'],pollo:['chicken'],carne:['beef'],brocoli:['broccoli'],verduras:['vegetables'],
 arroz:['rice'],cafe:['coffee'],avena:['oats'],yogur:['yogurt'],fruta:['fruit'],ensalada:['salad'],
 milanesa:[],banana:['bananas'],aceitunas:['aceituna','olive','olives'],cebolla:['cebollas','onion','onions'],
 tomate:['tomates','tomato','tomatoes'],huevo:['huevos','egg','eggs'],lentejas:['lentils','lenteja','lentil'],
 leche:['milk'],queso:['cheese'],pan:['bread'],manzana:['manzanas','apple','apples'],pera:['peras','pear','pears'],
 lacteos:['dairy','dairy products'],hongos:['mushroom','mushrooms','champinones'],ajo:['garlic'],tofu:[]
};
const aliasSlot=new Map(Object.entries(foodAliases).flatMap(([slot,other])=>[slot,...other].map(v=>[v,slot] as const)));
export function declaration(text:string){
  const raw=text.trim().replace(/[.!]+$/,'').replace(/\s+/g,' ').replace(/’/g,"'")
    .replace(/,?\s+(?:acordate|recordalo|remember that|remember it)$/i,'')
    .replace(/^(?:ten[eé] en cuenta que|keep in mind that) /i,'');
  const normalized=fold(raw);
  const q=normalized.replace(manual,'');
  const value=raw.slice(normalized.length-q.length);
  if(unsafe(value)||/^(hoy|ayer|anoche|esta vez|por ahora|today|yesterday|this time)\b/.test(q))return;
  const item=(category:Category,slot:string)=>({category,slot,value,source:manual.test(normalized)?'manual':'declared'});
  if(/^(llamame|decime|call me) [a-z]{2,24}$/.test(q))return item('style','name');
  if(/^(prefiero (?:que me respondas de forma |respuestas )?(?:breve|breves|cortas|detalladas)|respondeme (?:breve|corto)|i prefer (?:short|brief|detailed) (?:answers|replies)|keep (?:it|answers) short)$/.test(q))return item('style','length');
  const food=/^(?:(?:no )?me gusta(?:n)?|no como|evito|me encanta|prefiero|i (?:like|love|prefer|dislike|do not like|don't like|avoid|don't eat|do not eat)) (?:el |la |los |las |the )?([a-z ]{2,40})$/.exec(q);
  const slot=food&&aliasSlot.get(food[1]);
  if(slot)return item('food','food_'+slot);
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
  if(/preferenc|comid|comer|plato|cenar|cena|ceno|desayun|almorz|almuer|meriend|receta|food|meal|breakfast|lunch|dinner|recipe|snack/.test(q))return 'food';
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
  const picked=[...new Set(facts)].sort((a,b)=>Number(negative(b))-Number(negative(a))).slice(0,4);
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
  const confirmation=/^(?:confirmo|confirm|i confirm|yes,? (?:delete|remove|forget) it|si,? (?:borralo|eliminalo|olvidalo))$/.test(q)&&previous?.role==='user'&&!!bot;
  const input=confirmation?previous!.text:last.text;
  const intent=fold(input);
  if(privateTurn(intent)&&advice(intent))return {sessionOnly:true};
  if(privateTurn(intent))
    return {reply:say('No lo agregué a la memoria. El mensaje sigue en este chat.','Not added to memory. The message remains in this chat.')};
  const clear=/^(?:quiero )?borrar todos tus recuerdos$|^(?:delete|forget|erase) (?:all|everything)(?: (?:(?:my|your) )?memories)?$/.test(intent);
  const disable=/^(?:quiero )?desactivar (?:tu |la )?memoria$|^(?:turn off|disable) (?:your )?memory$/.test(intent);
  const forget=(!intent.startsWith('remove ')||/preference|memory|remember/.test(intent))&&/^(?:remove|olvidate (?:del|de)|olvida|borra|elimina|forget|delete|erase) (?:(?:el|la|los|las|the|about|mi preferencia por|my preference for) )?(.+)$/.exec(intent);
  const preferences=/\b(?:preferences|preferencias|gustos)\b/.test(intent)&&
    /\b(?:any|which|what|que|cuales|mostra\w*|list\w*)\b/.test(intent)&&
    /\b(?:saved|remember\w*|stored|record\w*|guardad\w*|tenes|recuerdas)\b/.test(intent);
  const list=preferences||/\b(?:list|show|what)\b.*\b(?:memories|preferences)\b.*(?:record|saved|remember|stored)|que (sabes|recordas|recuerdas) (?:de|sobre)|what do you (remember|know) about/.test(intent);
  const topic=preferences||list&&/preference|preferencia/.test(intent)?'food':advice(intent)?'food':topicOf(intent);
  const earlier=turns.at(confirmation?-5:-3);
  const anchor=earlier?.role==='user'?declaration(earlier.text):undefined;
  const reverse=/^(me equivoque,? ahora si me gusta|actually i like it now)$/.test(intent);
  const change=reverse&&anchor?.category==='food'?declaration('Me gusta '+anchor.slot.slice(5)):declaration(input);
  const guide=say('Revisá o corregí el recuerdo en Perfil → Memoria de CALORI.','Review or correct the memory in Profile → CALORI memory.');
  const indirect=/^(eso ya no es asi|deja de recordar eso|forget that|that is no longer true)$/.test(intent);
  const historicalOrder=/\b(?:ultima vez|last time)\b/.test(q)&&/que (?:pedi|comi|ordene)|what did i (?:order|eat|have)/.test(q);
  const recall=!historicalOrder&&/(?:te acordas|recordas|recuerdas|que pedi|what did i order|remember what i)/.test(q)&&/\b(en|at) [a-z0-9-]+/.test(q);
  const same=recall||/lo (?:mismo de siempre|de siempre|mismo que aquella vez)|the usual|same as (?:usual|last time)/.test(q);
  const follow=/^(?:si|yes)(?:,? (?:pero |but )?(?:esta vez |this time )?(?:con|with) ([a-z ]{2,30}))?$/.exec(q);
  const venue=/(?:\ben |\bat )([a-z0-9-]{2,30})\b/.exec(same&&/\b(en|at) /.test(q)?q:fold(previous?.text??''));
  const priorQuestion=/^(?:¿Fue|Was it) /.test(bot)&&follow;
  const control=clear||disable||forget||list||indirect;
  const s=await store(control?{op:'list'}:{op:'use',topic:same||priorQuestion||reverse?'food':change?.category??topic});
  const rows=s.items.filter(i=>!unsafe(i.value));
  const unavailable=say('Memoria inactiva. Podés gestionarla en Perfil.','Memory inactive. Manage it in Profile.');
  const missing=say('No tengo una referencia suficiente. ¿Qué plato pediste?','No reliable match. Which dish did you order?');
  const failed=say('No pude verificar el cambio. Revisá Memoria.','Could not verify the change. Check Memory.');
  const verified=async(cmd:Command)=>{
    const next=await store({...cmd,revision:s.revision});
    if(next.owner!==s.owner||!Number.isSafeInteger(next.revision)||next.revision!==s.revision+1)return false;
    switch(cmd.op){
      case 'save':return next.enabled&&next.premium&&next.items.some(i=>i.slot===cmd.slot&&i.value===cmd.value&&!i.stale);
      case 'edit':return next.items.some(i=>i.id===cmd.id&&i.value===cmd.value&&!i.stale);
      case 'remove': {
        if(!Array.isArray(cmd.ids)||!cmd.ids.length)return false;
        const readback=await store({op:'list'});
        return readback.owner===s.owner && readback.revision===next.revision &&
          cmd.ids.every(id=>s.items.some(i=>i.id===id)&&!next.items.some(i=>i.id===id)&&!readback.items.some(i=>i.id===id));
      }
      case 'clear':return !next.enabled&&!next.items.length;
      case 'settings':return next.enabled===false&&next.learn===false;
      default:return false;
    }
  };
  const ask=async(label:string,cmd:Command)=>{
    const prompt=label+' · '+say('Escribí «Confirmo»','Type “Confirm”')+' (v'+s.revision+').';
    if(!confirmation||bot!==prompt)return {reply:prompt};
    if(!await verified(cmd))return {reply:failed};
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
  if(/^(olvidate de lo que te dije antes|forget what i said before)$/.test(intent)){
    const hit=anchor&&rows.find(i=>i.slot===anchor.slot&&i.value===anchor.value);
    return hit?ask(say('¿Olvidar ','Forget ')+hit.value+'?',{op:'remove',ids:[hit.id]}):{reply:guide};
  }
  if(reverse&&!change||/no quiero que me recomiendes eso|don't recommend that/.test(intent))return {reply:say('¿Qué alimento querés que tenga en cuenta?', 'Which food do you mean?')};
  if(forget){
    const subject=forget[1].replace(/^(?:el|la|the|that|this|my|esa|mi) /,'').replace(/ (?:preference|memory)$/,'');
    const food=declaration('Me gusta '+subject);
    const ids=rows.filter(i=>food?i.slot===food.slot:fold(i.value).split(' ').includes(subject)).map(i=>i.id);
    if(!ids.length&&food)return {reply:say('No encontré esa preferencia guardada.','I found no saved preference for that food.')};
    if(ids.length>1)return {reply:guide};
    return ids.length?ask(say('¿Olvidar','Forget')+' '+forget[1]+' ('+ids.length+')?',{op:'remove',ids}):{reply:guide};
  }
  if(list){
    const names=rows.filter(i=>preferences?i.category==='food':topic==='style'||(topic==='food'?['food','meal']:['sport','workout']).includes(i.category));
    return {reply:names.slice(0,8).map(i=>i.value+(i.stale?' (?)':'')).join(' · ')||say('Sin recuerdos.','No memories.')};
  }
  if(!s.enabled||!s.premium)return same||priorQuestion||manual.test(intent)?{reply:unavailable}:{};
  if(change){
    const old=rows.find(i=>i.slot===change.slot);
    if(reverse&&!old)return {reply:guide};
    if(!s.learn&&change.source!=='manual')return {reply:say('Lo tendré en cuenta en este chat, sin guardarlo.','I can use that in this chat only.')};
    // Identical dislikes across locales require no edit. Keep abstention,
    // restriction and preference distinct even for the same food.
    const dislike = (value:string) => /^(?:no me gustan?|i (?:dislike|don't like|do not like)) /.test(fold(value));
    if (old && !old.stale && (old.value === change.value ||
        (change.category === 'food' && declaration(old.value)?.slot === change.slot &&
          dislike(old.value) && dislike(change.value)))) {
      return {reply:say('Ya lo recuerdo.','Already remembered.')};
    }
    if(old)return ask(old.value+' → '+change.value+'?',{op:'edit',id:old.id,value:change.value});
    if(change.source==='manual')return ask(say('¿Guardar ','Save ')+change.value+'?',{op:'save',...change,source:'manual'});
    if(!await verified({op:'save',...change}))return {reply:failed};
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
    const ref=matches.slice().sort((a,b)=>(b.day??'').localeCompare(a.day??''))[0];
    if(ref.day&&/last time|ultima vez/.test(q))return {reply:ref.value+' · '+ref.day};
    const prompt=say('¿Fue '+ref.value+' y una porción similar?','Was it '+ref.value+' and a similar portion?');
    if(!priorQuestion||bot!==prompt)return {reply:prompt,reference:{name:ref.value,kcal:ref.kcal!,type:ref.type??'Almuerzo',revision:s.revision}};
    const side=follow![1];
    if(side&&!/^(ensalada|arroz|pure|papas|salad|rice|fries)$/.test(side))return {reply:missing};
    return {reference:{name:ref.value,kcal:ref.kcal!,type:ref.type??'Almuerzo',revision:s.revision}};
  }
  // History answers already have a source of truth. Suppress optional facts
  // for explicit overrides and avoid sending contradictory advice.
  if(!advice(q)&&(historyPlan(q,today)||/\b(?:hoy no|esta vez|en vez de|instead|not today|this time|sin|without)\b/.test(q)))return {};
  return {context:relevant(rows,topic),revision:s.revision,sessionOnly:!s.learn};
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

// Conversation-only preferences are never replayed as mutations.
export const memoryBoundary=(s:string)=>/^(?:olvida(?:te)?|forget|borra|delete|erase|elimina|remove)\b/.test(fold(s));
export function sessionExclusion(turns:Turn[]){
  const question=turns.at(-2),request=turns.at(-3),answer=turns.at(-1);
  if(question?.role!=='bot'||request?.role!=='user'||answer?.role!=='user'||
     !/no quiero que me recomiendes eso|don't recommend that/.test(fold(request.text))||
     !/^(?:¿Qué alimento querés|Which food)/i.test(question.text))return;
  const item=/^(?:me referia (?:al?|a la)|i meant) (?:el |la |the )?([a-z ]+)$/.exec(fold(answer.text));
  return item?declaration('Evito '+item[1]):undefined;
}
export function sessionFoods(turns:Turn[]) {
 const facts=new Map<string,string>();
 let previous:string|undefined;
 for(const [n,t] of turns.entries()){
   if(t.role!=='user')continue;
   if(memoryBoundary(t.text))facts.clear();
   if(n===turns.length-1){
     for(const [,food] of fold(t.text).matchAll(/\b(?:sin (?:usar )?|no quiero |evitar |without |no |avoid )([a-z]+)\b/g)){
       const key=aliasSlot.get(food);
       if(key)facts.set('food_'+key,'Evito '+food);
     }
   }
   const d=declaration(t.text)??sessionExclusion(turns.slice(Math.max(0,n-2),n+1));
   if(previous&&/^(me equivoque,? ahora si me gusta|actually i like it now)$/.test(fold(t.text)))facts.delete(previous);
   previous=d?.category==='food'?d.slot:undefined;
   if(d?.category==='food'&&(!facts.has(d.slot)||declaration(t.text)))facts.set(d.slot,d.value);
 }
 return [...facts.values()].slice(-4);
}
const exclusions:Record<string,string>={
 ...Object.fromEntries(Object.entries(foodAliases).map(([key,names])=>[key,[key,...names].join('|')])),
 lacteos:'lacteos?|dairy|milk|leche|queso|cheese|yogur|yogurt|butter|manteca',
 pescado:'pescados?|fish|salmon|merluza|hake|tuna|atun|trout|trucha|sardines?|sardinas?',
 pollo:'pollo|chicken',carne:'carne|beef|steak',brocoli:'brocoli|broccoli',verduras:'verduras?|vegetables?',
 arroz:'arroz|rice',cafe:'cafe|coffee',avena:'avena|oats?',yogur:'yogur|yogurt',fruta:'fruta|fruit',ensalada:'ensalada|salad'
};
const negative=(value:string)=>/(no me gusta|no como|evito|dislike|don't|do not|avoid)/.test(fold(value));
export function conflicts(reply:string,context?:string){
 if(!context)return false;
 const q=fold(reply);
 return (JSON.parse(context) as string[]).some(value=>{
   const item=declaration(value);
   if(item?.category!=='food'||!negative(value))return false;
   const key=item.slot.slice(5);
   const re=new RegExp('\\b(?:'+(exclusions[key]??key)+')\\b','g');
   // Only mask a named plant alternative for ordinary food preferences.
   const candidate=(key==='lacteos'||key==='leche')&&!/alerg|allerg|intoleran|medic/.test(fold(context)+' '+q)
     ?q.replace(/\b(?:leche (?:vegetal|de (?:avena|soja|soya|almendras?|arroz|coco))|(?:oat|soy|soya|almond|rice|coconut|plant[- ]based) milk)\b/g,
         m=>' '.repeat(m.length)):q;
   return [...candidate.matchAll(re)].some(m=>!/(?:sin|without|no|evitar|evitas|evitando|avoid|avoiding|no comes|no como|don't eat|do not eat|don't like|dislike) (?:el |la |the )?$/.test(q.slice(0,m.index)));
 });
}
export const unverifiedClaim=(reply:string)=>/\b(?:borre|elimine|tome nota|i (?:deleted|removed)|memory deleted|guard[eé]|recordar[eé]|lo tendre presente|lo voy a recordar|quedo guardado|lo he guardado|memoria actualizada|i(?:'ve| have)? (?:saved|stored|remembered)|i(?:'ll| will) (?:remember|keep in mind)|saved to memory|memory updated|noted for (?:the )?future)\b/.test(fold(reply));
