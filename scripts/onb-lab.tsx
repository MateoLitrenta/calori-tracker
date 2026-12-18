import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, Check, EnvelopeSimple, Fire, ForkKnife, Moon, Sun, User, WifiSlash } from '@phosphor-icons/react';
import Registration from '../src/components/Registration.tsx';
import OnboardingPlans from '../src/components/OnboardingPlans.tsx';
import { clearDraft, readDraft, summarize, validated, writeDraft, choices, type Answers, type Draft } from '../src/lib/onbDraft.ts';
import { commercialReferencePlans } from '../src/lib/commercialReferenceCatalog.ts';
import { commercialCopy } from '../src/i18n/commercial.ts';
import { registrationCopy } from '../src/i18n/registration.ts';
import type { PlanId } from '../src/types/commercial.ts';
import './onb-lab.css';

const params = new URLSearchParams(location.search);
const preview = params.get('preview') === '1';
const initialEnglish = params.get('lang') === 'en';
const initialDark = params.get('theme') === 'dark';
type Page = 'loading' | 'registration' | 'existing' | 'confirm' | 'plans' | 'home';
type Account = { plan: PlanId; answers: Answers; outcome?: 'cancel' | 'failure' };
const demo: Answers = {
  name: 'Alex', goal: 'maintain', height: 174, weight: 72, birth: '1994-06-01',
  sex: 'Femenino', activity: 'light', frequency: 'few', sports: ['running'],
  diet: 'omnivore', extras: [], barriers: ['time'], pace: 'steady', coach: ['food'],
  reminders: false, consent: true,
};
const freeAccount: Account = { plan: 'free', answers: demo };

