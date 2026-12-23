import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, lazy, Suspense, type ReactNode } from 'react';
import Sidebar from './components/Sidebar';
import BottomNav from './components/BottomNav';
import type { Tab } from './components/BottomNav';
import AuthModal from './components/AuthModal';
import ViewSkeleton from './components/ViewSkeleton';
import { useAppStore } from './hooks/useAppStore';
import toast, { Toaster } from 'react-hot-toast';
import LandingPage from './components/LandingPage';
import { useDocumentLanguage } from './i18n/useDocumentLanguage';
import { navigation } from './i18n/navigation';
import { access } from './i18n/access';
import Onboarding from './components/Onboarding';
import SignOutButton from './components/SignOutButton';
import { followCoachViewport } from './lib/coachViewport';
import { CommercialExperience } from './lib/commercialExperience.ts';
import { useCommercialStatus } from './lib/commercialStatusStore.ts';
import { resolveEntryRoute } from './utils/entryRoute';
import { getMobileEnvironment } from './lib/mobileEnvironment.ts';
import { NATIVE_BACK_EVENT } from './lib/nativeNavigation.ts';
import type { EntryRoute } from './utils/entryRoute';
import type { HomeViewState } from './components/HomeView';
import type { ChartSelection, ChartSelectionAccess } from './components/ChartsView';
import type { CoachComposerDraft, CoachDraftAccess } from './components/ChatView';
import './DesktopExperience.css';
import './FitnessSystem.css';
import './components/NavigationGlass.css';

const HomeView = lazy(() => import('./components/HomeView'));
const RegistrationEntry = lazy(() => import('./components/RegistrationEntry'));
const RegistrationGate = lazy(() => import('./components/RegistrationGate'));
const AccountDeletionRecovery = lazy(() => import('./components/AccountDeletionControl.tsx'));
const loadChatView = () => import('./components/ChatView');
const loadChartsView = () => import('./components/ChartsView');
const loadProfileView = () => import('./components/ProfileView');
const ChatView = lazy(loadChatView);
const ChartsView = lazy(loadChartsView);
const ProfileView = lazy(loadProfileView);
const CommercialPlans = lazy(() => import('./components/CommercialPlans').then(module => ({ default: module.CommercialPlans })));

// Inside Suspense: restore only when the actual view commits, before it paints.
function RestoreTabScroll({ children, onReady }: {
  children: ReactNode;
  onReady: () => void | (() => void);
}) {
  useLayoutEffect(onReady, [onReady]);
  return children;
}

declare const __CALORI_PREVIEW_COMMIT__: string;

// Only manual writers use this dialog. Coach retains its controls on the
// original proposal. Dismissing the dialog never clears the operation ID.
function RecordRecovery({ operationId, date, language }: { operationId: string; date?: string; language: 'es' | 'en' }) {
  const { resolveRecord, hideRecovery } = useAppStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const en = language === 'en';
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const settle = async (mode: 'verify' | 'discard') => {
    if (busy) return;
    setBusy(true);
    const outcome = await resolveRecord(operationId, mode);
    if (outcome === 'unknown' || outcome === 'busy') {
      setUnknown(true);
      setBusy(false);
      return;
    }
    const labels = en ? {
      conflict: 'The diary changed. The previous request was not applied. Review your draft.',
      confirmed: 'The previous save was confirmed.', changed: 'The save was confirmed. The diary changed afterwards.',
      discarded: 'The earlier request was discarded.',
    } : {
      conflict: 'El diario cambió. La solicitud anterior no se aplicó. Revisá tu borrador.',
      confirmed: 'Se confirmó el guardado anterior.', changed: 'Se confirmó el guardado. Después cambió el diario.',
      discarded: 'Se descartó la solicitud anterior.',
    };
    if (outcome === 'conflict') toast.error(labels[outcome]);
    else toast.success(labels[outcome]);
  };
  return <dialog ref={dialog} className="profile-dialog" data-draft-context="home"
    aria-labelledby="unverified-save" onCancel={event => { event.preventDefault(); if (!busy) hideRecovery(); }}>
    <div className="profile-dialog-body">
      <h2 id="unverified-save" className="profile-section-title">{en ? 'Save not verified' : 'Guardado sin verificar'}</h2>
      <p>{date ?? (en ? 'Diary reset' : 'Reinicio del diario')} · {en
        ? 'Verify checks the result without resending. Discard stops this request only if it has not already been applied.'
        : 'Verificar consulta el resultado sin reenviar. Descartar impide que se aplique la solicitud si todavía no se guardó.'}</p>
      {unknown && <p role="alert">{en ? 'Still unverified. Check your connection.' : 'El resultado sigue pendiente. Revisá tu conexión.'}</p>}
      <div className="profile-actions profile-form-actions">
        <button type="button" disabled={busy} className="profile-button profile-button-neutral" onClick={() => settle('verify')}>{en ? 'Verify' : 'Verificar'}</button>
        <button type="button" disabled={busy} className="profile-button profile-button-neutral" onClick={hideRecovery}>{en ? 'Close' : 'Cerrar'}</button>
        <button type="button" disabled={busy} className="profile-button profile-button-danger" onClick={() => settle('discard')}>{en ? 'Discard' : 'Descartar'}</button>
      </div>
    </div>
  </dialog>;
}

