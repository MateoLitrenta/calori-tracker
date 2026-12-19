import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { NATIVE_BACK_EVENT } from '../lib/nativeNavigation.ts';
import {
  ArrowLeft, ArrowRight, ArrowDownRight, Equals, Target, Check, CaretRight,
  Sun, Moon, Globe, Fire, PersonSimpleRun, PersonSimpleWalk, Bicycle, Waves, SoccerBall, TennisBall,
  Barbell, SneakerMove, ForkKnife, Desktop, Mountains, Leaf, Fish, CookingPot, Carrot, BowlFood, DotsThree,
  Clock, CalendarDots, CalendarCheck, ChartLineUp, Lightning, Sparkle, GenderFemale, GenderMale, Bell,
  Camera, Scan, ArrowsClockwise, PersonSimpleBike, Minus, ChatCircleDots
} from '@phosphor-icons/react';
import { choices, clearDraft, newDraft, pathFor, readDraft, ready, summarize, updateAnswers, validated, writeDraft,
  type Answers, type Draft, type Question } from '../lib/onbDraft.ts';
import { registrationCopy } from '../i18n/registration.ts';
import { Calendar, Measure } from './RegistrationMeasures.tsx';
import RegistrationContext from './RegistrationContext';
import './Registration.css';
import './RegistrationWide.css';

const icons={
  goal:[ArrowDownRight,Equals,Barbell,Lightning],sex:[GenderFemale,GenderMale],
  activity:[Desktop,PersonSimpleWalk,PersonSimpleBike,Mountains],frequency:[Minus,CalendarDots,CalendarCheck,Lightning],
  sports:[Barbell,PersonSimpleRun,SoccerBall,PersonSimpleWalk,Bicycle,Waves,TennisBall,TennisBall,DotsThree,Minus],
  diet:[ForkKnife,Carrot,Leaf,Fish,CookingPot,BowlFood],extras:[Leaf,Clock,CookingPot,Check],
  barriers:[CalendarCheck,ForkKnife,BowlFood,Clock,Target,ChartLineUp],pace:[Leaf,SneakerMove,CalendarDots],
  coach:[Lightning,BowlFood,ChartLineUp,Barbell,Bell]
};
type Props={language:'es'|'en';onLogin:()=>void;onLanguage?:()=>void;onTheme?:()=>void;
  renderAccount:(draft:Draft,back:()=>void)=>ReactNode;resumeNonce?:string;closedBeta?:boolean};
function Brand(){return <div className="ob-brand"><img src="/brand/calori-favicon.png" alt=""/>CALORI</div>;}
function ScanDemo({en}:{en:boolean}){
  return <div className="ob-art" role="img" aria-label={en?'Example of AI meal recognition':'Ejemplo de identificación de comidas con IA'}>
    <div className="ob-orbit"/>
    <div className="ob-phone">
      <div className="ob-lens"/><div className="ob-viewfinder"><img alt="" src="/landing/meal-demo.webp"/>
        <span><Scan size={18}/>{en?'Scan meal':'Escanear comida'}</span>
        <div className="ob-frame"><i/><i/><i/><i/></div>
        <div className="ob-shutter"><Camera size={24}/></div>
      </div>
    </div>
    <div className="ob-result"><span><Fire weight="fill"/></span><div><small>{en?'Chicken & rice':'Pollo con arroz'}</small>
      <strong>≈ 520 <b>kcal</b></strong></div></div>
    <div className="ob-identified"><Sparkle weight="fill"/>{en?'Meal detected':'Plato detectado'}</div>
  </div>;
}

function AccountView({renderAccount,draft,onBack}:Pick<Props,'renderAccount'>&{draft:Draft;onBack:()=>void}){
  return renderAccount(draft,onBack);
}

