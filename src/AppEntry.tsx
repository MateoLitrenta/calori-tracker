import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ThemeProvider } from './components/ThemeProvider'
import { LanguageProvider } from './i18n/LanguageProvider'
import { AppStoreProvider } from './hooks/useAppStore'

declare const __CALORI_PREVIEW_COMMIT__: string;
if (typeof __CALORI_PREVIEW_COMMIT__ !== 'undefined' && __CALORI_PREVIEW_COMMIT__ && new URLSearchParams(location.search).get('diagnostico') === 'teclado') {
  document.documentElement.dataset.keyboardDiagnostics = 'active';
  void import('./previewKeyboardGeometry').then(m => m.captureKeyboardGeometry(__CALORI_PREVIEW_COMMIT__));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider defaultTheme="dark" storageKey="calori-theme">
      <LanguageProvider>
        <AppStoreProvider>
          <App />
        </AppStoreProvider>
      </LanguageProvider>
    </ThemeProvider>
  </StrictMode>,
)