function App() {
  const mobileEnvironment = getMobileEnvironment();
  const mobile = mobileEnvironment !== null;
  const { user, loading, activeProfile, updateRecord, recovery, habitDrafts, completeOnboarding, preferences, registration, finishRegistration, signOut, coachConversations } = useAppStore();
  const [activeTab, setActiveTab] = useState<Tab>('home');
  // Presentation context only: no records, drafts or credentials are persisted.
  const [homeContext, setHomeContext] = useState<{ ownerId: string; value: HomeViewState } | null>(null);
  const [homeEntry, setHomeEntry] = useState<{ ownerId: string | null; active: boolean }>({ ownerId: null, active: false });
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [plansOwner, setPlansOwner] = useState<string | null>(null);
  const [path, setPath] = useState(() => window.location.pathname.replace(/\/$/, '') || '/');
  const mainRef = useRef<HTMLElement>(null);
  const appShellRef = useRef<HTMLDivElement>(null);
  const previousUserIdRef = useRef<string | null>(null);
  const chartSelectionRef = useRef<{ ownerId: string; value: ChartSelection } | null>(null);
  const scrollPositionsRef = useRef({ home: 0, charts: 0, profile: 0 });
  const profileBeforeLeave = useRef<((leave: () => void) => void) | null>(null);
  const coachReadingPositions = useRef(new Map<string, number>());
  const coachComposerDraft = useRef<CoachComposerDraft | null>(null);
  const composerDraft = useMemo<CoachDraftAccess>(() => ({
    take() {
      const draft = coachComposerDraft.current;
      coachComposerDraft.current = null;
      return draft;
    },
    save(draft, policy) {
      if (policy !== 'if-empty' || !coachComposerDraft.current) coachComposerDraft.current = draft;
    },
  }), []);
  const userId = user?.id ?? null;
  const chartSelection = useMemo<ChartSelectionAccess>(() => ({
    read() {
      const saved = chartSelectionRef.current;
      return saved?.ownerId === userId ? saved.value : undefined;
    },
    save(value) {
      if (userId) chartSelectionRef.current = { ownerId: userId, value };
    },
  }), [userId]);
  const profileReady = !!user && activeProfile?.user_id === user.id;
  const entryPath = !user && mobile && path === '/' ? '/register' : path;
  const route = resolveEntryRoute(entryPath, !!user, activeProfile?.onboarding_completed, mobile);
  const resolvingRegistration = typeof user?.user_metadata?.onb1 === 'string' && registration?.owner !== userId;
  const commercialOwner = !loading && !resolvingRegistration && profileReady && route === '/app' ? userId : null;
  const commercialResource = useCommercialStatus(commercialOwner);
  const refreshPreferences = preferences?.reload;
  useEffect(() => {
    if (activeTab === 'chat' || activeTab === 'profile') void refreshPreferences?.();
  }, [activeTab, refreshPreferences]);
  const openPlans = useCallback(() => setPlansOwner(commercialOwner), [commercialOwner]);
  const closePlans = useCallback(() => setPlansOwner(null), []);
  const commercialExperience = useMemo(() => ({ resource: commercialResource, openPlans }), [commercialResource, openPlans]);
  const language = useDocumentLanguage();
  const copy = navigation[language];
  const isCoachLayout = activeTab === 'chat' && route === '/app' && (profileReady || (loading && !!user));
  const reportEntryActivity = useCallback((active: boolean) => {
    setHomeEntry(current => current.ownerId === userId && current.active === active ? current : { ownerId: userId, active });
  }, [userId]);

  const navigate = useCallback((next: EntryRoute) => {
    if (window.location.pathname !== next) window.history.pushState(null, '', next);
    setPath(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    if (userId !== previousUserIdRef.current) {
      chartSelectionRef.current = null;
      coachReadingPositions.current.clear();
      coachComposerDraft.current = null;
      setPlansOwner(null);
      if (typeof __CALORI_PREVIEW_COMMIT__ !== 'undefined' && __CALORI_PREVIEW_COMMIT__) {
        window.dispatchEvent(new Event('calori-reset-geometry'));
      }
    }
    if (userId && userId !== previousUserIdRef.current) {
      scrollPositionsRef.current = { home: 0, charts: 0, profile: 0 };
      setActiveTab('home');
    }
    previousUserIdRef.current = userId;
  }, [userId]);

  const changeTab = useCallback((next: Tab) => {
    if (next === activeTab) return;
    if (activeTab === 'home' && homeEntry.ownerId === userId && homeEntry.active) {
      toast.error(copy.shell.blockedDraft, { id: 'entry-navigation-blocked' });
      return;
    }
    const leave = () => {
      if (activeTab !== 'chat') scrollPositionsRef.current[activeTab] = mainRef.current?.scrollTop ?? 0;
      setActiveTab(next);
    };
    if (activeTab === 'profile' && profileBeforeLeave.current) profileBeforeLeave.current(leave);
    else leave();
  }, [activeTab, homeEntry, userId, copy.shell.blockedDraft]);

  useEffect(() => {
    if (!mobile) return;
    const onBack = (event: Event) => {
      if (event.defaultPrevented) return;
      if (!user && route === '/register') {
        event.preventDefault();
        navigate('/login');
      } else if (user && route === '/onboarding') {
        // Keep the onboarding form and its entered values in place.
        event.preventDefault();
      } else if (user && activeTab !== 'home') {
        event.preventDefault();
        changeTab('home');
      } else if (homeEntry.ownerId === userId && homeEntry.active) {
        event.preventDefault();
        toast.error(copy.shell.blockedDraft, { id: 'entry-navigation-blocked' });
      }
    };
    window.addEventListener(NATIVE_BACK_EVENT, onBack);
    return () => window.removeEventListener(NATIVE_BACK_EVENT, onBack);
  }, [mobile, user, route, activeTab, homeEntry, userId, copy, navigate, changeTab]);

  const restoreTabScroll = useCallback(() => {
    if (activeTab === 'chat' || !mainRef.current) return;
    const main = mainRef.current;
    const top = previousUserIdRef.current === userId ? scrollPositionsRef.current[activeTab] : 0;
    const selector = { home: '.home-variants', charts: '.charts-insights', profile: '.profile-view' }[activeTab];
    const restore = () => {
      if (!main.querySelector(selector)) return false;
      main.scrollTop = top;
      return true;
    };
    if (restore()) return;
    // Data inside a loaded chunk may still be pending. Stop watching as soon as its view is ready.
    const observer = new MutationObserver(() => { if (restore()) observer.disconnect(); });
    observer.observe(main, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [activeTab, userId]);

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname.replace(/\/$/, '') || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (loading || (user && !profileReady)) return;
    if (window.location.pathname !== route) {
      window.history.replaceState(null, '', route);
      setPath(route);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [loading, user, profileReady, route, path]);

  useEffect(() => {
    if (loading || !profileReady || route !== '/app') return;
    const preload = () => { void Promise.allSettled([loadChatView(), loadChartsView(), loadProfileView()]); };
    if (window.requestIdleCallback) {
      const idleId = window.requestIdleCallback(preload);
      return () => window.cancelIdleCallback(idleId);
    }
    const timer = window.setTimeout(preload, 1500);
    return () => window.clearTimeout(timer);
  }, [loading, profileReady, route]);

  useLayoutEffect(() => {
    const shell = appShellRef.current;
    if (isCoachLayout && shell) return followCoachViewport(shell);
  }, [isCoachLayout]);

  if (loading && !user) {
    return <main data-entry-pending className="auth-entry min-h-dvh flex items-center justify-center p-4"><p role="status" className="auth-secondary text-sm">{copy.shell.loadingSession}</p></main>;
  }

  if (!user) {
    return <><Toaster position="bottom-right" containerStyle={{ bottom: 'var(--feedback-offset)' }} toastOptions={{ style: { maxWidth: 'min(24rem, calc(100vw - 2rem))' } }} />
      <Suspense fallback={null}><AccountDeletionRecovery key="signed-out-deletion" recoveryOnly owner={null} language={language} /></Suspense>
      {route === '/register'
        ? <Suspense fallback={<p role="status">{copy.shell.loadingSession}</p>}><RegistrationEntry onLogin={() => navigate('/login')} /></Suspense>
        : route === '/login'
        ? <AuthModal key={route} presentation="page" initialMode="login"
          onClose={() => navigate(mobile ? '/login' : '/')} onModeChange={mode => navigate(mode === 'login' ? '/login' : '/register')} />
        : <LandingPage onNavigate={navigate} />}
    </>;
  }

  if (!loading && (!profileReady || !activeProfile)) {
    return <main className="auth-entry min-h-dvh flex items-center justify-center p-4">
      <div className="auth-entry-card w-full max-w-sm text-center">
        <p role="alert">{copy.shell.profileUnavailable}</p>
        <Suspense fallback={null}><AccountDeletionRecovery key={user.id} recoveryOnly owner={user.id} language={language} /></Suspense>
        <button type="button" className="auth-primary w-full mt-6 p-3" onClick={() => window.location.reload()}>{copy.shell.retry}</button>
        <SignOutButton key={user.id} language={language} className="auth-secondary p-3 min-h-11" signOut={signOut}>{access[language].signOut.action}</SignOutButton>
      </div>
    </main>;
  }

  if (!loading && profileReady && resolvingRegistration) {
    return <><Toaster position="bottom-right" />
      <Suspense fallback={<p role="status">{copy.shell.loadingSession}</p>}>
        <RegistrationGate key={user.id} owner={user.id} />
      </Suspense>
    </>;
  }

  if (!loading && profileReady && activeProfile && route === '/onboarding') {
    return <><Toaster position="bottom-right" containerStyle={{ bottom: 'var(--feedback-offset)' }} toastOptions={{ style: { maxWidth: 'min(24rem, calc(100vw - 2rem))' } }} /><Onboarding key={user.id} profile={activeProfile} onComplete={completeOnboarding} onSignOut={signOut} /></>;
  }

  const tabSkeleton = <ViewSkeleton view={activeTab} language={language}
    coachHistory={isCoachLayout && user ? { ownerId: user.id, conversations: coachConversations } : undefined} />;

  return (
    <CommercialExperience.Provider value={commercialExperience}>
    <div ref={appShellRef} data-tab={activeTab} className={`app-shell ${isCoachLayout ? 'app-shell-coach' : activeTab === 'home' ? 'app-shell-fitness' : ''} h-screen flex flex-col md:flex-row overflow-hidden`}>
      {recovery && <RecordRecovery key={recovery.operationId} {...recovery} language={language} />}
      <Toaster position="bottom-right" containerStyle={{ bottom: 'var(--feedback-offset)' }} toastOptions={{ style: { background: 'var(--fit-surface)', color: 'var(--fit-ink)', border: '1px solid var(--fit-rule)', maxWidth: 'min(24rem, calc(100vw - 2rem))' } }} />
      
      {/* Desktop Sidebar */}
      <Sidebar 
        language={language}
        activeTab={activeTab} 
        onTabChange={changeTab}
        onAuthOpen={() => setIsAuthOpen(true)}
      />

      <div className="app-stage flex-1 flex flex-col h-full overflow-hidden relative">
        {/* Main Content Area */}
        <main ref={mainRef} aria-busy={loading ? 'true' : undefined} className="app-main flex-1 flex flex-col overflow-y-auto p-0 md:p-8 pb-[var(--glass-nav-content-reserve)] md:pb-8 w-full">
          {activeTab === 'home' && route === '/app' && (
            <header className="home-header">
              <div className="home-heading-brand">
                <img src="/brand/calori-logo-symbol.png" alt="" className="brand-symbol" />
                <h1 className="screen-title">
                  {mobileEnvironment?.channel === 'beta' ? 'Calori Beta' : <>
                    <span className="md:hidden">Calori</span>
                    <span className="hidden md:inline">{copy.tabs.home}</span>
                  </>}
                </h1>
              </div>
            </header>
          )}
          <div className="app-content p-4 md:p-0">
            {loading || !profileReady || !activeProfile ? (
              tabSkeleton
            ) : (
              <Suspense fallback={tabSkeleton}>
                <RestoreTabScroll key={`${userId}:${activeTab}`} onReady={restoreTabScroll}>
                  {activeTab === 'home' && registration?.welcome && (
                    <aside className="mb-4 flex items-center gap-3 rounded-2xl border border-orange-500/30 bg-orange-500/10 px-4 py-3">
                      <p role="status" className="flex-1 break-words">
                        <strong>{language === 'en' ? 'Welcome to CALORI' : '¡Hola'}, {activeProfile.name}!</strong>{' '}
                        {language === 'en' ? 'Let’s log your first meal.' : 'Empecemos registrando tu primera comida.'}
                      </p>
                      <button type="button" aria-label={language === 'en' ? 'Close' : 'Cerrar'} className="min-h-11 min-w-11"
                        onClick={() => finishRegistration(user.id, registration.preferences)}>×</button>
                    </aside>
                  )}
                  {activeTab === 'home' && <HomeView key={user.id} activeProfile={activeProfile} updateRecord={updateRecord} habitDrafts={habitDrafts}
                    viewState={homeContext?.ownerId === user.id ? homeContext.value : undefined}
                    onViewStateChange={value => setHomeContext({ ownerId: user.id, value })}
                    onEntryActiveChange={reportEntryActivity} />}
                  {activeTab === 'chat' && <ChatView language={language} scrollContainer={mainRef} readingPositions={coachReadingPositions} composerDraft={composerDraft} />}
                  {activeTab === 'charts' && <ChartsView selection={chartSelection} onHome={() => changeTab('home')} />}
                  {activeTab === 'profile' && <ProfileView key={user.id} language={language} beforeLeave={profileBeforeLeave} />}
                </RestoreTabScroll>
              </Suspense>
            )}
          </div>
        </main>
      </div>
      
      {/* Mobile Bottom Nav */}
      {user && (
        <BottomNav language={language} activeTab={activeTab} onTabChange={changeTab} />
      )}

      {isAuthOpen && (
        <AuthModal onClose={() => setIsAuthOpen(false)} />
      )}
      {commercialOwner && plansOwner === commercialOwner && (commercialResource.status === 'ready' || commercialResource.status === 'disabled') && (
        <Suspense fallback={null}>
          <CommercialPlans key={commercialOwner + ':' + commercialResource.status} userId={commercialOwner}
            status={commercialResource.status === 'ready' ? commercialResource.value : null} language={language} onClose={closePlans} />
        </Suspense>
      )}
    </div>
    </CommercialExperience.Provider>
  );
}

export default App;
