import type { MouseEvent, ReactNode } from 'react';
import { Plus } from '@phosphor-icons/react';
import { landing } from '../i18n/landing';
import type { Language } from '../i18n/language';
import { useLanguage } from '../i18n/languageContext';
import { useTheme } from './ThemeProvider';
import ThemeToggle from './ThemeToggle';
import LandingNavigation from './LandingNavigation';
import LandingPlans from './LandingPlans';
import './LandingPage.css';
import './LandingPlans.css';

type PublicPath = '/login' | '/register';

type LandingPageProps = {
  onNavigate: (path: PublicPath) => void;
  startup?: boolean;
};

const shots = {
  'inicio-desktop': { width: 992, height: 740 },
  'inicio-mobile': { width: 390, height: 690 },
  'coach-desktop': { width: 890, height: 500 },
  'coach-mobile': { width: 390, height: 665 },
  registro: { width: 390, height: 420 },
  'registro-confirmacion': { width: 390, height: 332 },
  entrenamiento: { width: 390, height: 300 },
  objetivos: { width: 680, height: 430 },
  'objetivos-mobile': { width: 390, height: 560 },
  perfil: { width: 570, height: 310 },
  'perfil-mobile': { width: 390, height: 390 },
  datos: { width: 992, height: 772 },
  'datos-mobile': { width: 390, height: 690 },
};
type Shot = keyof typeof shots;
type Theme = ReturnType<typeof useTheme>['theme'];
type Tone = 'light' | 'dark';

function shotAttributes(shot: Shot, tone: Tone, sizes: string, language: Language) {
  const directory = language === 'en' ? '/landing/product/en/' : '/landing/product/';
  const base = directory + shot + '-' + tone;
  const dimensions = shots[shot];
  return {
    src: base + '.webp',
    srcSet: base + '.webp ' + dimensions.width + 'w, ' + base + '@2x.webp ' + dimensions.width * 2 + 'w',
    sizes,
    ...dimensions,
  };
}

const phoneSizes = '(max-width: 420px) calc(100vw - 3rem), 390px';

function ProductShot({ shot, narrowShot, theme, alt, sizes = phoneSizes, narrowSizes = phoneSizes, priority = false }: {
  shot: Shot;
  narrowShot?: Shot;
  theme: Theme;
  alt: string;
  sizes?: string;
  narrowSizes?: string;
  priority?: boolean;
}) {
  const { language } = useLanguage();
  const tone = theme === 'dark' ? 'dark' : 'light';
  const narrow = '(max-width: 640px)';
  const dark = '(prefers-color-scheme: dark)';
  // WebKit can request an eager img's URL before React inserts it into picture.
  const usePictureSource = priority && narrowShot !== undefined;
  const source = (name: Shot, color: Tone, widthHint: string) => {
    const { srcSet, sizes, width, height } = shotAttributes(name, color, widthHint, language);
    return { srcSet, sizes, width, height };
  };

  return (
    <picture className="lp-product-shot">
      {narrowShot && theme === 'system' && <source media={narrow + ' and ' + dark} {...source(narrowShot, 'dark', narrowSizes)} />}
      {narrowShot && <source media={narrow} {...source(narrowShot, tone, narrowSizes)} />}
      {theme === 'system' && <source media={dark} {...source(shot, 'dark', sizes)} />}
      {usePictureSource && <source {...source(shot, tone, sizes)} />}
      <img {...(usePictureSource ? shots[shot] : shotAttributes(shot, tone, sizes, language))} alt={alt} loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'low'} decoding={priority ? 'auto' : 'async'} />
    </picture>
  );
}

function PublicLink({ path, onNavigate, className, children }: {
  path: PublicPath;
  onNavigate: LandingPageProps['onNavigate'];
  className?: string;
  children: ReactNode;
}) {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(path);
  }

  return <a href={path} className={className} onClick={handleClick}>{children}</a>;
}

function BrandLink({ label }: { label: string }) {
  return <a href="/" className="lp-brand" aria-label={label}>
    <img src="/brand/calori-favicon.png" alt="" width="36" height="36" />
    <span>Calori</span>
  </a>;
}

