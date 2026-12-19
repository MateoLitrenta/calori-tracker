import { Capacitor } from '@capacitor/core';
import { useLanguage } from '../i18n/languageContext';
import { getMobileEnvironment } from '../lib/mobileEnvironment.ts';
import { validated, writeDraft, type Draft } from '../lib/onbDraft.ts';
import { useTheme } from './ThemeProvider';
import AuthModal from './AuthModal';
import Registration from './Registration';

interface Props {
  onLogin: () => void;
  resume?: { nonce: string; save: (draft: Draft) => void };
}

export default function RegistrationEntry({ onLogin, resume }: Props) {
  const { language, setPreference } = useLanguage();
  const { setTheme } = useTheme();
  const en = language === 'en';
  const platform = Capacitor.getPlatform();
  const closedBeta = getMobileEnvironment()?.channel === 'beta' && (platform === 'android' || platform === 'ios');
  // Staging signup is closed. Confirm a provisioned account before the real ONB ticket resumes.
  if (import.meta.env?.MODE === 'int2' && !resume) {
    return <AuthModal presentation="page" initialMode="register" onClose={onLogin} />;
  }
  return <Registration language={language} onLogin={onLogin} resumeNonce={resume?.nonce}
    closedBeta={!resume && closedBeta}
    onLanguage={() => setPreference(en ? 'es' : 'en')}
    onTheme={() => setTheme(document.documentElement.classList.contains('dark') ? 'light' : 'dark')}
    renderAccount={(draft, back) => resume
      ? <main className="auth-entry min-h-dvh flex items-center justify-center p-4">
          <div className="auth-entry-card w-full max-w-sm text-center">
            <h1 className="text-xl font-bold">{en ? 'Your account is ready' : 'Tu cuenta está lista'}</h1>
            <button className="auth-primary w-full mt-5 p-3" type="button" onClick={() => resume.save(draft)}>
              {en ? 'Save my profile' : 'Guardar mi perfil'}
            </button>
            <button className="auth-secondary p-3 min-h-11" type="button" onClick={back}>{en ? 'Back' : 'Volver'}</button>
          </div>
        </main>
      : <AuthModal presentation="page" initialMode="register" onClose={back}
          onModeChange={mode => { if (mode === 'login') onLogin(); }}
          registration={{
            prepare: async () => {
              if (!validated(draft)) throw Error('Invalid registration');
              await writeDraft({ ...draft, step: 'confirm' });
              return draft.nonce;
            },
            rejected: () => writeDraft({ ...draft, step: 'email' }),
          }} />}
  />;
}
