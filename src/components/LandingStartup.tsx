import { renderToStaticMarkup } from 'react-dom/server';
import LandingPage from './LandingPage';
import { ThemeProvider } from './ThemeProvider';
import { LanguageProvider } from '../i18n/LanguageProvider';
import type { Language } from '../i18n/language';

export function renderLandingStartup(language: Language) {
  return renderToStaticMarkup(
    <ThemeProvider defaultTheme="light">
      <LanguageProvider initialLanguage={language}>
        <LandingPage startup onNavigate={() => {}} />
      </LanguageProvider>
    </ThemeProvider>,
  );
}