export default function Registration({language,onLogin,onLanguage,onTheme,renderAccount,resumeNonce,closedBeta}:Props){
  const en=language==='en';
  const {t,headings,labels,activity,pace}=registrationCopy(en);
  const [draft,setDraft]=useState<Draft>();
  const [issue,setIssue]=useState(false);
  const [otherDraft,setOtherDraft]=useState<string>();
  const [busy,setBusy]=useState(false);
  const active=useRef(true);
  const serial=useRef(0);
  const title=useRef<HTMLHeadingElement>(null);
  const [edit,setEdit]=useState(false);
  const step=draft?.step;
  useEffect(()=>{
    let current=true;
    active.current=true;
    async function restore(){
      const saved=closedBeta?null:await readDraft();
      if(!current)return;
      if(resumeNonce&&saved&&saved.nonce!==resumeNonce){
        setOtherDraft(saved.nonce);
        return;
      }
      const initial=resumeNonce?{...(saved?.nonce===resumeNonce?saved:{...newDraft(resumeNonce),step:'goal'}),bound:true}:saved??newDraft();
      if(current)setDraft(initial);
    }
    restore().catch(()=>{if(current)setIssue(true);});
    return ()=>{current=false;active.current=false;};
  },[resumeNonce,closedBeta]);
  useLayoutEffect(()=>{
    if(title.current){title.current.closest('section')?.scrollTo(0,0);title.current.focus({preventScroll:true});}
  },[step]);
  useEffect(()=>{
    if(!draft||closedBeta)return;
    const expiry=setTimeout(()=>{void clearDraft(draft.nonce);setDraft(undefined);setIssue(true);},Math.max(0,draft.expires-Date.now()));
    return ()=>clearTimeout(expiry);
  },[draft,closedBeta]);
  useEffect(()=>{
    if(step!=='prepare'||!draft)return;
    let canceled=false;
    const frame=requestAnimationFrame(async()=>{
      try{
        const preview=validated({...draft,answers:{...draft.answers,reminders:false,consent:true}});
        if(!preview)throw Error('Review');
        summarize(preview);
        const next={...draft,step:'summary'};
        await writeDraft(next);
        if(!canceled)setDraft(next);
      }catch{if(!canceled)setIssue(true);}
    });
    return ()=>{canceled=true;cancelAnimationFrame(frame);};
  },[draft,step]);
  async function reset(){
    if(!window.confirm(t('¿Borrar el borrador de este dispositivo?','Delete the draft from this device?')))return;
    serial.current++;
    try{
      if(otherDraft||draft)await clearDraft(otherDraft??draft?.nonce);
      setOtherDraft(undefined);
      setDraft(resumeNonce?{...newDraft(resumeNonce),bound:true,step:'goal'}:newDraft());
      setEdit(false);setIssue(false);setBusy(false);
    }catch{setIssue(true);}
  }
  const alert=<div role="alert" className="ob-alert">{t('No pudimos guardar el borrador o venció. Revisá el almacenamiento del dispositivo.','The draft expired or could not be saved. Check device storage.')}
    <button onClick={()=>window.location.reload()}>{t('Reintentar','Retry')}</button><button onClick={reset}>{t('Reiniciar','Reset')}</button></div>;
  const a=draft?.answers??{};
  const steps=pathFor(a);
  const idx=steps.indexOf(step??'');
  const welcome=step==='welcome';
  const save=(next:Draft,wait=false)=>{
    const id=++serial.current;
    if(wait)setBusy(true);
    else setDraft(next);
    writeDraft(next).then(()=>{
      if(active.current&&id===serial.current){setIssue(false);if(wait)setDraft(next);}
    }).catch(()=>{if(active.current&&id===serial.current)setIssue(true);})
      .finally(()=>{if(active.current&&id===serial.current)setBusy(false);});
  };
  const go=(to:string,patch:Partial<Answers>={})=>{
    if(!draft||busy)return;
    save({...draft,step:to,answers:updateAnswers(a,patch)},true);
  };
  const back=()=>{
    if(step==='prepare')return;
    if(step==='goal'&&resumeNonce){onLogin();return;}
    if(step==='summary'){go('coach');return;}
    go(steps[idx-1]??'welcome');
  };
  const handleNativeBack=useEffectEvent((event:Event)=>{
    if(event.defaultPrevented||!draft||!step||step==='welcome'||(!resumeNonce&&step==='email'))return;
    event.preventDefault();
    if(busy||step==='prepare')return;
    if(!resumeNonce&&(draft.bound||step==='confirm'))onLogin();
    else back();
  });
  useEffect(()=>{
    const onBack=(event:Event)=>handleNativeBack(event);
    window.addEventListener(NATIVE_BACK_EVENT,onBack,true);
    return ()=>window.removeEventListener(NATIVE_BACK_EVENT,onBack,true);
  },[]);
  if(otherDraft)return <div className="ob-root"><main className="ob-shell"><header><Brand/></header><section>
    <h1>{t('Hay otro borrador en este dispositivo','Another draft is on this device')}</h1>
    <p>{t('Podés salir para conservarlo. Para empezar un perfil distinto en este dispositivo, borrá primero el borrador anterior.','Sign out to keep it. To start a different profile on this device, first clear the previous draft.')}</p>
    </section><footer>{issue&&alert}<button className="ob-primary" onClick={onLogin}>{t('Conservar y salir','Keep and sign out')}</button>
      <button className="ob-link" onClick={reset}>{t('Borrar y empezar de nuevo','Delete and start over')}</button></footer></main></div>;
  if(!draft||!step)return <div className="ob-root">{issue?alert:<span role="status">CALORI…</span>}</div>;
  const change=(patch:Partial<Answers>)=>save({...draft,answers:updateAnswers(a,patch)});
  const next=()=>{
    if(!ready(step,a)||busy)return;
    if(edit&&step!=='summary'&&step!=='prepare'){
      const missing=steps.slice(1,steps.indexOf('prepare')).find(s=>!ready(s,a));
      if(!missing)setEdit(false);
      go(missing??'prepare');return;
    }
    go(steps[idx+1]);
  };
  const hidden=!resumeNonce&&(draft.bound||step==='confirm');
  if(hidden)return <div className="ob-root"><main className="ob-shell"><header><Brand/></header><section>
    <h1>{t('Volvé a tu cuenta','Return to your account')}</h1>
    <p>{t('Si acabás de registrarte, confirmá el correo y entrá con la misma cuenta para recuperar tu progreso.','If you just signed up, confirm your email and sign in to the same account to resume.')}</p>
    </section><footer><button className="ob-primary" onClick={onLogin}>{t('Iniciar sesión','Sign in')}</button>
      <button className="ob-link" onClick={reset}>{t('Borrar borrador y empezar de nuevo','Clear draft and start over')}</button></footer></main></div>;
  if(step==='email'||step==='confirm')return <AccountView draft={draft} onBack={()=>go('account')} renderAccount={renderAccount}/>;
  const val=(k:Question,v?:string)=>labels[k][choices[k].indexOf(v??'')];
  const opts=(k:Question)=>{
    const multi=['sports','extras','barriers','coach'].includes(k);
    return <div className={'ob-options ob-'+k}>{choices[k].map((v,i)=>{
      const values=Array.isArray(a[k])?a[k] as string[]:[];
      const checked=multi?values.includes(v):v===a[k];
      const Icon=icons[k][i];
      const hint=k==='activity'?activity[i]:k==='pace'?pace[i]:undefined;
      return <button key={v} type="button" aria-pressed={checked} data-testid={k+'-'+v} disabled={busy} onClick={()=>{
        if(k==='sports'&&v==='none'){go('diet',{frequency:'none'});return;}
        change({[k]:multi?checked?values.filter(x=>x!==v):[...values,v]:v});
      }}>
        <span className="ob-icon"><Icon size={21} weight="duotone"/></span>
        <span>{labels[k][i]}{hint&&<small>{hint}</small>}</span>
        <i className={multi?'ob-square':''}>{checked&&<Check size={13} weight="bold"/>}</i>
      </button>;
    })}</div>;
  };
  const preview=step==='summary'?validated({...draft,answers:{...a,reminders:false,consent:true}}):null;
  const stats=preview?summarize(preview):null;
  const list=(k:Question,v?:string[])=>v?.map(x=>val(k,x)).join(' · ');
  const where=step==='personal'?'sex':step;
  const review=(to:string,label:string,value?:string)=> <button key={to} onClick={()=>{setEdit(true);go(to);}}>
    <span><small>{label}</small>{value}</span><CaretRight/></button>;
  const number=Math.min(idx,steps.indexOf('coach'));
  const heading=headings[step];
  const login=<button type="button" className="ob-login" onClick={onLogin}>{t('¿Ya tenés cuenta? ','Already have an account? ')}<u>{t('Iniciá sesión','Sign in')}</u></button>;
  return <div className="ob-root" data-screen={step}>
    <main className={'ob-shell'+(welcome?' ob-welcome':'')}>
      {!welcome&&<RegistrationContext step={step} en={en}/>}
      <header>
        {welcome?<Brand/>:<><button className="ob-round" type="button" data-testid="back" disabled={busy||step==='prepare'} aria-label={t('Volver','Back')} onClick={back}><ArrowLeft size={21} weight="bold"/></button>
          <progress aria-label={t('Progreso','Progress')} max={steps.length-2} value={idx}/></>}
        {welcome&&onTheme&&<button className="ob-round" type="button" onClick={onTheme} aria-label={t('Cambiar tema','Toggle theme')}><Sun className="ob-sun"/><Moon className="ob-moon"/></button>}
        {welcome&&onLanguage&&<button className="ob-lang" onClick={onLanguage} aria-label={t('Cambiar a inglés','Switch to Spanish')}><Globe/>{language.toUpperCase()}</button>}
        {!welcome&&step!=='prepare'&&<button className="ob-round" aria-label={t('Borrar borrador','Clear draft')} title={t('Borrar borrador','Clear draft')} onClick={reset}><ArrowsClockwise/></button>}
      </header>
      <section key={step} className="ob-content">
      {welcome&&<><ScanDemo en={en}/><div className="ob-intro">
        <h1 ref={title} tabIndex={-1}>{t('Tu Coach IA de ','Your AI coach for ')}<em>{t('nutrición','nutrition')}</em>{t(' y deporte',' & fitness')}</h1>
        <p>{t('Registrá tus comidas, entendé tu progreso y alcanzá tus objetivos con ayuda de inteligencia artificial.','Log meals, understand your progress and work towards your goals with AI.')}</p>
      </div></>}
      {heading&&<>
        <small className="ob-kicker">{step==='reminders'?t('Último detalle','One last detail'):t('Tu perfil','Your profile')+'   /   '+String(number).padStart(2,'0')}</small>
        <h1 tabIndex={-1} ref={title}>{heading[0]}</h1><p>{heading[1]}</p>
        {step==='personal'&&<>
          <input className="ob-name" data-testid="name" aria-label={t('Nombre','Name')} placeholder={t('Tu nombre','Your name')} value={a.name??''} maxLength={48} autoComplete="given-name" onChange={e=>change({name:e.target.value})}/>
          <h2>{t('Parámetro para el cálculo','Calculation parameter')}</h2>
          <p>{t('Elegí la referencia fisiológica para la fórmula de energía en reposo. Es independiente de tu identidad de género.','Choose the physiological reference for the resting energy formula. It’s separate from your gender identity.')}</p>
        </>}
        {step==='birth'&&<Calendar en={en} value={a.birth} onChange={birth=>change({birth})}/>}
        {(step==='height'||step==='weight'||step==='target')&&<>
          {step==='target'&&<div className="ob-current">{t('Peso actual','Current weight')} · {a.weight} kg</div>}
          <Measure height={step==='height'} value={a[step]} start={step==='height'?170:step==='weight'?70:a.weight!}
            onChange={n=>change({[step]:n})} en={en}/>
          {step==='target'&&a.target!==undefined&&!ready(step,a)&&<p role="alert">{a.goal==='gain'?t('Elegí un peso mayor al actual.','Choose a higher weight.'):t('Elegí un peso menor al actual.','Choose a lower weight.')}</p>}
        </>}
        {step==='pace'&&<div className="ob-current">{val('goal',a.goal)}{a.target?' · '+a.target+' kg':''}</div>}
        {Object.hasOwn(choices,where)&&opts(where as Question)}
        {step==='diet'&&<><h2>{t('Otras preferencias · opcional','Other preferences · optional')}</h2>{opts('extras')}</>}
        {step==='reminders'&&<>
          <div className="ob-notification"><div><Brand/><small>{t('ahora','now')}</small></div>
            <strong>{t('Un minuto para vos','A minute for yourself')}</strong>
            {t('¿Ya almorzaste? Aprovechá para anotar tu comida.','Finished lunch? Take a moment to log your meal.')}</div>
          <p>{t('Ejemplo de aviso. Solo guardaremos tu preferencia. El envío todavía no está disponible.','Notification preview. We’ll only save your preference. Delivery is not available yet.')}</p>
        </>}
      </>}
      {step==='prepare'&&<div role="status" className="ob-prep"><Sparkle size={48} weight="duotone"/><h1>{t('Preparando tu perfil…','Preparing your profile…')}</h1><p>{t('Organizando tus preferencias y calculando tu objetivo diario.','Organizing preferences and calculating your daily target.')}</p></div>}
      {preview&&stats&&<>
        <small className="ob-kicker">{preview.name}</small>
        <h1 tabIndex={-1} ref={title}>{t('Tu experiencia en CALORI está lista','Your CALORI experience is ready')}</h1>
        <div className="ob-chart">
          <strong>{val('goal',a.goal)}</strong>
          {stats.target!==null&&stats.target>0&&stats.expenditure>0?<><div className="ob-energy">{stats.target.toLocaleString(en?'en-US':'es-AR')} <small>kcal / {t('día','day')}</small></div>
          <small>{t('Objetivo inicial · Gasto estimado sin actividad','Initial target · Estimated expenditure before activity')} {stats.expenditure} kcal</small></>:<p>{t('Revisá tus medidas antes de usar la estimación.','Review measurements before using this estimate.')}</p>}
          {a.target&&<><svg viewBox="0 0 324 74" aria-hidden="true"><defs><linearGradient id="ob-fill" x2="0" y2="1"><stop stopColor="#ff8639" stopOpacity=".32"/><stop offset="1" stopColor="#ff8639" stopOpacity=".01"/></linearGradient></defs>
          <g transform={a.goal==='lose'?'translate(0 70) scale(1 -1)':undefined}>
          <path d={a.goal==='lose'?'M10 58C95 58 86 39 158 39 S245 12 314 12V0H10Z':'M10 58C95 58 86 39 158 39 S245 12 314 12V74H10Z'} fill="url(#ob-fill)"/>
          <path d="M10 58C95 58 86 39 158 39 S245 12 314 12" fill="none" stroke="#ec7123" strokeWidth={3}/>
          {[[10,58],[158,39],[314,12]].map(([x,y])=><circle key={x} cx={x} cy={y} r="5" stroke="#ec7123" strokeWidth={3} fill="white"/>)}</g></svg>
          <div><small>{t('Hoy','Today')} · {a.weight} kg</small><small>{t('Objetivo','Goal')} · {a.target} kg</small></div></>}
        </div>
        <p>{t('Esquema orientativo, sin plazos ni predicciones. Los pasos y entrenamientos actualizan el cálculo de Inicio. Tocá cualquier dato para editarlo.','For illustration only, without a predicted outcome or timeline. Steps and workouts update the Home calculation. Select a detail to edit it.')}</p>
        <div className="ob-review">
          {review('goal',t('Objetivo','Goal'),val('goal',a.goal))}
          {review('personal',t('Nombre y referencia','Name and reference'),a.name+' · '+val('sex',a.sex))}
          {review('birth',t('Edad','Age'),String(stats.profile.age))}
          {review('height',t('Altura','Height'),a.height+' cm')}
          {review('weight',t('Peso actual','Current weight'),a.weight+' kg')}
          {a.target&&review('target',t('Peso objetivo','Goal weight'),a.target+' kg')}
          {review('activity',t('Actividad','Activity'),val('activity',a.activity))}
          {review('frequency',t('Entrenamiento','Training'),val('frequency',a.frequency))}
          {a.frequency!=='none'&&review('sports',t('Deportes','Sports'),list('sports',a.sports))}
          {review('diet',t('Alimentación','Diet'),[val('diet',a.diet),list('extras',a.extras)].filter(Boolean).join(' · '))}
          {review('barriers',t('Prioridades','Priorities'),list('barriers',a.barriers))}
          {review('pace',t('Ritmo','Pace'),val('pace',a.pace))}
          {review('coach','Coach',list('coach',a.coach))}
        </div>
      </>}
      {step==='account'&&<>
        <div className="ob-final"><Brand/></div>
        <h1 tabIndex={-1} ref={title}>{resumeNonce?t('Confirmá tu perfil','Confirm your profile'):t('Guardá tu progreso','Save your progress')}</h1>
        <p>{resumeNonce?t('Verificá los datos antes de guardarlos en tu cuenta.','Review your details before saving.'):t('Creá tu cuenta gratis con tu correo. Sin tarjeta y sin vencimiento.','Create your free account with email. No card, no expiry.')}</p>
        <label className="ob-consent"><input type="checkbox" data-testid="consent" checked={!!a.consent} onChange={e=>change({consent:e.target.checked?true:undefined})}/>
        <span>{t('Acepto los ','I accept the ')}<a target="_blank" rel="noopener noreferrer" href={en?'/legal/terms-en.html':'/legal/terms.html'}>{t('términos y condiciones','terms')}</a>{t(' y leí la ',' and have read the ')}<a target="_blank" rel="noopener noreferrer" href={en?'/legal/privacy-en.html':'/legal/privacy.html'}>{t('política de privacidad','privacy policy')}</a>.</span></label>
        <div className="ob-advice"><ChatCircleDots size={24}/><span>{t('El Coach IA ofrece orientación general. Consultá a un profesional para recibir asesoramiento individual.','The AI Coach offers general guidance. Consult a professional for individual advice.')}</span></div>
      </>}
      </section>
      <footer>
        {issue&&alert}
        {step==='reminders'?<>
          <button className="ob-primary" data-testid="remind" onClick={()=>go('account',{reminders:true})}><Bell/>{t('Quiero recordatorios','I want reminders')}</button>
          <button className="ob-link" data-testid="later" onClick={()=>go('account',{reminders:false})}>{t('Ahora no','Not now')}</button>
        </>:step!=='prepare'&&<button data-testid="next" className="ob-primary" disabled={busy||!ready(step,a)} onClick={closedBeta?onLogin:next}>
          {closedBeta?t('Iniciar sesión','Sign in'):welcome?t('Comenzar','Get started'):step==='account'&&!resumeNonce?t('Continuar con correo','Continue with email'):edit?t('Revisar cambios','Review changes'):t('Continuar','Continue')} <ArrowRight size={19} weight="bold"/></button>}
        {closedBeta?<small>{t('Beta cerrada · Solo para cuentas invitadas','Closed beta · Invited accounts only')}</small>:(welcome||step==='account')&&!resumeNonce&&login}
        {step==='goal'&&<small>{t('Borrador local por 48 h. Usá ↻ para borrarlo.','Local draft for 48 hours. Use ↻ to clear it.')}</small>}
      </footer>
    </main>
  </div>;
}
