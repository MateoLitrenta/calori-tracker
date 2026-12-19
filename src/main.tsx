import './index.css'
import './components/BottomNavGesture.css'
import './components/AuthEntry.css'
import './components/LandingNavigation.css'
import './i18n/LanguageSelector.css'
import './components/LandingPage.css'
import './DesktopExperience.css'
import './FitnessSystem.css'
import './components/NavigationGlass.css'
import './components/AuthWide.css'

const publicHero = document.querySelector<HTMLImageElement>('#landing-startup .lp-hero-screen img')
let started = false
function startApplication() {
  if (started) return
  started = true
  if (import.meta.env.VITE_CALORI_MOBILE === 'true') {
    void import('./MobileEntry')
  } else if (location.pathname.replace(/\/$/, '') === '/reset-password' ||
      new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery') {
    void import('./RecoveryEntry')
  } else {
    void import('./AppEntry')
  }
}

if (publicHero && import.meta.env.VITE_CALORI_MOBILE !== 'true') {
  // Let the public hero paint before loading the application runtime.
  // A slow or broken image must not hold up the handoff indefinitely.
  const timeout = window.setTimeout(startApplication, 1200)
  const afterPaint = () => window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
    window.clearTimeout(timeout)
    startApplication()
  }))
  void publicHero.decode().then(afterPaint, afterPaint)
} else {
  startApplication()
}
