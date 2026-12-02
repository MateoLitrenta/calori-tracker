import './HomeSkeleton.css';
import './CoachFitness.css';
import './CoachComposer.css';
import './FitnessCharts.css';
import './SegmentedControl.css';
import './ChartsSkeleton.css';
import './FitnessProfile.css';
import './ProfileAchievements.css';
import './ProfileSkeleton.css';
import type { Tab } from './BottomNav';
import type { CoachConversationStore } from '../lib/coachConversation';
import { formatDateStr } from '../utils/helpers';

export default function ViewSkeleton({ view, coachHistory }: {
  view: Tab;
  coachHistory?: { ownerId: string; conversations?: CoachConversationStore };
}) {
  if (view === 'chat') return (
    <div key={view} role="status" aria-live="polite" aria-label="Cargando" className="assistant-view view-skeleton view-skeleton-chat"
      data-desktop-welcome={!!coachHistory && !coachHistory.conversations?.hasTodayMessages(coachHistory.ownerId, formatDateStr(new Date()))}>
      <span className="sr-only">Cargando Coach…</span>
      <header className="chat-heading">
        <img src="/brand/calori-logo-symbol.png" alt="" className="brand-symbol brand-symbol-assistant" />
        <div className="chat-heading-title">
          <h1 className="screen-title">Coach</h1>
          <p>Nutrición y entrenamiento</p>
        </div>
        <div className="chat-heading-actions" aria-hidden="true">
          <div className="coach-placeholder-tool"><i /><span>Mis objetivos</span></div>
          <div className="coach-placeholder-tool"><i /><span>Historial</span></div>
          <div className="coach-placeholder-tool"><i /><span>Nueva<span className="coach-action-detail"> conversación</span></span></div>
        </div>
      </header>
      <div className="coach-placeholder-observation" aria-hidden="true"><i /></div>
      <div className="chat-messages coach-placeholder-reader" aria-hidden="true">
        <i /><i /><i />
        <div className="coach-placeholder-welcome">
          <div><i /><i /><i /><i /></div>
          <section><i /><i /><i /></section>
        </div>
      </div>
      <footer className="chat-composer" aria-hidden="true">
        <div className="coach-placeholder-suggestions"><i /></div>
        <div className="chat-composer-frame coach-placeholder-composer"><i /><i /><i /><i /></div>
      </footer>
    </div>
  );
  if (view === 'home') return (
    <div key={view} role="status" aria-live="polite" aria-label="Cargando" className="view-skeleton view-skeleton-home">
      <span className="sr-only">Cargando Inicio…</span>
      <div className="home-placeholder-date" aria-hidden="true">
        <div className="placeholder-date-heading"><i /><i /><i /></div>
        <div className="placeholder-week">{Array.from({ length: 7 }, (_, day) => <i key={day} />)}</div>
      </div>
      <div className="home-placeholder-balance" aria-hidden="true">
        <div className="placeholder-readout"><i /><i /><i /></div>
        <div className="placeholder-channels"><div><i /><i /></div><div><i /><i /></div></div>
        <div className="placeholder-footnote"><i /><i /></div>
      </div>
      <div className="home-placeholder-journal" aria-hidden="true">
        <div className="home-placeholder-actions"><i /><i /></div>
        <div id="fitness-daily-entries" className="home-placeholder-records">
          <i className="placeholder-label" />
          {[3, 6, 7, 1].map((fragments, row) => <div className="placeholder-record" key={row}>
            <i className="placeholder-thumb" />
            <div className="placeholder-copy">
              <span>{Array.from({ length: fragments }, (_, part) => <i key={part} />)}</span>
              <i className="placeholder-meta" />
            </div>
            <i className="placeholder-kcal" />
          </div>)}
        </div>
        <div className="home-placeholder-habits">
          <i className="placeholder-label" />
          <div className="placeholder-habit-list">
            {[0, 1, 2].map(slot => <div className="placeholder-habit" key={slot}><i /><i /><i /></div>)}
          </div>
        </div>
      </div>
      <div className="home-placeholder-history" aria-hidden="true"><i className="placeholder-label" /></div>
    </div>
  );
  if (view === 'charts') return renderChartsSkeleton();
  return renderProfileSkeleton();
}

