import { renderToStaticMarkup } from 'react-dom/server';
import LandingPage from './LandingPage';
import { ThemeProvider } from './ThemeProvider';

export function renderLandingStartup(tone: 'light' | 'dark') {
  return renderToStaticMarkup(
    <ThemeProvider defaultTheme={tone}>
      <LandingPage onNavigate={() => {}} />
    </ThemeProvider>,
  );
}
