import type { MouseEvent, ReactNode } from 'react';
import { Plus } from '@phosphor-icons/react';
import { useTheme } from './ThemeProvider';
import ThemeToggle from './ThemeToggle';
import LandingNavigation from './LandingNavigation';
import './LandingPage.css';

type PublicPath = '/login' | '/register';

type LandingPageProps = {
  onNavigate: (path: PublicPath) => void;
};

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

function shotAttributes(shot: Shot, tone: Tone, sizes: string) {
  const base = '/landing/product/' + shot + '-' + tone;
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
  const tone = theme === 'dark' ? 'dark' : 'light';
  const narrow = '(max-width: 640px)';
  const dark = '(prefers-color-scheme: dark)';
  const source = (name: Shot, color: Tone, widthHint: string) => {
    const { srcSet, sizes, width, height } = shotAttributes(name, color, widthHint);
    return { srcSet, sizes, width, height };
  };

  return (
    <picture className="lp-product-shot">
      {narrowShot && theme === 'system' && <source media={narrow + ' and ' + dark} {...source(narrowShot, 'dark', narrowSizes)} />}
      {narrowShot && <source media={narrow} {...source(narrowShot, tone, narrowSizes)} />}
      {theme === 'system' && <source media={dark} {...source(shot, 'dark', sizes)} />}
      <img {...shotAttributes(shot, tone, sizes)} alt={alt} loading={priority ? 'eager' : 'lazy'}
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

function BrandLink() {
  return <a href="/" className="lp-brand" aria-label="Calori, inicio">
    <img src="/brand/calori-favicon.png" alt="" width="36" height="36" />
    <span>Calori</span>
  </a>;
}

export default function LandingPage({ onNavigate }: LandingPageProps) {
  const { theme } = useTheme();

  return (
    <div className="landing-page">
      <a className="lp-skip-link" href="#lp-main">Ir al contenido</a>
      <LandingNavigation brand={<BrandLink />} actions={<>
        <PublicLink path="/login" onNavigate={onNavigate} className="lp-nav-login">Iniciar sesión</PublicLink>
        <PublicLink path="/register" onNavigate={onNavigate} className="lp-button lp-button-small">Empezá gratis</PublicLink>
        <div className="lp-theme-toggle"><ThemeToggle /></div>
      </>} mobileLogin={<PublicLink path="/login" onNavigate={onNavigate} className="lp-mobile-login">Iniciar sesión</PublicLink>} />

      <main id="lp-main" tabIndex={-1}>
        <section className="lp-hero lp-container" aria-labelledby="lp-hero-title">
          <div className="lp-hero-copy">
            <h1 id="lp-hero-title">Más que contar calorías. <em>Entendé tu progreso.</em></h1>
            <p className="lp-intro">Registrá tus comidas y entrenamientos, entendé tu balance y pedile al Coach IA propuestas basadas en tus registros.</p>
            <div className="lp-actions">
              <PublicLink path="/register" onNavigate={onNavigate} className="lp-button">Empezá gratis</PublicLink>
              <a href="#registro" className="lp-button lp-button-quiet">Cómo funciona</a>
            </div>
          </div>
          <figure className="lp-hero-visual">
            <div className="lp-hero-stage">
              <div className="lp-hero-screen">
                <ProductShot shot="inicio-desktop" narrowShot="inicio-mobile" theme={theme} priority
                  sizes="(min-width: 1260px) 850px, (min-width: 64rem) 69vw, 88vw"
                  alt="Inicio de Calori con el balance energético y los registros de pasos, agua y peso" />
              </div>
              <div className="lp-hero-phone">
                <ProductShot shot="coach-mobile" theme={theme} sizes="200px" alt="Conversación de demostración en Coach, en la vista móvil" />
              </div>
            </div>
            <figcaption>Calori con datos de demostración.</figcaption>
          </figure>
        </section>

        <section id="registro" tabIndex={-1} className="lp-feature lp-register lp-container" aria-labelledby="lp-register-title">
          <div className="lp-feature-copy">
            <p className="lp-section-label">Registro inteligente</p>
            <h2 id="lp-register-title">De tu plato a tu registro.</h2>
            <p>Calori estima alimentos, porciones y calorías a partir de lo que le contás o mostrás. Revisá la propuesta, ajustá lo que haga falta y guardala en tu día.</p>
            <dl className="lp-methods">
              <div><dt>Texto</dt><dd>Escribí lo que comiste.</dd></div>
              <div><dt>Foto</dt><dd>Mostrá lo que hay en tu plato.</dd></div>
              <div><dt>Voz</dt><dd>Dictale el registro al Coach.</dd></div>
            </dl>
          </div>
          <div className="lp-device-stage lp-register-stage">
            <figure>
              <ProductShot shot="registro" theme={theme} alt="Foto del plato de pollo, arroz y verduras con la estimación editable y la acción Guardar comida" />
              <figcaption>Revisá la estimación</figcaption>
            </figure>
            <figure className="lp-register-receipt">
              <ProductShot shot="registro-confirmacion" theme={theme} sizes="(max-width: 420px) calc(100vw - 3rem), 340px"
                alt="Confirmación y registro guardado del almuerzo en Inicio" />
              <figcaption>Guardá la comida en tu día</figcaption>
            </figure>
          </div>
        </section>

        <section id="coach" tabIndex={-1} className="lp-coach lp-band" aria-labelledby="lp-coach-title">
          <div className="lp-container">
            <div className="lp-section-heading">
              <div><p className="lp-section-label">Coach IA</p><h2 id="lp-coach-title">Tu próximo paso, con contexto.</h2></div>
              <p>Conversá sobre cómo venís y pasá de la pregunta a una propuesta concreta. Acá, Coach comenta el balance del día y prepara el registro de una caminata de 20 minutos. Podés revisar sus propuestas de comidas, entrenamientos u objetivos antes de guardar.</p>
            </div>
            <figure className="lp-coach-stage">
              <ProductShot shot="coach-desktop" narrowShot="coach-mobile" theme={theme} sizes="(min-width: 1080px) 890px, 84vw"
                alt="Conversación de demostración con el contexto del día y una propuesta de entrenamiento para revisar y confirmar" />
            </figure>
          </div>
        </section>

        <section id="entrenamiento" tabIndex={-1} className="lp-feature lp-training lp-container" aria-labelledby="lp-training-title">
          <div className="lp-feature-copy">
            <p className="lp-section-label">Entrenamiento</p>
            <h2 id="lp-training-title">Cada entrenamiento cuenta.</h2>
            <p>Gimnasio, fútbol o running. Registrá cuánto duró la actividad y consultá el gasto estimado junto al resto de tu día.</p>
          </div>
          <figure className="lp-device-stage lp-training-stage">
            <ProductShot shot="entrenamiento" theme={theme} alt="Registros de entrenamiento en Calori con gimnasio, fútbol y running, duración y gasto estimado" />
          </figure>
        </section>

        <section id="objetivos" tabIndex={-1} className="lp-goals lp-band" aria-labelledby="lp-goals-title">
          <div className="lp-container">
            <div className="lp-section-heading">
              <div><p className="lp-section-label">Objetivos inteligentes</p><h2 id="lp-goals-title">Metas concretas. Avances visibles.</h2></div>
              <p>Pedile a Coach metas como completar 12 sesiones de gimnasio y 8 salidas a correr. Confirmá cada propuesta por separado y mirá cómo cerró el período en el historial de Perfil.</p>
            </div>
            <div className="lp-goal-spread">
              <figure>
                <div className="lp-shot-frame"><ProductShot shot="objetivos" narrowShot="objetivos-mobile" theme={theme}
                  sizes="(min-width: 1240px) 610px, (min-width: 769px) 50vw, 86vw"
                  alt="Propuestas deportivas en Coach con confirmación independiente por objetivo" /></div>
                <figcaption>Propuestas y confirmaciones en Coach</figcaption>
              </figure>
              <figure>
                <div className="lp-shot-frame"><ProductShot shot="perfil" narrowShot="perfil-mobile" theme={theme}
                  sizes="(min-width: 1240px) 440px, (min-width: 769px) 39vw, 86vw"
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
              <ProductShot shot="datos" narrowShot="datos-mobile" theme={theme} sizes="(min-width: 1120px) 992px, 87vw"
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