function renderProfileSkeleton() {
  return (
    <div key="profile" role="status" aria-live="polite" aria-label="Cargando" className="view-skeleton view-skeleton-profile">
      <span className="sr-only">Cargando Perfil…</span>
      <h1 className="screen-title profile-page-title">Perfil</h1>
      <section aria-hidden="true" className="profile-panel profile-personal-panel">
        <div className="profile-identity">
          <div className="profile-avatar-frame"><span className="profile-avatar profile-skeleton-avatar" /></div>
          <div className="profile-identity-copy">
            <h2><span className="profile-skeleton-copy">Perfil</span></h2>
          </div>
          <div className="profile-actions profile-photo-actions">
            <span className="profile-button">
              <span className="profile-skeleton-icon profile-skeleton-caret" /><span className="profile-skeleton-copy">Cambiar foto</span>
            </span>
          </div>
        </div>
        <div className="profile-personal">
          <div className="profile-personal-heading">
            <h3 className="profile-subheading">Datos personales</h3>
            <span className="profile-button">
              <span className="profile-skeleton-icon profile-skeleton-caret" /><span className="profile-skeleton-copy">Editar perfil</span>
            </span>
          </div>
          <dl className="profile-facts">
            <div className="profile-fact-weight">
              <dt>Peso actual registrado</dt>
              <dd>
                <span className="profile-weight-value profile-skeleton-weight">
                  <span className="profile-skeleton-mark profile-skeleton-value" /> <small>kg</small>
                </span>
                <span className="profile-muted profile-weight-note"><span className="profile-skeleton-copy">Medición del 1 de diciembre de 2026</span></span>
              </dd>
            </div>
            <div className="profile-fact-base">
              <dt>Peso base para estimaciones</dt><dd><span className="profile-skeleton-copy">00 kg</span></dd>
            </div>
            {['Altura', 'Edad', 'Sexo'].map(label => <div key={label}>
              <dt>{label}</dt><dd><span className="profile-skeleton-mark profile-skeleton-value" /></dd>
            </div>)}
          </dl>
        </div>
        <div className="profile-energy">
          <div className="profile-info-toggle">
            <span className="profile-skeleton-icon" />
            <span>Cómo calculamos tu gasto</span>
            <span className="profile-skeleton-icon profile-skeleton-caret" />
          </div>
        </div>
      </section>

      <section aria-hidden="true" className="profile-panel profile-main-goal" data-editing="false">
        <h2 className="profile-section-title"><span className="profile-skeleton-icon" /> Mi objetivo</h2>
        <div className="profile-main-goal-summary">
          <strong className="profile-main-goal-value"><span className="profile-skeleton-copy">Mantenimiento</span></strong>
          <p className="profile-muted"><span className="profile-skeleton-copy">La ingesta recomendada coincide con tu gasto estimado.</span></p>
        </div>
        <span className="profile-button profile-main-goal-action">
          <span className="profile-skeleton-icon profile-skeleton-caret" /><span className="profile-skeleton-copy">Editar</span>
        </span>
      </section>

      <section aria-hidden="true" className="profile-panel profile-achievements">
        <div className="profile-achievements-overview">
          <header className="profile-achievements-heading">
            <h2 className="profile-section-title">
              <span className="profile-achievements-icon"><span className="profile-skeleton-icon" /></span>
              Logros y objetivos
            </h2>
            <p className="profile-achievements-total"><strong><span className="profile-skeleton-mark profile-skeleton-value" /></strong><span>objetivos cumplidos</span></p>
          </header>
        </div>
        <p className="profile-achievements-feedback profile-achievements-unavailable">
          <span className="profile-skeleton-copy">Acá vas a ver tu último logro cuando cumplas un objetivo.</span>
        </p>
        <div className="profile-achievements-disclosure">
          <div className="profile-achievements-toggle">Historial de objetivos <span className="profile-skeleton-icon profile-skeleton-caret" /></div>
        </div>
      </section>

      <section aria-hidden="true" className="profile-panel profile-settings">
        <div className="profile-settings-grid">
          <div className="profile-information">
            <h2 className="profile-section-title"><span className="profile-skeleton-icon" /> Apariencia</h2>
            <div className="profile-appearance-row">
              <p className="profile-muted profile-appearance-copy">Elegí cómo querés ver Calori.</p>
              <div className="segmented-control segmented-control--glass profile-theme-control profile-skeleton-theme">
                {['Sistema', 'Claro', 'Oscuro'].map(label => <span key={label} className="profile-skeleton-segment">
                  <span>{label}</span>
                </span>)}
              </div>
            </div>
          </div>
          <div className="profile-account-panel">
            <h2 className="profile-section-title"><span className="profile-skeleton-icon" /> Cuenta y seguridad</h2>
            <div className="profile-setting-row">
              <div className="min-w-0"><p className="profile-label">Correo electrónico</p>
                <p className="profile-setting-value profile-email"><span className="profile-skeleton-copy">persona@example.test</span></p>
              </div>
            </div>
            <div className="profile-setting-row profile-password-row">
              <p className="profile-label">Contraseña</p>
              <span className="profile-button"><span className="profile-skeleton-copy">Cambiar</span></span>
            </div>
            <span className="profile-button profile-signout">
              <span className="profile-skeleton-icon" /><span className="profile-skeleton-copy">Cerrar sesión</span>
            </span>
          </div>
        </div>
      </section>

      <div aria-hidden="true" className="profile-panel profile-management">
        <div className="profile-section-title profile-skeleton-management">
          <span className="profile-skeleton-icon" /> Gestión de datos <span className="profile-skeleton-icon profile-skeleton-caret" />
        </div>
      </div>
    </div>
  );
}