export default function LandingPage({ onNavigate, startup }: LandingPageProps) {
  const { theme } = useTheme();
  const { language } = useLanguage();
  const copy = landing[language];

  return (
    <div className="landing-page">
      <a className="lp-skip-link" href="#lp-main">{copy.skip}</a>
      <div className="lp-consumer-actions lp-container" role="navigation" aria-label={copy.footer.consumerActions}>
        <a href={language === 'en' ? '/withdrawal' : '/arrepentimiento'}>{copy.footer.withdrawal}</a>
        <a href={language === 'en' ? '/cancel-service' : '/baja'}>{copy.footer.cancelService}</a>
      </div>
      <LandingNavigation brand={<BrandLink label={copy.nav.brandHome} />} actions={<>
        <PublicLink path="/login" onNavigate={onNavigate} className="lp-nav-login">{copy.nav.login}</PublicLink>
        <PublicLink path="/register" onNavigate={onNavigate} className="lp-button lp-button-small lp-nav-register">{copy.nav.register}</PublicLink>
        <div className="lp-theme-toggle"><ThemeToggle language={language} startup /></div>
      </>} mobileLogin={<PublicLink path="/login" onNavigate={onNavigate} className="lp-mobile-login">{copy.nav.login}</PublicLink>}
        mobileRegister={<PublicLink path="/register" onNavigate={onNavigate} className="lp-button lp-button-small lp-mobile-register">{copy.nav.register}</PublicLink>} />

      <main id="lp-main" tabIndex={-1}>
        <section className="lp-hero lp-container" aria-labelledby="lp-hero-title">
          <div className="lp-hero-copy">
            <h1 id="lp-hero-title">{copy.hero.headline}{' '}<em>{copy.hero.emphasis}</em></h1>
            <p className="lp-intro">{copy.hero.intro}</p>
            <div className="lp-actions">
              <PublicLink path="/register" onNavigate={onNavigate} className="lp-button">{copy.nav.register}</PublicLink>
              <a href="#registro" className="lp-button lp-button-quiet">{copy.hero.howItWorks}</a>
            </div>
          </div>
          <figure className="lp-hero-visual">
            <div className="lp-hero-stage">
              <div className="lp-hero-screen">
                <ProductShot shot="inicio-desktop" narrowShot="inicio-mobile" theme={theme} priority
                  sizes="(min-width: 1260px) 850px, (min-width: 64rem) 69vw, 88vw"
                  alt={copy.hero.desktopAlt} />
              </div>
              <div className="lp-hero-phone">
                <ProductShot shot="coach-mobile" theme={theme} sizes="200px" alt={copy.hero.phoneAlt} />
              </div>
            </div>
            <figcaption>{copy.hero.demoCaption}</figcaption>
          </figure>
        </section>

        <section id="registro" tabIndex={-1} className="lp-feature lp-register lp-container" aria-labelledby="lp-register-title">
          <div className="lp-feature-copy">
            <p className="lp-section-label">{copy.register.label}</p>
            <h2 id="lp-register-title">{copy.register.title}</h2>
            <p>{copy.register.intro}</p>
            <dl className="lp-methods">
              {Object.entries(copy.register.methods).map(([method, { label, description }]) => (
                <div key={method}><dt>{label}</dt><dd>{description}</dd></div>
              ))}
            </dl>
          </div>
          <div className="lp-device-stage lp-register-stage">
            <figure>
              <ProductShot shot="registro" theme={theme} alt={copy.register.estimateAlt} />
              <figcaption>{copy.register.estimateCaption}</figcaption>
            </figure>
            <figure className="lp-register-receipt">
              <ProductShot shot="registro-confirmacion" theme={theme} sizes="(max-width: 420px) calc(100vw - 3rem), 340px"
                alt={copy.register.receiptAlt} />
              <figcaption>{copy.register.receiptCaption}</figcaption>
            </figure>
          </div>
        </section>

        <section id="coach" tabIndex={-1} className="lp-coach lp-band" aria-labelledby="lp-coach-title">
          <div className="lp-container">
            <div className="lp-section-heading">
              <div><p className="lp-section-label">{copy.coach.label}</p><h2 id="lp-coach-title">{copy.coach.title}</h2></div>
              <p>{copy.coach.intro}</p>
            </div>
            <figure className="lp-coach-stage">
              <ProductShot shot="coach-desktop" narrowShot="coach-mobile" theme={theme} sizes="(min-width: 1080px) 890px, 84vw"
                alt={copy.coach.alt} />
            </figure>
          </div>
        </section>

        <section id="entrenamiento" tabIndex={-1} className="lp-feature lp-training lp-container" aria-labelledby="lp-training-title">
          <div className="lp-feature-copy">
            <p className="lp-section-label">{copy.training.label}</p>
            <h2 id="lp-training-title">{copy.training.title}</h2>
            <p>{copy.training.intro}</p>
          </div>
          <figure className="lp-device-stage lp-training-stage">
            <ProductShot shot="entrenamiento" theme={theme} alt={copy.training.alt} />
          </figure>
        </section>

        <section id="objetivos" tabIndex={-1} className="lp-goals lp-band" aria-labelledby="lp-goals-title">
          <div className="lp-container">
            <div className="lp-section-heading">
              <div><p className="lp-section-label">{copy.goals.label}</p><h2 id="lp-goals-title">{copy.goals.title}</h2></div>
              <p>{copy.goals.intro}</p>
            </div>
            <div className="lp-goal-spread">
              <figure>
                <div className="lp-shot-frame"><ProductShot shot="objetivos" narrowShot="objetivos-mobile" theme={theme}
                  sizes="(min-width: 1240px) 610px, (min-width: 769px) 50vw, 86vw"
                  alt={copy.goals.proposalsAlt} /></div>
                <figcaption>{copy.goals.proposalsCaption}</figcaption>
              </figure>
              <figure>
                <div className="lp-shot-frame"><ProductShot shot="perfil" narrowShot="perfil-mobile" theme={theme}
                  sizes="(min-width: 1240px) 440px, (min-width: 769px) 39vw, 86vw"
                  alt={copy.goals.achievementAlt} /></div>
                <figcaption>{copy.goals.achievementCaption}</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section id="evolucion" tabIndex={-1} className="lp-evolution lp-container" aria-labelledby="lp-evolution-title">
          <div className="lp-section-heading">
            <div><p className="lp-section-label">{copy.evolution.label}</p><h2 id="lp-evolution-title">{copy.evolution.title}</h2></div>
            <p>{copy.evolution.home.leading} <strong>{copy.evolution.home.label}</strong>{copy.evolution.home.trailing}{' '}
              {copy.evolution.data.leading} <strong>{copy.evolution.data.label}</strong>{copy.evolution.data.trailing}</p>
          </div>
          <figure className="lp-evolution-stage">
            <div className="lp-shot-frame">
              <ProductShot shot="datos" narrowShot="datos-mobile" theme={theme} sizes="(min-width: 1120px) 992px, 87vw"
                alt={copy.evolution.alt} />
            </div>
            <figcaption>{copy.evolution.caption}</figcaption>
          </figure>
        </section>

        <LandingPlans language={language} startup={startup} />

        <section id="preguntas" tabIndex={-1} className="lp-faq lp-container" aria-labelledby="lp-faq-title">
          <h2 id="lp-faq-title">{copy.faq.title}</h2>
          <div className="lp-faq-items">
            {Object.entries(copy.faq.questions).map(([id, { question, answer }]) => <details key={id}>
              <summary>{question}<Plus size={19} aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>)}
          </div>
        </section>

        <section className="lp-final lp-container" aria-labelledby="lp-final-title">
          <div className="lp-final-surface">
            <h2 id="lp-final-title">{copy.final.title}</h2>
            <p>{copy.final.intro}</p>
            <PublicLink path="/register" onNavigate={onNavigate} className="lp-button">{copy.nav.register}</PublicLink>
          </div>
        </section>
      </main>

      <footer className="lp-footer lp-container">
        <BrandLink label={copy.nav.brandHome} />
        <p>© {new Date().getFullYear()} Calori</p>
        <nav aria-label={copy.footer.linksLabel}>
          <a href="#planes">{copy.nav.sections.planes}</a>
          <a href="#preguntas">{copy.faq.title}</a>
          <a href={language === 'en' ? '/terms-en' : '/terms'}>{copy.footer.terms}</a>
          <a href={language === 'en' ? '/privacy-en' : '/privacy'}>{copy.footer.privacy}</a>
          <a href={language === 'en' ? '/refunds-en' : '/refunds'}>{copy.footer.refunds}</a>
          <a href={language === 'en' ? '/withdrawal' : '/arrepentimiento'}>{copy.footer.withdrawal}</a>
          <a href={language === 'en' ? '/cancel-service' : '/baja'}>{copy.footer.cancelService}</a>
          <a href="mailto:mateolitrenta@tay-kay.com">{copy.footer.contact}</a>
          <PublicLink path="/login" onNavigate={onNavigate}>{copy.nav.login}</PublicLink>
        </nav>
        <p className="lp-support-hours">{copy.footer.supportArea} · {copy.footer.supportHours}</p>
      </footer>
    </div>
  );
}
