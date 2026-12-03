import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { globalSupabase, installGlobalFixture } from '../fitness-global/fixture.mjs';

// Local browser QA only. This server does not launch or control a browser.
// App, HomeView, DailyPanel, Heatmap, ChartsView and CSS are product sources.
// Auth, record writer, Storage and AI are isolated synthetic boundaries.
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const safariForms = process.argv.includes('--safari-forms');
const mealFlow = safariForms || process.argv.includes('--meal-flow');
const historyData = process.argv.includes('--history-data');
const compactHabits = process.argv.includes('--compact-habits');
const homeComposition = historyData || compactHabits || process.argv.includes('--home-composition');
const navigationPolish = homeComposition || process.argv.includes('--navigation-polish');
const homeControls = navigationPolish || process.argv.includes('--home-controls');
const visual = process.argv.includes('--visual');
const stage4 = process.argv.includes('--stage4');
const stage3 = process.argv.includes('--stage3');
const stage2 = process.argv.includes('--stage2');
const stage1 = stage2 || process.argv.includes('--stage1');
const stage1Cases = stage1 ? (await import('../ux-stage1/fixture.mjs')).cases : null;
const beforeGlobal = process.argv.includes('--before-global');
const bilingualViews = process.argv.includes('--i18n-internal');
const goalLifecycleQA = bilingualViews || process.argv.includes('--coach-3f');
const globalQA = goalLifecycleQA || homeControls || mealFlow || visual || stage4 || stage3 || stage1 || beforeGlobal || process.argv.includes('--global');
const beforeFitness = process.argv.includes('--before-fitness');
const fitness = beforeFitness || process.argv.includes('--fitness');
const beforeRefinement = process.argv.includes('--before-refinement');
const refinement = beforeRefinement || process.argv.includes('--refinement');
const glassHome2EIteration = process.argv.find(arg => arg.startsWith('--glass-home-2e-v2='))?.split('=')[1];
assert.ok(!glassHome2EIteration || ['production', 'first', 'second'].includes(glassHome2EIteration));
const glassHome2EV3 = process.argv.find(arg => arg.startsWith('--glass-home-2e-v3='))?.split('=')[1];
const glassV3Sources = { first: 'bc34cbb574434e418ac03eb0b43d9ca0335910bf', second: '7f966511dfc101fb432d650b27772ddb2ecde27b', third: null };
assert.ok(!glassHome2EV3 || Object.hasOwn(glassV3Sources, glassHome2EV3));
const opticalArg = process.argv.find(arg => /^--glass-(?:home-(?:2e-v[45]|2f)|coach-3(?:[abe]|c1?))=/.test(arg));
const coachGlass = opticalArg?.startsWith('--glass-coach-');
const composerStudy = opticalArg?.startsWith('--glass-coach-3b=');
const coachRefinement = opticalArg?.startsWith('--glass-coach-3c1=');
const coachOpening = opticalArg?.startsWith('--glass-coach-3e=');
const shapeStudy = opticalArg?.startsWith('--glass-home-2f=');
const sessionPolish = shapeStudy || opticalArg?.startsWith('--glass-home-2e-v5=');
const opticalStage = opticalArg?.split('=')[1];
assert.ok(!opticalStage || ['before', 'after'].includes(opticalStage));
const before = opticalStage === 'before' || Boolean(glassV3Sources[glassHome2EV3]) || glassHome2EIteration === 'production' || glassHome2EIteration === 'first' || process.argv.includes('--before') || beforeRefinement || beforeFitness || beforeGlobal;
const auditNovember = process.argv.includes('--audit-november');
const coachNovember = process.argv.includes('--coach-november');
const dataNovember = process.argv.includes('--data-november');
const profileNovember = process.argv.includes('--profile-november');
const iphoneNovember = process.argv.includes('--iphone-noviembre');
const liquidGlass = coachGlass || process.argv.includes('--liquid-glass');
const glassIteration2 = liquidGlass && process.argv.includes('--glass-iteration-2');
const glassFinal = liquidGlass && process.argv.includes('--glass-final');
const glassProfile = liquidGlass && process.argv.includes('--glass-profile');
const glassHome = liquidGlass && process.argv.includes('--glass-home');
const glassNavLift = liquidGlass && process.argv.includes('--glass-nav-lift');
const glassHome2B = liquidGlass && process.argv.includes('--glass-home-2b');
const glassHome2E = !!opticalStage || !!glassHome2EV3 || !!glassHome2EIteration || (liquidGlass && process.argv.includes('--glass-home-2e'));
const weightCurrent = process.argv.includes('--weight-current');
const base = opticalArg?.startsWith('--glass-coach-3c=') ? '250c6d0d2a569e3f4e05b387f5cc2f5079cd6a08' : composerStudy ? 'e3d51bc374cc1a13b878ec3ae0bd1a065f4aa882' : coachGlass ? 'ecc27b5fac49c6f8bbbcba118eef200b0bef28c0' : shapeStudy ? '35b34307f15f7907cf457cc7843f4fbecb85a26d' : sessionPolish ? '0de2f5f677417a01a3df286f7549a15f9262b400' : opticalStage ? '62a3dd27587b8f1da63751e7adf00a9f717d91cf' : glassHome2EV3 ? (glassV3Sources[glassHome2EV3] ?? glassV3Sources.second) : glassHome2EIteration === 'first' ? 'bc34cbb574434e418ac03eb0b43d9ca0335910bf' : glassHome2E ? 'fb104d6c30832997e85f5e8fa8b211a0fafb162a' : weightCurrent ? 'a579065571584535408dd89b092de6619b520e27' : glassHome2B ? 'bf7fe5515a5f27edb2686c088c0110994d58e5b9' : glassNavLift ? '27f20caffeb976e57c4beffaa79a606d0c993184' : glassHome ? 'cee76612a4352e82f626fc4eaf2951998f792e9c' : glassProfile ? '397a5d258c39c1cfc4309d28626bbd93fe201d4f' : glassFinal ? '3a61032d73b1bb674efb4f958bb909d4c246732f' : glassIteration2 ? '6edcba9252f5bb248b9cd98bbdddb276c16b17a2' : liquidGlass ? '80c9a1500b68d877e1de5c57c4f6eae8f7a431fa' : iphoneNovember ? 'e76a468eb3f02a4ca30dfa4f92329df090088c19' : profileNovember ? '1fb0e34efd7a82bfd35913a462e77bb5de3f4cab' : dataNovember ? '5a6048c346ce4052a9b1df02078177f36e06551c' : coachNovember ? '6842ae51e353c33386e261b1b4321c0766c7ef7e' : auditNovember ? '09218c0' : historyData ? '4694914ddd5363815faf77168e3cd85bbcc69a44' : compactHabits ? '8bb158d46a703f321dddbb2aac608477c355cc96' : homeComposition ? '7621f70aaec4233aebd8deb16979b5f0da9d8f64' : navigationPolish ? '356ebe8bdc65c393633e5eb6f0abb8a0398da504' : homeControls ? '297982fef0da8ca1cb59677c25496051c9a54457' : process.argv.includes('--pan') ? 'e4dd0b2f0af1fd341318fc31b381ad8facefe412' : safariForms ? 'b9f030a92f0e60cfd7f761792742f8c3415755ad' : mealFlow ? '7dce90cb72119a5c5d6bd560bb2a9710b7d94dd1' : visual ? '51f7daa2d248c186c4a3d1c8700cf6bd13997eae' : stage4 ? 'a740e1b1897b83dfea35ffa4d85373c3afbf51ed' : stage3 ? 'a2021b32c22ea985d33f5ed681d3c507cef1f0b8' : stage2 ? 'c2c62c94a25c44559ab926f8d954305e32a36317' : stage1 ? 'c365e1e6f236ab76d17b46cbd8fe1ec9eace8831' : globalQA ? '10117215cf7071dc754e175294588f4a30a959b9' : fitness ? '1fafb3ef78876473143dc18c40ca27fdf65a40e0'
  : refinement ? 'fe01ecb86e0933c5260c2630fe4d7a6e82ebccdd' : '5a74e7279c77a7d1dc25fb5604d5fa0d657d6bf5';
