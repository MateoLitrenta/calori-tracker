import './HomeSkeleton.css';
import './CoachFitness.css';
import './CoachComposer.css';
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
  return (
    <div key={view} role="status" aria-live="polite" aria-label="Cargando"
      className={`view-skeleton view-skeleton-${view}`}>
      <span className="sr-only">Cargando…</span>
      {view === 'charts' ? (
        <header className="charts-header">
          <div className="charts-heading">
            <h1 className="screen-title">Datos</h1>
            <p aria-hidden="true" className="charts-range skeleton-block skeleton-caption" />
          </div>
          <span aria-hidden="true" className="charts-period skeleton-block skeleton-period" />
        </header>
      ) : <h1 className="screen-title">Perfil</h1>}
      {view === 'profile' ? (
        <div aria-hidden="true" className="skeleton-surface skeleton-profile">
          <div className="skeleton-identity"><span className="skeleton-block skeleton-avatar" /><span className="skeleton-block skeleton-line" /></div>
          <div className="skeleton-grid"><span className="skeleton-block" /><span className="skeleton-block" /><span className="skeleton-block" /><span className="skeleton-block" /></div>
        </div>
      ) : (
        <div aria-hidden="true" className="skeleton-surface skeleton-primary"><span className="skeleton-block skeleton-line" /></div>
      )}
      <div aria-hidden="true" className="skeleton-grid skeleton-widgets"><span className="skeleton-surface" /><span className="skeleton-surface" /><span className="skeleton-surface" /></div>
      <div aria-hidden="true" className="skeleton-surface skeleton-secondary"><span className="skeleton-block skeleton-line" /></div>
    </div>
  );
}