function renderChartsSkeleton() {
  return (
    <div key="charts" role="status" aria-live="polite" aria-label="Cargando" className="charts-view view-skeleton view-skeleton-charts">
      <span className="sr-only">Cargando Datos…</span>
      <header className="charts-header">
        <div className="charts-heading">
          <h1 className="screen-title">Datos</h1>
          <p aria-hidden="true" className="charts-range"><span className="charts-skeleton-block charts-skeleton-date" /></p>
        </div>
        <div aria-hidden="true" className="segmented-control segmented-control--glass charts-period charts-skeleton-period">
          <span className="segmented-control-indicator" />
          {['Semana', 'Mes', 'Año'].map(period => <span key={period} className="charts-skeleton-segment">
            <span className="charts-skeleton-segment-label">{period}</span>
          </span>)}
        </div>
      </header>

      <section aria-hidden="true" className="charts-panel charts-summary">
        <div className="charts-summary-body">
          <div className="charts-summary-balance">
            <h3><span className="charts-skeleton-block charts-skeleton-label" /></h3>
            <p className="charts-balance-value"><span className="charts-skeleton-block charts-skeleton-value" /></p>
            <span className="charts-unit"><span className="charts-skeleton-block charts-skeleton-unit" /></span>
            <p className="charts-balance-label"><span className="charts-skeleton-block charts-skeleton-unit" /></p>
          </div>
          <div className="charts-summary-secondary">
            <dl className="charts-summary-metrics">
              {['Consumidas', 'Gasto comparable'].map(metric => <div key={metric}>
                <dt>{metric}</dt>
                <dd><span className="charts-skeleton-block charts-skeleton-value" />
                  <span className="charts-unit"><span className="charts-skeleton-block charts-skeleton-unit" /></span>
                </dd>
              </div>)}
            </dl>
          </div>
        </div>
        <div className="charts-summary-foot charts-skeleton-summary-foot">
          <p className="charts-summary-note"><span className="charts-skeleton-block charts-skeleton-caption" /></p>
          <span className="charts-method charts-skeleton-method"><span className="charts-skeleton-block" /></span>
        </div>
      </section>

      <section aria-hidden="true" className="charts-panel charts-energy">
        <div className="charts-plot-heading">
          <div>
            <h2>Consumidas vs gasto</h2>
            <p className="charts-secondary"><span className="charts-skeleton-block charts-skeleton-caption" /></p>
          </div>
          <div className="charts-legend"><span><i />Consumidas</span><span><i />Gasto comparable</span></div>
        </div>
        <div className="charts-plot" data-period="Semana">
          <div className="charts-scale">
            {[0, 1, 2, 3, 4].map(tick => <span key={tick}><span className="charts-skeleton-block charts-skeleton-tick" /></span>)}
          </div>
          <div className="charts-plot-scroll">
            <div className="charts-bars">
              {[0, 1, 2, 3, 4, 5, 6].map(day => <div key={day}>
                <div className="charts-bucket">
                  <div className="charts-bar-pair">
                    <span className="charts-bar-track"><span className="charts-bar charts-skeleton-block" /></span>
                    <span className="charts-bar-track"><span className="charts-bar charts-skeleton-block" /></span>
                  </div>
                  <span className="charts-bucket-label"><span className="charts-skeleton-block charts-skeleton-tick" /></span>
                  <span className="charts-bucket-balance"><span className="charts-skeleton-block charts-skeleton-tick" /></span>
                </div>
              </div>)}
            </div>
          </div>
        </div>
        <div className="charts-plot-footer">
          <p className="charts-axis-caption"><span className="charts-skeleton-block charts-skeleton-caption" /></p>
          <p className="charts-scroll-hint charts-skeleton-scroll-hint"><span className="charts-skeleton-block charts-skeleton-caption" /></p>
        </div>
        <div className="charts-detail-slot">
          <div className="charts-detail">
            <div className="charts-detail-header"><h3><span className="charts-skeleton-block charts-skeleton-label" /></h3></div>
            <dl>
              {[0, 1, 2].map(metric => <div key={metric}>
                <dt><span className="charts-skeleton-block charts-skeleton-unit" /></dt>
                <dd><span className="charts-skeleton-block charts-skeleton-label" /></dd>
              </div>)}
            </dl>
            <p className="charts-secondary charts-detail-caption"><span className="charts-skeleton-block charts-skeleton-caption" /></p>
          </div>
        </div>
      </section>

      <section aria-hidden="true" className="charts-panel charts-activity-panel">
        <h2>Actividad</h2>
        <div className="charts-activity">
          {[0, 1, 2, 3].map(metric => <div key={metric}>
            <span className="charts-skeleton-block charts-skeleton-icon" />
            <h3><span className="charts-skeleton-block charts-skeleton-label" /></h3>
            <p className="charts-activity-value"><span className="charts-skeleton-block charts-skeleton-unit" /></p>
            <p className="charts-secondary"><span className="charts-skeleton-block charts-skeleton-unit" /></p>
          </div>)}
        </div>
      </section>

      <section aria-hidden="true" className="charts-panel charts-comparison">
        <h2>Comparado con el período anterior</h2>
        <div className="charts-comparison-periods">
          {[0, 1].map(period => <div key={period}>
            <h3><span className="charts-skeleton-block charts-skeleton-label" /></h3>
            <p><span className="charts-skeleton-block charts-skeleton-caption" /></p>
          </div>)}
        </div>
        <dl>
          {[0, 1, 2].map(metric => <div key={metric}>
            <dt><span className="charts-skeleton-block charts-skeleton-unit" /></dt>
            <dd><span className="charts-skeleton-block charts-skeleton-label" /></dd>
          </div>)}
        </dl>
        <p className="charts-secondary"><span className="charts-skeleton-block charts-skeleton-caption" /></p>
      </section>
    </div>
  );
}
