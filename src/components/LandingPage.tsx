import type { MouseEvent, ReactNode } from 'react';
import { List, Plus } from '@phosphor-icons/react';
import { useTheme } from './ThemeProvider';
import ThemeToggle from './ThemeToggle';
import './LandingPage.css';

type PublicPath = '/login' | '/register';

type LandingPageProps = {
  onNavigate: (path: PublicPath) => void;
};

const sectionLinks = [
  { id: 'registro', label: 'Registro' },
  { id: 'coach', label: 'Coach' },
  { id: 'entrenamiento', label: 'Entrenamiento' },
  { id: 'objetivos', label: 'Objetivos' },
  { id: 'evolucion', label: 'Evolución' },
] as const;

const questions = [
  {
    question: '¿Qué es Calori?',
    answer: 'Calori es una app para registrar comidas y entrenamientos, consultar tu balance energético y seguir tus objetivos. También podés conversar con Coach sobre tus registros.',
  },
  {
    question: '¿Cómo funcionan las estimaciones mediante IA?',
    answer: 'Calori puede usar la foto o la descripción de una comida para proponer alimentos, porciones y calorías aproximadas. El resultado depende de los datos disponibles, los ingredientes y la preparación.',
  },
  {
    question: '¿Puedo corregir una estimación antes de guardarla?',
    answer: 'Sí. Podés revisar la propuesta, ajustar los detalles y confirmar cuando esté lista.',
  },
  {
    question: '¿Puedo registrar entrenamientos?',
    answer: 'Sí. Podés registrar gimnasio, fútbol, running y otras actividades, con su duración y gasto estimado.',
  },
  {
    question: '¿Cómo funciona el Coach?',
    answer: 'Coach usa el contexto de los registros disponibles para responder sobre tu evolución o preparar propuestas de comidas, entrenamientos y objetivos. Sus respuestas son orientativas.',
  },
  {
    question: '¿Puedo empezar gratis?',
    answer: 'Sí. Podés crear una cuenta gratis y empezar a registrar tus comidas y entrenamientos.',
  },
];

const desktop = { width: 1280, height: 800 };
const mobile = { width: 390, height: 852 };
const shots = {
  'inicio-desktop': desktop,
  'inicio-mobile': mobile,
  'coach-desktop': desktop,
  'coach-mobile': mobile,
  registro: mobile,
  entrenamiento: mobile,
  objetivos: desktop,
  'objetivos-mobile': mobile,
  perfil: desktop,
  'perfil-mobile': mobile,
  datos: desktop,
  'datos-mobile': mobile,
};
type Shot = keyof typeof shots;
type Theme = ReturnType<typeof useTheme>['theme'];

function shotUrl(shot: Shot, theme: 'light' | 'dark') {
  return '/landing/product/' + shot + '-' + theme + '.webp';
}

