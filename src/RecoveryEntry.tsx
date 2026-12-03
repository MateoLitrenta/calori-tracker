import { createRoot } from 'react-dom/client';
import PasswordRecoveryPage from './components/PasswordRecoveryPage';
import { ThemeProvider } from './components/ThemeProvider';
import { LanguageProvider } from './i18n/LanguageProvider';
import { recoveryListener, type RecoveryAccess } from './lib/passwordRecovery';
import { supabase } from './lib/supabase';

const root = createRoot(document.getElementById('root')!);
const render = (access: RecoveryAccess) => {
  if (access.status !== 'checking' && (location.hash || location.search || location.pathname === '/')) {
    history.replaceState(history.state, '', '/reset-password');
  }
  root.render(<ThemeProvider><LanguageProvider>
    <PasswordRecoveryPage key={access.status === 'ready' ? access.owner : access.status} access={access} />
  </LanguageProvider></ThemeProvider>);
};

const fragment = new URLSearchParams(location.hash.slice(1));
const hasCallback = (fragment.get('type') === 'recovery' && fragment.has('access_token')) ||
  new URLSearchParams(location.search).has('code');
if (hasCallback) {
  render({ status: 'checking' });
  // Register immediately, before SDK initialization can deliver its recovery event.
  supabase.auth.onAuthStateChange(recoveryListener(render));
} else {
  render({ status: 'expired' });
}