const phase = coachGlass ? 'liquid-glass-coach-' + opticalArg.slice('--glass-coach-'.length, -opticalStage.length - 1) + '-' + opticalStage : shapeStudy ? 'liquid-glass-home-2f-' + opticalStage : sessionPolish ? 'liquid-glass-home-2e-v5-' + opticalStage : opticalStage ? 'liquid-glass-home-2e-v4-' + opticalStage : glassHome2EV3 ? 'liquid-glass-home-2e-v3-' + glassHome2EV3 : glassHome2EIteration ? 'liquid-glass-home-2e-v2-' + glassHome2EIteration : glassHome2E ? (before ? 'liquid-glass-home-2e-before' : 'liquid-glass-home-2e-after') : weightCurrent ? (before ? 'weight-current-before' : 'weight-current-after') : glassHome2B ? (before ? 'liquid-glass-home-2b-before' : 'liquid-glass-home-2b-after') : glassNavLift ? (before ? 'liquid-glass-nav-lift-before' : 'liquid-glass-nav-lift-after') : glassHome ? (before ? 'liquid-glass-home-before' : 'liquid-glass-home-after') : glassProfile ? (before ? 'liquid-glass-profile-before' : 'liquid-glass-profile-after') : glassFinal ? (before ? 'liquid-glass-final-before' : 'liquid-glass-final-after') : glassIteration2 ? (before ? 'liquid-glass-2-before' : 'liquid-glass-2-after') : liquidGlass ? (before ? 'liquid-glass-before' : 'liquid-glass-after') : iphoneNovember ? (before ? 'iphone-nov-before' : 'iphone-nov-after') : coachNovember ? (before ? 'coach-nov-before' : 'coach-nov-after') : auditNovember ? (before ? 'audit-nov-before' : 'audit-nov-after') : historyData ? (before ? 'history-data-before' : 'history-data-after') : compactHabits ? (before ? 'compact-habits-before' : 'compact-habits-after') : homeComposition ? (before ? 'composition-before' : 'composition-after') : navigationPolish ? (before ? 'navigation-before' : 'navigation-after') : homeControls ? (before ? 'controls-before' : 'controls-after') : safariForms ? (before ? 'safari-before' : 'safari-after') : mealFlow ? (before ? 'meal-flow-before' : 'meal-flow-after') : visual ? (before ? 'visual-before' : 'visual-after') : stage4 ? (before ? 'stage4-before' : 'stage4-after') : stage3 ? (before ? 'stage3-before' : 'stage3-after') : stage2 ? (before ? 'stage2-before' : 'stage2-after') : stage1 ? (before ? 'stage1-before' : 'stage1-after') : beforeGlobal ? 'before-global' : globalQA ? 'global' : beforeFitness ? 'before-fitness' : fitness ? 'fitness' : beforeRefinement ? 'before-refinement' : refinement ? 'after-refinement' : before ? 'before' : 'after';
const sourceCommit = coachOpening ? '12fb95b5d646638bba232c17e4abe286e7bbb976' : coachRefinement ? '8095d77faf6bdbf192f296e98b5072e4c5a48767' : base;
let root = repo;
if (before) {
  root = path.resolve(repo, opticalStage || glassHome2EV3 || glassHome2EIteration ? '../inicio-2e-v2-baseline-' + base.slice(0,7) : glassHome2E ? '../inicio-2e-baseline-' + base.slice(0,7) : homeControls ? '../controls-baseline-' + base.slice(0,7) : mealFlow ? '../meal-flow-baseline-' + base.slice(0,7) : visual ? '../visual-baseline-' + base.slice(0,7) : stage4 ? '../stage4-baseline-' + base.slice(0,7) : stage3 ? '../stage3-baseline-' + base.slice(0,7) : stage1 ? '../stage1-baseline-' + base.slice(0,7) : beforeGlobal ? '../global-baseline-' + base.slice(0,7) : beforeFitness ? '../home-fitness-baseline-' + base.slice(0,7) : beforeRefinement ? '../home-v10-1-1-refinement-baseline' : '../home-v10-1-1-baseline');
  if (coachRefinement) root = path.resolve(repo, '../coach-3c1-baseline-' + sourceCommit.slice(0, 7));
  if (coachOpening) root = path.resolve(repo, '../coach-3e-baseline-' + sourceCommit.slice(0, 7));
  mkdirSync(root, { recursive: true });
  if (!existsSync(path.join(root, 'src'))) {
    const archive = path.join(root, 'baseline.tar');
    execFileSync('git', ['archive', '--format=tar', '--output', archive, sourceCommit, 'src', 'public', 'index.html', 'postcss.config.js', 'tailwind.config.js', 'package.json'], { cwd: repo });
    execFileSync('tar', ['-xf', archive, '-C', root]);
  }
  if (!existsSync(path.join(root, 'node_modules'))) symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'), 'junction');
}
assert.ok(existsSync(path.join(repo, 'node_modules/vite/dist/node/index.js')), 'Install the locked project dependencies first');
const { createServer } = await import(pathToFileURL(path.join(repo, 'node_modules/vite/dist/node/index.js')));
const { default: react } = await import(pathToFileURL(path.join(repo, 'node_modules/@vitejs/plugin-react/dist/index.js')));
const { default: ts } = await import(pathToFileURL(path.join(repo, 'node_modules/typescript/lib/typescript.js')));
// Tailwind v3 resolves content globs from cwd, including for the frozen baseline.
process.chdir(root);
const TODAY = goalLifecycleQA ? '2026-12-01' : weightCurrent ? '2026-11-27' : '2026-11-13';
const generation = '22222222-2222-4222-8222-222222222222';
const record = (dateStr, values = {}) => ({ dateStr, date: dateStr + 'T12:00:00', meals: [], workouts: [], steps: 0, water: 0, generation, version: '1', ...values });
const food = (id, name, calories, type = 'Almuerzo', time = '13:00') => ({ id, name, calories, type, time, details: 'Registro sintético de QA' });
const exercise = (id, activity, duration, calories, time) => ({ id, activity, duration, calories, time, muscles: [], details: 'Registro sintético de QA' });
const recordsA = {
  [TODAY]: record(TODAY, { meals: [food('a-breakfast', 'Yogur, fruta y avena', 380, 'Desayuno', '08:30'), food('a-lunch', 'Arroz con verduras y pollo', 650), food('a-snack', 'Tostadas con queso', 220, 'Merienda', '16:00')], workouts: [exercise('a-gym', 'Gimnasio', 45, 250, '10:00'), exercise('a-walk', 'Caminata', 25, 100, '15:00')], water: 1750, steps: 6300, weight: 72.8 }),
  '2026-11-12': record('2026-11-12', { meals: [food('a-yesterday', 'Comida de ayer', 2100)], workouts: [exercise('a-football', 'Fútbol 5', 60, 420, '18:00')], water: 2250, steps: 8750, weight: 73.2 }),
  '2026-11-11': record('2026-11-11', { water: 500, steps: 1900 }),
  '2026-11-09': record('2026-11-09', { meals: [food('a-monday', 'Almuerzo del lunes', 740)], water: 1250, steps: 4100 }),
  '2026-11-01': record('2026-11-01', { meals: [food('a-november', 'Comida de noviembre', 1950)], workouts: [exercise('a-gym-boundary', 'Gimnasio', 40, 220, '10:00')], water: 1500, steps: 5000 }),
  '2026-10-31': record('2026-10-31', { meals: [food('a-october', 'Comida de octubre', 2300)], workouts: [exercise('a-football-boundary', 'Fútbol', 50, 350, '12:00')], water: 2000, steps: 7600 }),
};
if (homeControls) {
  recordsA['2026-11-10'] = record('2026-11-10', { meals: [food('a-even', 'Comidas registradas', 1679)] });
  recordsA['2026-11-12'].meals[0].calories = 3100;
}
const profile = (owner, name, records) => ({ id: owner, user_id: owner, name, age: 30, sex: 'Masculino', height: 175, weight: 73, activity: 'Moderado', goal: 'Mantenimiento', onboarding_completed: true, avatar_path: null, recordProtocol: 'atomic', recordGeneration: generation, records });
const profiles = { A: profile('synthetic-home-a', 'Alex', recordsA), B: profile('synthetic-home-b', 'Sol', { [TODAY]: record(TODAY, { water: 250, steps: 800 }) }) };
const boot = `(() => {
  const params=new URLSearchParams(location.search), phase=${JSON.stringify(phase)};
  const cases=${JSON.stringify(stage1Cases)}, scenario=cases?.[params.get('scenario')||'main'];
  const activityClock=${glassHome2E}&&params.get('clock');
  const today=activityClock==='monday'?'2026-11-30':activityClock==='leap'?'2024-03-01':activityClock==='sunday'?'2026-11-15':scenario?.today||${JSON.stringify(TODAY)}, initial=scenario?.profiles||${JSON.stringify(profiles)}, generation=${JSON.stringify(generation)};
  const fixtureKey='calori-home-qa-fixtures-'+phase, accountKey='calori-home-qa-account-'+phase, controlsKey='calori-home-qa-controls-'+phase;
  const NativeDate=Date, instant=activityClock==='leap'?'2024-03-02T02:30:00Z':today+'T15:00:00Z';
  class FixedDate extends NativeDate { constructor(...args){super(...(args.length?args:[instant]));} static now(){return new NativeDate(instant).getTime();} } window.Date=FixedDate;
  if(params.has('theme'))localStorage.setItem('calori-theme',params.get('theme'));
  if(params.has('controls'))localStorage.setItem(controlsKey,params.get('controls'));
  if(!${globalQA})document.documentElement.classList.toggle('dark',localStorage.getItem('calori-theme')==='dark');
  if(params.get('reset')==='1'){localStorage.removeItem(fixtureKey);localStorage.removeItem(accountKey);}
  let saved;try{saved=JSON.parse(localStorage.getItem(fixtureKey)||'null');}catch{}
  const qa={phase,today,profiles:saved||initial,listeners:new Set(),revision:0,controlsHidden:localStorage.getItem(controlsKey)==='0',controlsKey,writes:[],aiCalls:[],failed:false,externalRequests:0,account:params.get('account')||localStorage.getItem(accountKey)||'A'};
  if(!qa.profiles[qa.account])qa.account='A';
  qa.notify=()=>{qa.revision++;qa.listeners.forEach(fn=>fn());};
  qa.makeStore=()=>({user:{id:qa.profiles[qa.account].user_id,email:'synthetic@example.test'},activeProfile:qa.profiles[qa.account],avatarRevision:0,loading:false,habitDrafts:null,
    signOut:async()=>{},completeOnboarding:async()=>{},updateRecord:async(date,value,options)=>{
      const owner=qa.account;qa.writes.push({owner,date,record:structuredClone(value),status:'pending'});const call=qa.writes.at(-1);
      if(qa.failed||date!==value.dateStr||date>today){call.status='failed';options?.onFailure?.({kind:'invalid',message:'Fallo sintético de QA. No se guardó.'});qa.notify();if(qa.failed==='reject')throw Error('Transporte sintético no disponible');return false;}
      const canonical={...structuredClone(value),date:date+'T12:00:00',generation,version:String(Number(value.version||0)+1)};
      qa.profiles={...qa.profiles,[owner]:{...qa.profiles[owner],records:{...qa.profiles[owner].records,[date]:canonical}}};
      localStorage.setItem(fixtureKey,JSON.stringify(qa.profiles));call.status='confirmed';qa.store=qa.makeStore();options?.onConfirmed?.(canonical,generation);qa.notify();return true;
    }});
  qa.switchAccount=account=>{qa.account=account;localStorage.setItem(accountKey,account);qa.store=qa.makeStore();qa.notify();};
  qa.reset=()=>{qa.profiles=structuredClone(initial);qa.writes=[];qa.aiCalls=[];qa.failed=false;localStorage.removeItem(fixtureKey);qa.store=qa.makeStore();qa.notify();};
  qa.store=qa.makeStore();window.__homeQA=qa;
  // No credential/session/storage/API request may escape the local QA origin.
  const fetchLocal=window.fetch.bind(window);window.fetch=(input,init)=>{const url=new URL(typeof input==='string'?input:input.url,location.href);if(url.origin!==location.origin){qa.externalRequests++;return Promise.reject(Error('Remote requests blocked in local synthetic QA'));}return fetchLocal(input,init);};
})();` + (globalQA ? '(' + installGlobalFixture.toString() + ')(' + Boolean(sessionPolish) + ');' : '')
  + (visual || homeControls ? "if(new URLSearchParams(location.search).has('loading')){window.__homeQA.setLoading(true);window.__homeQA.store.activeProfile=null;}" : '');