function ProductShot({ shot, narrowShot, theme, alt, priority = false }: {
  shot: Shot;
  narrowShot?: Shot;
  theme: Theme;
  alt: string;
  priority?: boolean;
}) {
  const tone = theme === 'dark' ? 'dark' : 'light';
  const narrow = '(max-width: 640px)';
  const dark = '(prefers-color-scheme: dark)';
  const dimensions = shots[shot];

  return (
    <picture className="lp-product-shot">
      {narrowShot && theme === 'system' && <source media={narrow + ' and ' + dark}
        srcSet={shotUrl(narrowShot, 'dark')} {...shots[narrowShot]} />}
      {narrowShot && <source media={narrow} srcSet={shotUrl(narrowShot, tone)} {...shots[narrowShot]} />}
      {theme === 'system' && <source media={dark} srcSet={shotUrl(shot, 'dark')} {...dimensions} />}
      <img src={shotUrl(shot, tone)} {...dimensions} alt={alt}
        loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding="async" />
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

function BrandLink() {
  return <a href="/" className="lp-brand" aria-label="Calori, inicio">
    <img src="/brand/calori-favicon.png" alt="" width="36" height="36" />
    <span>Calori</span>
  </a>;
}

function SectionLinks({ onSelect }: { onSelect?: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  return <ul className="lp-section-links">
    {sectionLinks.map(({ id, label }) => <li key={id}><a href={'#' + id} onClick={onSelect}>{label}</a></li>)}
  </ul>;
}

export default function LandingPage({ onNavigate }: LandingPageProps) {
  const { theme } = useTheme();

  return (
    <div className="landing-page">
      <a className="lp-skip-link" href="#lp-main">Ir al contenido</a>
      <header className="lp-header lp-container">
        <BrandLink />
        <nav className="lp-desktop-nav" aria-label="Secciones de Calori"><SectionLinks /></nav>
        <div className="lp-header-actions">
          <PublicLink path="/login" onNavigate={onNavigate} className="lp-nav-login">Iniciar sesión</PublicLink>
          <PublicLink path="/register" onNavigate={onNavigate} className="lp-button lp-button-small">Empezá gratis</PublicLink>
          <div className="lp-theme-toggle"><ThemeToggle /></div>
          <details className="lp-mobile-menu" onKeyDown={event => {
            if (event.key === 'Escape' && event.currentTarget.open) {
              event.currentTarget.open = false;
              event.currentTarget.querySelector('summary')?.focus();
            }
          }}>
            <summary aria-label="Secciones de Calori"><List size={22} aria-hidden="true" /></summary>
            <nav className="lp-mobile-links" aria-label="Navegación móvil">
              <SectionLinks onSelect={event => event.currentTarget.closest('details')?.removeAttribute('open')} />
              <PublicLink path="/login" onNavigate={onNavigate} className="lp-mobile-login">Iniciar sesión</PublicLink>
            </nav>
          </details>
        </div>
      </header>

      <main id="lp-main" tabIndex={-1}>
        <section className="lp-hero lp-container" aria-labelledby="lp-hero-title">
          <div className="lp-hero-copy">
            <h1 id="lp-hero-title">Más que contar calorías. <em>Entendé tu progreso.</em></h1>
            <p className="lp-intro">Registrá lo que comés y cómo entrenás, seguí tus objetivos y conversá con un Coach IA que usa el contexto de tus registros.</p>
            <div className="lp-actions">
              <PublicLink path="/register" onNavigate={onNavigate} className="lp-button">Empezá gratis</PublicLink>
              <PublicLink path="/login" onNavigate={onNavigate} className="lp-button lp-button-quiet">Iniciar sesión</PublicLink>
            </div>
          </div>
          <figure className="lp-hero-visual">
            <div className="lp-hero-stage">
              <div className="lp-hero-screen">
                <ProductShot shot="inicio-desktop" narrowShot="inicio-mobile" theme={theme} priority
                  alt="Inicio de Calori con el balance energético y los registros de pasos, agua y peso" />
              </div>
              <div className="lp-hero-phone">
                <ProductShot shot="coach-mobile" theme={theme} alt="Conversación de demostración en Coach, en la vista móvil" />
              </div>
            </div>
            <figcaption>Calori con datos de demostración.</figcaption>
          </figure>
        </section>

        <section id="registro" tabIndex={-1} className="lp-feature lp-register lp-container" aria-labelledby="lp-register-title">
          <div className="lp-feature-copy">
            <p className="lp-section-label">Registro inteligente</p>
            <h2 id="lp-register-title">Cada comida, a tu manera.</h2>
            <p>Partí de una estimación y ajustá los alimentos, las porciones y las calorías antes de guardar.</p>
            <dl className="lp-methods">
              <div><dt>Texto</dt><dd>Escribí lo que comiste.</dd></div>
              <div><dt>Foto</dt><dd>Mostrá lo que hay en tu plato.</dd></div>
              <div><dt>Voz</dt><dd>Dictale el registro al Coach.</dd></div>
            </dl>
          </div>
          <figure className="lp-device-stage lp-register-stage">
            <ProductShot shot="registro" theme={theme} alt="Formulario real de Calori para revisar una comida estimada a partir de una foto antes de guardarla" />
          </figure>
        </section>

        <section id="coach" tabIndex={-1} className="lp-coach lp-band" aria-labelledby="lp-coach-title">
          <div className="lp-container">
            <div className="lp-section-heading">
              <div><p className="lp-section-label">Coach IA</p><h2 id="lp-coach-title">Conversá sobre cómo venís.</h2></div>
              <p>Preguntá por tu evolución o pedile que prepare una comida, un entrenamiento o una meta. Coach usa el contexto de tus registros disponibles. Sus respuestas son orientativas y vos decidís qué guardar.</p>
            </div>
            <figure className="lp-coach-stage">
              <ProductShot shot="coach-desktop" narrowShot="coach-mobile" theme={theme}
                alt="Conversación de demostración en el Coach de Calori sobre alimentación, entrenamientos y evolución reciente" />
            </figure>
          </div>
        </section>

        <section id="entrenamiento" tabIndex={-1} className="lp-feature lp-training lp-container" aria-labelledby="lp-training-title">
          <div className="lp-feature-copy">
            <p className="lp-section-label">Entrenamiento</p>
            <h2 id="lp-training-title">Tu actividad también cuenta.</h2>
            <p>Registrá una sesión de gimnasio, un partido de fútbol o una salida a correr. Guardá la duración y revisá el gasto estimado junto al resto de tu día.</p>
          </div>
          <figure className="lp-device-stage lp-training-stage">
            <ProductShot shot="entrenamiento" theme={theme} alt="Registros de entrenamiento en Calori con gimnasio, fútbol y running, duración y gasto estimado" />
          </figure>
        </section>

        <section id="objetivos" tabIndex={-1} className="lp-goals lp-band" aria-labelledby="lp-goals-title">
          <div className="lp-container">
            <div className="lp-section-heading">
              <div><p className="lp-section-label">Objetivos inteligentes</p><h2 id="lp-goals-title">Metas concretas. Avances visibles.</h2></div>
              <p>Pedile a Coach dos metas a la vez, como entrenar en el gimnasio y sostener un mínimo de pasos. Revisá y confirmá cada propuesta por separado. Seguí el progreso y consultá los resultados al cerrar el período.</p>
            </div>
            <div className="lp-goal-spread">
              <figure>
                <div className="lp-shot-frame"><ProductShot shot="objetivos" narrowShot="objetivos-mobile" theme={theme}
                  alt="Propuestas deportivas en Coach con confirmación independiente por objetivo" /></div>
                <figcaption>Propuestas y confirmaciones en Coach</figcaption>
              </figure>
              <figure>
                <div className="lp-shot-frame"><ProductShot shot="perfil" narrowShot="perfil-mobile" theme={theme}
                  alt="Último logro cumplido e historial de objetivos en Perfil" /></div>
                <figcaption>Último logro e historial en Perfil</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section id="evolucion" tabIndex={-1} className="lp-evolution lp-container" aria-labelledby="lp-evolution-title">
          <div className="lp-section-heading">
            <div><p className="lp-section-label">Evolución</p><h2 id="lp-evolution-title">Mirá más allá de un día.</h2></div>
            <p>En <strong>Inicio</strong>, consultá el balance y tus registros de pasos, agua y peso. En <strong>Datos</strong>, compará consumo y gasto estimado por semana, mes o año, y abrí el detalle de cada período.</p>
          </div>
          <figure className="lp-evolution-stage">
            <div className="lp-shot-frame">
              <ProductShot shot="datos" narrowShot="datos-mobile" theme={theme}
                alt="Datos de Calori con los selectores Semana, Mes y Año y el gráfico de consumo frente a gasto comparable" />
            </div>
            <figcaption>Balance y gráficos en Datos</figcaption>
          </figure>
        </section>

        <section id="preguntas" tabIndex={-1} className="lp-faq lp-container" aria-labelledby="lp-faq-title">
          <h2 id="lp-faq-title">Preguntas frecuentes</h2>
          <div className="lp-faq-items">
            {questions.map(({ question, answer }) => <details key={question}>
              <summary>{question}<Plus size={19} aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>)}
          </div>
        </section>

        <section className="lp-final lp-container" aria-labelledby="lp-final-title">
          <div className="lp-final-surface">
            <h2 id="lp-final-title">Empezá con lo que hiciste hoy.</h2>
            <p>Creá tu cuenta y registrá tu primera comida o entrenamiento.</p>
            <PublicLink path="/register" onNavigate={onNavigate} className="lp-button">Empezá gratis</PublicLink>
          </div>
        </section>
      </main>

      <footer className="lp-footer lp-container">
        <BrandLink />
        <p>© {new Date().getFullYear()} Calori</p>
        <nav aria-label="Enlaces de Calori">
          <a href="#preguntas">Preguntas frecuentes</a>
          <PublicLink path="/login" onNavigate={onNavigate}>Iniciar sesión</PublicLink>
        </nav>
      </footer>
    </div>
  );
}
