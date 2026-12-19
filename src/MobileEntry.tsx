import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import App from './App';
import PasswordRecoveryPage from './components/PasswordRecoveryPage';
import { ThemeProvider } from './components/ThemeProvider';
import { LanguageProvider } from './i18n/LanguageProvider';
import { useDocumentLanguage } from './i18n/useDocumentLanguage';
import { access } from './i18n/access';
import { AppStoreProvider } from './hooks/useAppStore';
import { supabase } from './lib/supabase';
import { createMobileAuthController, type MobileAuthState } from './lib/mobileAuth.ts';
import { getMobileEnvironment, isNativePlatform } from './lib/mobileEnvironment.ts';
import { createNativeSupabaseFetch } from './lib/caloriApi.ts';
import { createRecoveryPasswordWriter } from './lib/mobileRecoveryPassword.ts';
import { attachMobileLifecycle } from './lib/mobileLifecycle.ts';
import { dispatchNativeBack } from './lib/nativeNavigation.ts';
import { attachNativeLegal } from './lib/nativeLegal.ts';
import './MobileLayout.css';

const mobile = getMobileEnvironment();
if (!mobile) throw new Error('Missing Calori mobile configuration');
const { authCallback, recoveryCallback, channel } = mobile;
const writePassword = createRecoveryPasswordWriter(mobile, isNativePlatform() ? createNativeSupabaseFetch(mobile) : fetch);

// Callback credentials stay in the native event, never in WebView history or logs.
history.replaceState(null, '', '/');

export function MobileRoot() {
  const [state, setState] = useState<MobileAuthState>({ screen: 'starting' });
  const controller = useRef<ReturnType<typeof createMobileAuthController> | null>(null);
  const language = useDocumentLanguage();

  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const resize = () => {
      if (Math.abs(viewport.scale - 1) >= 0.02) return;
      root.style.setProperty('--native-viewport-top', `${viewport.offsetTop}px`);
      root.style.setProperty('--native-viewport-height', `${viewport.height}px`);
    };
    resize();
    viewport.addEventListener('resize', resize);
    viewport.addEventListener('scroll', resize);
    return () => {
      viewport.removeEventListener('resize', resize);
      viewport.removeEventListener('scroll', resize);
      root.style.removeProperty('--native-viewport-top');
      root.style.removeProperty('--native-viewport-height');
    };
  }, []);

  useEffect(() => {
    if (state.screen === 'app') return attachNativeLegal(document);
  }, [state.screen]);

  const navigate = (path: '/login' | '/app') => {
    history.replaceState(null, '', path);
    controller.current?.dismiss();
  };

  useEffect(() => {
    const authController = createMobileAuthController(supabase.auth, setState, { authCallback, recoveryCallback });
    controller.current = authController;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(authController.onAuthStateChange);
    let dispose: (() => Promise<void>) | undefined;
    let mounted = true;
    void attachMobileLifecycle(NativeApp, supabase.auth, {
      onUrl: authController.handleUrl,
      onBack: () => {
        if (dispatchNativeBack(document, window)) return true;
        const current = authController.getState();
        if (current.screen === 'starting' || (current.screen === 'callback' && current.status === 'checking')) return true;
        if (current.screen !== 'app') {
          history.replaceState(null, '', '/login');
          authController.dismiss();
          return true;
        }
        return false;
      },
    }).then(cleanup => {
      if (!mounted) { void cleanup(); return; }
      dispose = cleanup;
      authController.finishLaunch();
    }).catch(() => {
      if (mounted) setState({ screen: 'callback', status: 'failed' });
    });
    return () => {
      mounted = false;
      authController.dispose();
      subscription.unsubscribe();
      if (dispose) void dispose();
    };
  }, []);

  if (state.screen === 'app') return <AppStoreProvider><App /></AppStoreProvider>;
  if (state.screen === 'recovery') return <PasswordRecoveryPage
    key={state.access.status === 'ready' ? state.access.owner : state.access.status}
    access={state.access} onNavigate={navigate}
    onUpdatePassword={password => controller.current?.updateRecoveryPassword(state.access, password, writePassword)
      ?? Promise.resolve({ error: { status: 401 } })} />;

  const failed = state.screen === 'callback' && state.status !== 'checking';
  const platform = Capacitor.getPlatform();
  const expiredNativeBeta = channel === 'beta' && (platform === 'android' || platform === 'ios') &&
    state.screen === 'callback' && state.status === 'expired';
  const copy = access[language];
  const message = expiredNativeBeta ? copy.betaConfirmation.expired : copy.confirmationFailed;
  return <main className="auth-entry min-h-dvh flex items-center justify-center p-4">
    <div className="auth-entry-card w-full max-w-sm text-center">
      <p role={failed ? 'alert' : 'status'}>{failed ? message : copy.pending}</p>
      {failed && <button type="button" className="auth-primary w-full mt-6 p-3" onClick={() => navigate('/login')}>{copy.login.action}</button>}
    </div>
  </main>;
}

// The native listener and PKCE exchange have a single lifetime. Web keeps StrictMode.
createRoot(document.getElementById('root')!).render(
  <ThemeProvider defaultTheme="dark" storageKey="calori-theme"><LanguageProvider><MobileRoot /></LanguageProvider></ThemeProvider>,
);