const external = {
  '/hooks/useAppStore.ts': `import{useSyncExternalStore}from'react';export function useAppStore(){return useSyncExternalStore(fn=>{window.__homeQA.listeners.add(fn);return()=>window.__homeQA.listeners.delete(fn)},()=>window.__homeQA.store);}`,
  '/lib/supabase.ts': `export const supabase={auth:{getSession:async()=>({data:{session:null}})},storage:{from:()=>({createSignedUrl:async()=>({data:null,error:null}),upload:async()=>({error:Error('Storage disabled in QA')})})}};`,
  '/services/aiTransport.ts': `export class AIRequestError extends Error{};export async function requestAI(body){window.__homeQA.aiCalls.push(body);window.__homeQA.notify();return body.mode==='estimate'?{estimated:true,calories:body.estimateType==='workout'?220:450,assumptions:['Estimación sintética de QA'],description:'Comida sintética'}:{reply:'Respuesta sintética de QA',actions:[],presentation:'none'};}`,
  '/services/coachGoals.ts': `export class CoachGoalsError extends Error{};export async function fetchCoachGoals(){return{goals:[],hasMore:false}};export async function confirmCoachGoal(){throw Error('No goal writes in home QA')}`,
};
if (compactHabits) {
  // Match the application lifetime: Home can unmount while the account's writer lives on.
  external['/hooks/useAppStore.ts'] = `
import {useEffect,useMemo,useSyncExternalStore} from 'react';
import {HabitDraftController} from '/src/lib/habitDraft.ts';
const qa=window.__homeQA;
const subscribe=notify=>{qa.listeners.add(notify);return()=>qa.listeners.delete(notify)};
export function useAppStore(){
  const store=useSyncExternalStore(subscribe,()=>qa.store);
  const owner=store.user.id;
  const habitDrafts=useMemo(()=>new HabitDraftController(day=>{
    const profile=qa.store.activeProfile;
    return {...(profile.records[day]??{dateStr:day,date:day+'T12:00:00',steps:0,water:0,meals:[],workouts:[],version:null}),generation:profile.recordGeneration};
  },async(day,record,options)=>{
    if(qa.habitWriteGate) await qa.habitWriteGate;
    if(qa.store.user.id!==owner)return false;
    return qa.store.updateRecord(day,record,options);
  }),[owner]);
  useEffect(()=>{habitDrafts.connect();return()=>habitDrafts.dispose()},[habitDrafts]);
  return {...store,habitDrafts};
}`;
}
if (liquidGlass || goalLifecycleQA) {
  // Keep the real conversation owner across tab unmounts in the synthetic server.
  external['/hooks/useAppStore.ts'] = `
import { useMemo, useSyncExternalStore } from 'react';
import { CoachConversationStore } from '/src/lib/coachConversation.ts';
const qa = window.__homeQA;
const conversations = new CoachConversationStore(() => qa.store.activeProfile);
let owner = qa.store.user.id;
conversations.resetOwner(owner);
const subscribe = notify => {
  const listener = () => {
    const nextOwner = qa.store.user?.id ?? null;
    if (nextOwner !== owner) {
      owner = nextOwner;
      conversations.resetOwner(owner);
    }
    notify();
  };
  qa.listeners.add(listener);
  return () => qa.listeners.delete(listener);
};
export function useAppStore() {
  const store = useSyncExternalStore(subscribe, () => qa.store);
  return useMemo(() => ({ ...store, coachConversations: conversations }), [store]);
}`;
}
if (globalQA) {
  external['/lib/supabase.ts'] = globalSupabase;
  delete external['/services/aiTransport.ts'];
  delete external['/services/coachGoals.ts'];
}
const blank = sessionPolish ? ['AuthModal','Onboarding'] : globalQA ? ['AuthModal','LandingPage','Onboarding'] : ['AuthModal','LandingPage','Onboarding','ProfileView'];
// Mount the same language context as the selected app version. Historical fixtures predate it.
const languageProvider = existsSync(path.join(root, 'src/i18n/LanguageProvider.tsx'))
  ? "import {LanguageProvider} from '/src/i18n/LanguageProvider.tsx';" : "const LanguageProvider=React.Fragment;";