export function Lab() {
  const [en, setEn] = useState(initialEnglish);
  const [dark, setDark] = useState(initialDark);
  const [width, setWidth] = useState(390);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<Page>(params.get('plans') === '1' ? 'plans' : 'loading');
  const [pending, setPending] = useState<Draft>();
  const [account, setAccount] = useState<Account>(freeAccount);
  const [offline, setOffline] = useState(false);
  const [issue, setIssue] = useState(false);
  const [meal, setMeal] = useState(false);
  const busy = useRef(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const language = en ? 'en' : 'es';
  const { t, labels } = registrationCopy(en);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.lang = language;
  }, [dark, language]);

  useEffect(() => {
    if (!preview || params.get('plans') === '1') return;
    readDraft().then(draft => {
      if (draft?.step === 'confirm') { setPending(draft); setPage('confirm'); }
      else setPage('registration');
    }).catch(() => setIssue(true));
  }, []);

  async function reset() {
    if (busy.current) return;
    busy.current = true;
    try {
      await clearDraft();
      setIssue(false); setOffline(false); setMeal(false); setPending(undefined);
      setRevision(n => n + 1); setAccount(freeAccount); setPage('registration');
    } catch { setIssue(true); }
    finally { busy.current = false; }
  }

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== (preview ? window.parent : frame.current?.contentWindow)) return;
      if (preview && event.data === 'reset') void reset();
      if (preview && event.data === 'plans' && !busy.current) setPage('plans');
      if (event.data === 'language') setEn(old => !old);
      if (event.data === 'theme') setDark(old => !old);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  function send(command: 'reset' | 'plans' | 'language' | 'theme') {
    if (command === 'language') setEn(!en);
    if (command === 'theme') setDark(!dark);
    if (preview && window.parent === window) return;
    (preview ? window.parent : frame.current?.contentWindow)?.postMessage(command, location.origin);
  }

  async function advance(draft: Draft, confirm: boolean) {
    if (busy.current || offline) return;
    const answers = validated(draft);
    if (!answers) { setIssue(true); return; }
    busy.current = true;
    try {
      if (confirm) {
        await clearDraft(draft.nonce);
        setAccount({ plan: 'free', answers });
        setMeal(false); setPending(undefined); setPage('plans');
      } else {
        const next = { ...draft, step: 'confirm' };
        await writeDraft(next);
        setPending(next); setPage('confirm');
      }
    } catch { setIssue(true); }
    finally { busy.current = false; }
  }

  if (!preview) return <div className="lab-workspace">
    <div className="lab-controls">
      <strong>CALORI <span>ONB.1</span></strong>
      <small>{t('Simulación local · Usá datos ficticios', 'Local simulation · Use fictional data')}</small>
      <select value={width} onChange={e => setWidth(Number(e.target.value))} aria-label={t('Ancho de pantalla','Screen width')}>
        {[320,390,820,0].map(n => <option key={n} value={n}>{n ? n + ' px' : t('Ancho completo','Full width')}</option>)}
      </select>
      <button onClick={() => send('language')}>{en ? 'ES' : 'EN'}</button>
      <button aria-label={t('Cambiar tema','Toggle theme')} onClick={() => send('theme')}>{dark ? <Sun/> : <Moon/>}</button>
      <button onClick={() => send('plans')}>{t('Planes','Plans')}</button>
      <button onClick={() => send('reset')}>{t('Reiniciar','Reset')}</button>
    </div>
    <iframe ref={frame} title="CALORI ONB.1" style={{ width: width || '100%' }}
      src={'/onb-lab.html?preview=1' + (initialEnglish ? '&lang=en' : '') + (initialDark ? '&theme=dark' : '')}/>
  </div>;

  if (issue) return <div className="ob-root"><main className="ob-shell"><header>CALORI</header>
    <section><p role="alert">{t('No pudimos validar el borrador local. Revisá el almacenamiento del navegador o empezá de nuevo.', 'Could not verify the local draft. Check browser storage or start over.')}</p></section>
    <footer><button className="ob-primary" onClick={reset}>{t('Reiniciar','Reset')}</button></footer></main></div>;

  const badge = <div className="ob-brand"><img src="/brand/calori-favicon.png" alt=""/>CALORI</div>;
  const accountScreen = (draft?: Draft, back?: () => void) => {
    const existing = !draft;
    const confirm = page === 'confirm';
    const email = existing ? 'alex@example.invalid' : 'demo@example.invalid';
    const Icon = offline ? WifiSlash : existing ? User : EnvelopeSimple;
    return <div className="ob-root"><main className="ob-shell lab-account">
      <header>{!confirm && <button className="lab-back" aria-label={t('Volver','Back')} onClick={back}><ArrowLeft/></button>}{badge}</header>
      <section>
        <div className="lab-icon"><Icon size={40} weight="duotone"/></div>
        <small className="ob-kicker">{t('Simulación local','Local simulation')}</small>
        <h1>{existing ? t('Volvé a CALORI','Welcome back') : confirm ? t('Confirmá tu correo','Confirm your email') : t('Creá tu cuenta gratis','Create a free account')}</h1>
        <p>{existing ? t('Probá el ingreso con una cuenta ficticia existente.','Test sign-in with an existing fictional account.')
          : confirm ? t('Este botón simula el enlace del correo. No se envió ningún mensaje.','This button simulates the link in your email. No message was sent.')
          : t('Usamos una dirección ficticia. No hace falta contraseña ni tarjeta.', 'We use a fictional address. No password or card needed.')}</p>
        <label className="lab-email">{t('Correo de prueba','Test email')}<input type="email" value={email} readOnly autoComplete="off"/></label>
        {offline && <p className="ob-alert" role="alert">{t('Sin conexión simulada. Conservamos tus respuestas.', 'Simulated disconnection. Your answers are safe.')}</p>}
      </section>
      <footer>
        {offline ? <button className="ob-primary" data-testid="retry" onClick={() => setOffline(false)}>{t('Reintentar','Retry')}</button>
          : existing ? <button className="ob-primary" data-testid="login" onClick={() => { setAccount(freeAccount); setMeal(false); setPage('home'); }}>{t('Iniciar sesión','Sign in')}</button>
          : <><button className="ob-primary" data-testid={confirm ? 'confirm' : 'signup'} onClick={() => advance(draft, confirm)}>
            {confirm ? t('Confirmar correo','Confirm email') : t('Crear cuenta de prueba','Create test account')}</button>
            <button className="ob-login" data-testid="disconnect" onClick={() => setOffline(true)}>{t('Simular desconexión','Simulate disconnection')}</button></>}
      </footer>
    </main></div>;
  };
  if (page === 'loading') return <span role="status">CALORI…</span>;
  if (page === 'registration') return <Registration key={revision} language={language}
    onLogin={() => setPage('existing')} onLanguage={() => send('language')} onTheme={() => send('theme')}
    renderAccount={accountScreen}/>;
  if (page === 'existing') return accountScreen(undefined, () => setPage('registration'));
  if (page === 'confirm') return accountScreen(pending);
  if (page === 'plans') return <OnboardingPlans language={language} lab onFinish={(plan, outcome) => {
    setAccount({ ...account, plan, outcome }); setPage('home');
  }}/>;

  const { plan, answers, outcome } = account;
  const { target, expenditure } = summarize(answers);
  const { limits } = commercialReferencePlans.find(p => p.plan === plan)!;
  return <div className="ob-root"><main className="ob-shell lab-home" data-testid="home" data-plan={plan}>
    <header>{badge}<strong>{commercialCopy[language].plans[plan]}</strong></header>
    <section>
      <small className="ob-kicker">{t('Inicio · Simulación local','Home · Local simulation')}</small>
      <h1>{t('¡Hola, ','Hi, ')}{answers.name}!</h1>
      <p>{t('Empecemos registrando tu primera comida.', 'Start by logging your first meal.')}</p>
      {outcome && <p role="status">{outcome === 'cancel' ? t('Simulación cancelada.','Simulation cancelled.') : t('La simulación falló.','Simulation failed.')} {t('Seguís con Gratis.', 'You’re still on Free.')}</p>}
      <div className="lab-energy">
        {target > 0 && expenditure > 0 ? <>
          <Fire weight="fill" size={26}/><strong>{meal ? 520 : 0} / {target} kcal</strong>
          <progress value={meal ? 520 : 0} max={target} aria-label={t('Energía diaria','Daily energy')}/>
        </> : <span role="status">{t('Revisá tus medidas antes de usar la estimación.', 'Review measurements before using this estimate.')}</span>}
        <span>{labels.goal[choices.goal.indexOf(answers.goal)]} · {answers.weight} kg · {answers.height} cm</span>
      </div>
      <p>{labels.diet[choices.diet.indexOf(answers.diet)]} · {labels.activity[choices.activity.indexOf(answers.activity)]}</p>
      <p>Coach · {answers.coach.map(key => labels.coach[choices.coach.indexOf(key)]).join(', ')}</p>
      <p>{t('Consultas de IA disponibles','Available AI requests')} · {limits.daily} / {t('día','day')} · {limits.monthly} / {t('mes','month')}</p>
      <div className="lab-food"><img src="/landing/meal-demo.webp" alt=""/><div><strong>{t('Pollo con arroz','Chicken and rice')}</strong><small>520 kcal · {t('Ejemplo manual','Manual example')}</small></div></div>
    </section>
    <footer><button data-testid="meal" className="ob-primary" disabled={meal} onClick={() => setMeal(true)}>
      {meal ? <><Check/>{t('Comida registrada','Meal logged')}</> : <><ForkKnife/>{t('Registrar ejemplo','Log example')}</>}
    </button><button className="ob-login" onClick={reset}>{t('Reiniciar laboratorio','Restart lab')}</button></footer>
  </main></div>;
}

createRoot(document.getElementById('lab')!).render(<Lab/>);
