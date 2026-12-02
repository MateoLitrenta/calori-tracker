import './HomeSkeleton.css';
import './CoachFitness.css';
import './CoachComposer.css';
import './FitnessCharts.css';
import './SegmentedControl.css';
import './ChartsSkeleton.css';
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
  return (
    <div key={view} role="status" aria-live="polite" aria-label="Cargando"
      className={`view-skeleton view-skeleton-${view}`}>
      <span className="sr-only">Cargando…</span>
      <h1 className="screen-title">Perfil</h1>
      <div aria-hidden="true" className="skeleton-surface skeleton-profile">
        <div className="skeleton-identity"><span className="skeleton-block skeleton-avatar" /><span className="skeleton-block skeleton-line" /></div>
        <div className="skeleton-grid"><span className="skeleton-block" /><span className="skeleton-block" /><span className="skeleton-block" /><span className="skeleton-block" /></div>
      </div>
      <div aria-hidden="true" className="skeleton-grid skeleton-widgets"><span className="skeleton-surface" /><span className="skeleton-surface" /><span className="skeleton-surface" /></div>
      <div aria-hidden="true" className="skeleton-surface skeleton-secondary"><span className="skeleton-block skeleton-line" /></div>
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
              {['Consumidas', 'Gasto estimado'].map((metric, index) => <div key={metric}>
                <dt><i />{metric}</dt>
                <dd><span className="charts-skeleton-block charts-skeleton-value" />
                  <span className="charts-unit"><span className="charts-skeleton-block charts-skeleton-unit" />
                    <span className="charts-average-base"><span className="charts-skeleton-block charts-skeleton-label" />
                      {index === 1 && <span className="charts-skeleton-extra-line"><span className="charts-skeleton-block charts-skeleton-unit" /></span>}
                    </span>
                  </span>
                </dd>
              </div>)}
            </dl>
          </div>
        </div>
        <div className="charts-summary-foot charts-skeleton-summary-foot">
          <p className="charts-summary-note"><span className="charts-skeleton-block charts-skeleton-caption" />
            <span className="charts-skeleton-extra-line"><span className="charts-skeleton-block charts-skeleton-label" /></span>
          </p>
          <span className="charts-method charts-skeleton-method"><span className="charts-skeleton-block" /></span>
        </div>
      </section>

      <section aria-hidden="true" className="charts-panel charts-energy">
        <div className="charts-plot-heading">
          <div>
            <h2>Consumidas vs gasto</h2>
            <p className="charts-secondary"><span className="charts-skeleton-block charts-skeleton-caption" /></p>
          </div>
          <div className="charts-legend"><span><i />Consumidas</span><span><i />Gasto estimado</span></div>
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