const viewStyles = bilingualViews ? [...readFileSync(path.join(root, 'src/main.tsx'), 'utf8')
  .matchAll(/^import ['"]\.\/(.+\.css)['"]/gm)].map(match => `import '/src/${match[1]}';`).join('\n') : '';
const entry = `import React,{useState,useSyncExternalStore}from'react';import{createRoot}from'react-dom/client';import App from'/src/App.tsx';import{ThemeProvider}from'/src/components/ThemeProvider.tsx';import'/src/index.css';
${languageProvider}
${viewStyles}
function Controls(){const q=window.__homeQA;useSyncExternalStore(fn=>{q.listeners.add(fn);return()=>q.listeners.delete(fn)},()=>q.revision);const[hidden,setHidden]=useState(q.controlsHidden);return hidden?null:<details style={{position:'fixed',right:8,top:8,zIndex:99999,maxWidth:300,background:'#fff',color:'#111',border:'1px solid #999',padding:8,font:'12px sans-serif'}}><summary style={{minHeight:28}}>Prueba sintética · ${phase}</summary><p>Sin servicios remotos. Cuenta {q.account}. Guardados: {q.writes.filter(x=>x.status==='confirmed').length}. IA simulada: {q.aiCalls.length}.</p><button onClick={()=>q.switchAccount('A')}>Cuenta A</button> <button onClick={()=>q.switchAccount('B')}>Cuenta B</button> <button onClick={()=>q.reset()}>Restablecer fixtures</button><p><label><input type='checkbox' onChange={e=>{q.failed=e.target.checked}}/>Simular fallo de guardado</label></p><button onClick={()=>{localStorage.setItem(q.controlsKey,'0');setHidden(true);}}>Ocultar controles de prueba</button><pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(q.writes.map(x=>({owner:x.owner,date:x.date,status:x.status})),null,2)}</pre></details>}
createRoot(document.getElementById('root')).render(<ThemeProvider><LanguageProvider><App/><Controls/></LanguageProvider></ThemeProvider>);`;
const entryCode = ts.transpileModule(entry, { compilerOptions: { module: ts.ModuleKind.ESNext,
  jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023 } }).outputText;
const port=Number(process.argv.find(value=>value.startsWith('--port='))?.split('=')[1] || (stage2?(before?5197:5198):stage1?(before?5195:5196):beforeGlobal?5193:globalQA?5194:beforeFitness?5191:fitness?5192:beforeRefinement?5183:refinement?5184:before?5181:5182));
// The baseline links the same installed dependencies, but each source tree must
// own its optimizer cache. Sharing node_modules/.vite can invalidate the other
// server's dependency URLs and return 504s instead of mounting the real App.
const cacheDir = path.resolve(repo, '../home-v10-1-1-qa-cache', phase);
const optimized = process.argv.includes('--build-qa');
const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Calori — QA sintética '+phase+'</title></head><body><div id="root"></div><script>'+boot+'</script><script type="module" src="/__home_qa_entry.tsx"></script></body></html>';
const config = {root,cacheDir,configFile:false,plugins:[{name:'synthetic-home-boundaries',enforce:'pre',
  resolveId(id){if(id==='/__home_qa_entry.tsx')return'\0home-qa-entry.tsx';},
  load(id){if(id==='\0home-qa-entry.tsx')return entryCode;const clean=id.replaceAll('\\','/').split('?')[0];for(const[suffix,source]of Object.entries(external))if(clean.endsWith('/src'+suffix))return source;if(blank.some(name=>clean.endsWith('/src/components/'+name+'.tsx')))return'export default()=>null;';},
  transformIndexHtml: optimized ? {order:'pre',handler:()=>html} : undefined,
  configureServer(s){s.middlewares.use(async(req,res,next)=>{if(!['/qa','/app','/'].includes(req.url?.split('?')[0]))return next();res.setHeader('Content-Type','text/html');res.setHeader('Content-Security-Policy',"connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:");res.end(await s.transformIndexHtml('/qa',html));});},
},react()],server:{host:'127.0.0.1',port,strictPort:true,hmr:false},logLevel:'warn'};
if (optimized) {
  assert.ok(glassHome2EV3 || opticalStage, 'Optimized builds target the isolated 2E fixtures');
  const { build } = await import('vite');
  const outDir = path.resolve(repo, '../home-v10-1-1-qa-cache/optimized', phase);
  await build({...config, mode:'production', envDir:false, build:{outDir, emptyOutDir:false}});
  console.log(JSON.stringify({phase, outDir, mode:'production', syntheticOnly:true}));
} else {
  const server=await createServer(config);
  await server.listen();
  console.log(JSON.stringify({phase,baseCommit:sourceCommit,url:`http://127.0.0.1:${port}/qa?controls=0&theme=light`,controlsUrl:`http://127.0.0.1:${port}/qa`,sourceRoot:root,syntheticOnly:true,remoteServices:false}));
}
