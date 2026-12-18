import { dailyEnergy } from '../utils/helpers.ts';
import { civilDate } from '../utils/profileWeight.ts';
import type { UserProfile } from '../types/index.ts';

export type Answers = {
  goal: 'lose'|'maintain'|'gain'|'habits'; name:string; sex:'Masculino'|'Femenino'; birth:string;
  height:number; weight:number; target?:number; activity:'low'|'light'|'moderate'|'high';
  frequency:'none'|'few'|'regular'|'often'; sports:string[]; diet:string; extras:string[];
  barriers:string[]; pace:string; coach:string[]; reminders:boolean; consent:true;
};
export type Draft = {answers:Partial<Answers>;step:string;nonce:string;expires:number;bound?:boolean};
export const choices = {
  goal:['lose','maintain','gain','habits'], sex:['Femenino','Masculino'],
  activity:['low','light','moderate','high'], frequency:['none','few','regular','often'],
  sports:['gym','running','football','walking','cycling','swimming','tennis','padel','other','none'],
  diet:['omnivore','vegetarian','vegan','mediterranean','other','any'],
  extras:['plant','quick','homemade','budget'],
  barriers:['consistency','food','portion','time','goals','progress'],
  pace:['gentle','steady','structured'], coach:['motivate','food','progress','training','goals']
};
export type Question = keyof typeof choices;
export const weightGoal=(a:Partial<Answers>)=>a.goal==='gain'||a.goal==='lose';
export function pathFor(a:Partial<Answers>){
  return ['welcome','goal','personal','birth','height','weight',...(weightGoal(a)?['target']:[]),
    'activity','frequency',...(a.frequency==='none'?[]:['sports']),'diet','barriers','pace','coach',
    'prepare','summary','reminders','account','email'];
}
export function updateAnswers(a:Partial<Answers>,patch:Partial<Answers>){
  const result={...a,...patch};
  if(!weightGoal(result)||result.goal!==a.goal)delete result.target;
  if(result.frequency==='none')result.sports=['none'];
  else if(result.sports?.includes('none'))result.sports=[];
  return result;
}
export function ageOn(date:string,now=civilDate(new Date())){
  if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||
     new Date(date).toISOString().slice(0,10)!==date||date>now)return null;
  return +now.slice(0,4)-Number(date.slice(0,4))-Number(now.slice(5)<date.slice(5));
}
export const roundTenth=(n:number)=>Math.round(n*10)/10;
export const pounds=(kg:number)=>roundTenth(kg/0.45359237);
export const kilos=(lb:number)=>roundTenth(lb*0.45359237);
export const inches=(cm:number)=>Math.round(cm/2.54);
export const centimeters=(ft:number,inch:number)=>Math.round((ft*12+inch)*2.54);
const multi=(v:unknown,k:Question,min=1)=>Array.isArray(v)&&v.length>=min&&new Set(v).size===v.length&&v.every(x=>choices[k].includes(x));
const validKg=(n?:number)=>typeof n==='number'&&n>=25&&n<=300&&roundTenth(n)===n;
export function ready(step:string,a:Partial<Answers>){
  switch(step){
    case 'personal':return typeof a.name==='string'&&a.name.trim().length>0&&a.name.length<=48&&
      !/[<>\p{Cc}]/u.test(a.name)&&choices.sex.includes(a.sex??'');
    case 'birth':{const age=ageOn(a.birth??'');return age!==null&&age>=18&&age<=120;}
    case 'height':return Number.isInteger(a.height)&&a.height!>=90&&a.height!<=240;
    case 'weight':return validKg(a.weight);
    case 'target':return weightGoal(a)&&validKg(a.weight)&&validKg(a.target)&&(a.goal==='gain'?a.target!>a.weight!:a.target!<a.weight!);
    case 'sports':return multi(a.sports,'sports')&&!a.sports!.includes('none');
    case 'diet':return choices.diet.includes(a.diet??'')&&multi(a.extras,'extras',0);
    case 'coach':case 'barriers':return multi(a[step],step);
    case 'reminders':return typeof a.reminders==='boolean';
    case 'account':case 'email':return a.consent===true;
    case 'goal':case 'activity':case 'pace':case 'frequency':return choices[step].includes(a[step]??'');
    default:return ['welcome','summary','prepare'].includes(step);
  }
}
const ttl=48*60*60*1000;
const answerKeys=new Set([...Object.keys(choices),'name','birth','height','weight','target','reminders','consent']);
function validDraft(d:Draft){
  const now=Date.now();
  return !!d?.answers&&typeof d.answers==='object'&&!Array.isArray(d.answers)&&
    Object.keys(d.answers).every(k=>answerKeys.has(k))&&
    Object.keys(d).every(k=>['answers','step','nonce','expires','bound'].includes(k))&&
    (d.bound===undefined||typeof d.bound==='boolean')&&
    Number.isSafeInteger(d.expires)&&d.expires>now&&d.expires<=now+ttl&&
    typeof d.nonce==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(d.nonce)&&
    (d.step==='confirm'||pathFor(d.answers).includes(d.step));
}
export function validated(d:Draft):Answers|null{
  if(!validDraft(d))return null;

  const a=d.answers;
  if(!pathFor(a).every(step=>ready(step,a))||(!weightGoal(a)&&a.target!==undefined)||
    (a.frequency==='none'&&(!Array.isArray(a.sports)||a.sports.length!==1||a.sports[0]!=='none')))return null;
  return {...a,name:a.name!.trim()} as Answers;
}
export function summarize(a:Answers){
  const profile:UserProfile={id:'preview',name:a.name,age:ageOn(a.birth)!,sex:a.sex,height:a.height,
    weight:a.weight,goal:a.goal==='lose'?'Déficit':a.goal==='gain'?'Superávit':'Mantenimiento',
    activity:a.activity==='low'?'Sedentario':a.activity==='light'?'Moderado':'Activo',records:{}};
  const { expenditure, target } = dailyEnergy(weightGoal(a) && a.target !== undefined
    ? { ...profile, targetHistory: [{ version: 0, day: civilDate(new Date()), values: { weight: a.target } }] }
    : profile);
  return {profile,expenditure,target};
}


export function newDraft(nonce=crypto.randomUUID() as string):Draft{
  return {nonce,expires:Date.now()+ttl,answers:{extras:[]},step:'welcome'};
}
// Keep the non-extractable key and ciphertext in one transaction. This protects
// against plaintext storage inspection, not another script running in this origin.
type Envelope={iv:Uint8Array;key:CryptoKey;payload:ArrayBuffer;nonce:string;expires:number};
function vault(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('calori-registration-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('draft');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=req.onblocked=()=>reject(Error('Storage unavailable'));
  });
}
async function access(change?:(store:IDBObjectStore,current?:Envelope)=>void){
  const db=await vault();
  try{
    return await new Promise<Envelope|undefined>((resolve,reject)=>{
      const tx=db.transaction('draft',change?'readwrite':'readonly');
      const store=tx.objectStore('draft');
      const read=store.get('current');
      read.onsuccess=()=>change?.(store,read.result);
      tx.oncomplete=()=>resolve(read.result);
      tx.onabort=()=>reject(Error('Storage unavailable'));
    });
  }finally{db.close();}
}
let pending=Promise.resolve();
function serialize(fn:()=>Promise<void>){
  const task=pending.then(fn);
  pending=task.catch(()=>{});
  return task;
}
export function clearDraft(nonce?:string){
  return serialize(async()=>{await access((store,c)=>{if(!nonce||c?.nonce===nonce)store.delete('current');});});
}
export function writeDraft(d:Draft){
  return serialize(async()=>{
    if(!validDraft(d))throw Error('Invalid or expired draft');
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(d)));
    await access((store,c)=>{
      if(c&&c.nonce!==d.nonce&&c.expires>Date.now()){store.transaction.abort();return;}
      store.put({iv,key,payload,nonce:d.nonce,expires:d.expires},'current');
    });
  });
}
export async function readDraft():Promise<Draft|null>{
  await pending;
  const c=await access();
  if(!c)return null;
  try{
    if(c.expires<=Date.now())throw Error();
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(c.iv)},c.key,c.payload);
    const draft:Draft=JSON.parse(new TextDecoder().decode(raw));
    if(!validDraft(draft)||draft.nonce!==c.nonce||draft.expires!==c.expires)throw Error();
    return draft;
  }catch{
    await clearDraft(c.nonce);
    return null;
  }
}
