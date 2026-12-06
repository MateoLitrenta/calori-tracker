import './WeeklyDateNav.css';
import './HomeSkeleton.css';
import './CaloriGlassSelector.css';
import './SelectorSkeleton.css';
import './CoachFitness.css';
import './CoachComposer.css';
import './FitnessCharts.css';
import './ChartsSkeleton.css';
import './FitnessProfile.css';
import './ProfileAchievements.css';
import './ProfileSkeleton.css';
import type { Tab } from './BottomNav';
import type { CoachConversationStore } from '../lib/coachConversation';
import { formatDateStr } from '../utils/helpers';
import { access } from '../i18n/access.ts';
import { common } from '../i18n/common.ts';
import type { Language } from '../i18n/language.ts';
import { appearanceThemes, navigation } from '../i18n/navigation.ts';
import { insights, insightsPeriods } from '../i18n/insights.ts';
import { recordsCopy } from '../i18n/records.ts';

export default function ViewSkeleton({ view, coachHistory, language = 'es' }: {
  view: Tab;
  coachHistory?: { ownerId: string; conversations?: CoachConversationStore };
  language?: Language;
}) {
  const copy = navigation[language];
  const coach = copy.skeleton.coach;
  if (view === 'chat') {
    const welcome = !!coachHistory && !coachHistory.conversations?.hasTodayMessages(coachHistory.ownerId, formatDateStr(new Date()));
    return (
      <div key={view} role="status" aria-live="polite" aria-label={copy.loading} className="assistant-view view-skeleton view-skeleton-chat"
        data-welcome={welcome} data-desktop-welcome={welcome}>
        <span className="sr-only">{copy.loadingView.chat}</span>
        <header className="chat-heading">
          <img src="/brand/calori-logo-symbol.png" alt="" className="brand-symbol brand-symbol-assistant" />
          <div className="chat-heading-title">
            <h1 className="screen-title">{copy.tabs.chat}</h1>
            <p>{coach.subtitle}</p>
          </div>
          <div className="chat-heading-actions" aria-hidden="true">
            <div className="coach-placeholder-tool"><i /><span>{coach.goals}</span></div>
            <div className="coach-placeholder-tool"><i /><span>{coach.history}</span></div>
            <div className="coach-placeholder-tool"><i /><span>{coach.new}<span className="coach-action-detail">{coach.conversation}</span></span></div>
          </div>
        </header>
        {!welcome && <div className="coach-placeholder-observation" aria-hidden="true"><i /></div>}
        <div className="chat-messages coach-placeholder-reader" aria-hidden="true">
          {welcome ? <div className="coach-placeholder-welcome">
            <div><i /><i /><i /><i /></div>
            <section><i /><i /><i /></section>
          </div> : <><i /><i /><i /></>}
        </div>
        <footer className="chat-composer" aria-hidden="true">
          {!welcome && <div className="coach-placeholder-suggestions"><i /></div>}
          <div className="chat-composer-frame coach-placeholder-composer"><i /><i /><i /><i /></div>
        </footer>
      </div>
    );
  }
  if (view === 'home') return (
    <div key={view} role="status" aria-live="polite" aria-label={copy.loading} className="view-skeleton view-skeleton-home">
      <span className="sr-only">{copy.loadingView.home}</span>
      <div className="home-placeholder-date home-date-nav" aria-hidden="true">
        <div className="home-date-heading placeholder-date-heading"><i /><i /><i /><i /></div>
        <div className="home-week-scroll">
          <div className="home-week-days placeholder-week">
            {Array.from({ length: 7 }, (_, day) => <span key={day}><i /><i /></span>)}
          </div>
        </div>
      </div>
      <div className="home-placeholder-balance" aria-hidden="true">
        <div className="placeholder-readout"><i /><i /><i /></div>
        <div className="placeholder-channels"><div><i /><i /></div><div><i /><i /></div></div>
        <div className="placeholder-footnote"><i /><i /></div>
      </div>
      <div className="home-placeholder-journal" aria-hidden="true">
        <div className="home-placeholder-actions">
          <span>{recordsCopy[language].entry.addMeal}</span>
          <span>{recordsCopy[language].entry.addWorkout}</span>
        </div>
        <div className="home-placeholder-habits">
          <i className="placeholder-label" />
          <div className="placeholder-habit-list">
            {[0, 1, 2].map(slot => <div className="placeholder-habit" key={slot}><i /><i /><i /></div>)}
          </div>
        </div>
        <div className="home-placeholder-records">
          <i className="placeholder-label" />
          {[0, 1].map(row => <div className="placeholder-record" key={row}>
            <i className="placeholder-thumb" />
            <div className="placeholder-copy"><i /><i className="placeholder-meta" /></div>
            <i className="placeholder-kcal" />
          </div>)}
        </div>
      </div>
      <div className="home-placeholder-history" aria-hidden="true">
        <div className="placeholder-history-heading"><i className="placeholder-label" /><i /></div>
        <div className="placeholder-history-layout">
          <div className="placeholder-calendar">
            {Array.from({ length: 35 }, (_, day) => <i key={day} />)}
          </div>
          <div className="placeholder-history-detail"><i /><i /><i /></div>
        </div>
      </div>
    </div>
  );
  if (view === 'charts') return renderChartsSkeleton(language);
  return renderProfileSkeleton(language);
}

function renderProfileSkeleton(language: Language) {
  const copy = navigation[language];
  const profile = copy.skeleton.profile;
  const labels = common[language];
  return (
    <div key="profile" role="status" aria-live="polite" aria-label={copy.loading} className="view-skeleton view-skeleton-profile">
      <span className="sr-only">{copy.loadingView.profile}</span>
      <h1 className="screen-title profile-page-title">{copy.tabs.profile}</h1>
      <section aria-hidden="true" className="profile-panel profile-personal-panel">
        <div className="profile-identity">
          <div className="profile-avatar-frame"><span className="profile-avatar profile-skeleton-avatar" /></div>
          <div className="profile-identity-copy">
            <h2><span className="profile-skeleton-copy">{copy.tabs.profile}</span></h2>
          </div>
          <div className="profile-actions profile-photo-actions">
            <span className="profile-button profile-skeleton-action">
              <span className="profile-skeleton-icon profile-skeleton-caret" /><span className="profile-skeleton-copy">{profile.photo}</span>
            </span>
          </div>
        </div>
        <div className="profile-personal">
          <div className="profile-personal-heading">
            <h3 className="profile-subheading">{profile.personal}</h3>
            <span className="profile-button profile-skeleton-action">
              <span className="profile-skeleton-icon profile-skeleton-caret" /><span className="profile-skeleton-copy">{profile.editProfile}</span>
            </span>
          </div>
          <dl className="profile-facts">
            <div className="profile-fact-weight">
              <dt>{profile.currentWeight}</dt>
              <dd>
                <span className="profile-weight-value profile-skeleton-weight">
                  <span className="profile-skeleton-mark profile-skeleton-value" /> <small>kg</small>
                </span>
                <span className="profile-muted profile-weight-note"><span className="profile-skeleton-mark profile-skeleton-note" /></span>
              </dd>
            </div>
            <div className="profile-fact-base">
              <dt>{profile.baseWeight}</dt>
              <dd>
                <span className="profile-base-weight-value"><span className="profile-skeleton-mark profile-skeleton-value" /> <small>kg</small></span>
                <span className="profile-muted profile-weight-note"><span className="profile-skeleton-mark profile-skeleton-note" /></span>
              </dd>
            </div>
            {[profile.height, profile.age, profile.sex].map(label => <div key={label} className={label === profile.sex ? "profile-fact-sex" : undefined}>
              <dt>{label}</dt><dd><span className="profile-skeleton-mark profile-skeleton-value" /></dd>
            </div>)}
          </dl>
        </div>
        <div className="profile-energy">
          <div className="profile-info-toggle">
            <span className="profile-skeleton-icon" />
            <span>{profile.energyMethod}</span>
            <span className="profile-skeleton-icon profile-skeleton-caret" />
          </div>
        </div>
      </section>

      <section aria-hidden="true" className="profile-panel profile-main-goal" data-editing="false">
        <h2 className="profile-section-title"><span className="profile-skeleton-icon" /> {profile.goal}</h2>
        <div className="profile-main-goal-summary">
          <strong className="profile-main-goal-value"><span className="profile-skeleton-copy">{labels.energyGoal.Mantenimiento}</span></strong>
          <p className="profile-muted"><span className="profile-skeleton-copy">{profile.goalHint}</span></p>
        </div>
        <span className="profile-button profile-main-goal-action">
          <span className="profile-skeleton-icon profile-skeleton-caret" /><span className="profile-skeleton-copy">{profile.edit}</span>
        </span>
      </section>

      <section aria-hidden="true" className="profile-panel profile-achievements">
        <div className="profile-achievements-overview">
          <header className="profile-achievements-heading">
            <h2 className="profile-section-title">
              <span className="profile-achievements-icon"><span className="profile-skeleton-icon" /></span>
              {profile.achievements}
            </h2>
            <p className="profile-achievements-total"><strong><span className="profile-skeleton-mark profile-skeleton-value" /></strong><span>{profile.achieved}</span></p>
          </header>
        </div>
        <p className="profile-achievements-feedback profile-achievements-unavailable">
          <span className="profile-skeleton-copy">{profile.achievementsHint}</span>
        </p>
        <div className="profile-achievements-disclosure">
          <div className="profile-achievements-toggle">{profile.goalHistory} <span className="profile-skeleton-icon profile-skeleton-caret" /></div>
        </div>
      </section>

      <section aria-hidden="true" className="profile-panel profile-settings">
        <div className="profile-settings-grid">
          <div className="profile-information">
            <h2 className="profile-section-title"><span className="profile-skeleton-icon" /> {copy.settings.appearance}</h2>
            <div className="profile-appearance-row">
              <p className="profile-muted profile-appearance-copy">{copy.settings.appearanceHint}</p>
              <SelectorSkeleton className="profile-theme-control" labels={appearanceThemes.map(theme => labels.theme.options[theme])} />
            </div>
            <div className="profile-language-row">
              <h3 className="profile-subheading">{copy.settings.language}</h3>
              <span className="appearance-trigger profile-language-placeholder">
                <span className="profile-skeleton-icon" />
                <span className="profile-skeleton-copy">{labels.language.options.auto} · {labels.language.options[language]}</span>
              </span>
            </div>
          </div>
          <div className="profile-account-panel">
            <h2 className="profile-section-title"><span className="profile-skeleton-icon" /> {profile.account}</h2>
            <div className="profile-setting-row">
              <div className="min-w-0"><p className="profile-label">{profile.email}</p>
                <p className="profile-setting-value profile-email"><span className="profile-skeleton-mark profile-skeleton-note" /></p>
              </div>
            </div>
            <div className="profile-setting-row profile-password-row">
              <p className="profile-label">{profile.password}</p>
              <span className="profile-button"><span className="profile-skeleton-copy">{profile.change}</span></span>
            </div>
            <span className="profile-button profile-signout">
              <span className="profile-skeleton-icon" /><span className="profile-skeleton-copy">{access[language].signOut.action}</span>
            </span>
          </div>
        </div>
      </section>

      <div aria-hidden="true" className="profile-panel profile-management">
        <div className="profile-section-title profile-skeleton-management">
          <span className="profile-skeleton-icon" /> {profile.management} <span className="profile-skeleton-icon profile-skeleton-caret" />
        </div>
      </div>
    </div>
  );
}

function renderChartsSkeleton(language: Language) {
  const copy = navigation[language];
  const charts = insights[language];
  return (
    <div key="charts" role="status" aria-live="polite" aria-label={copy.loading} className="charts-view view-skeleton view-skeleton-charts">
      <span className="sr-only">{copy.loadingView.charts}</span>
      <header className="charts-header">
        <div className="charts-heading">
          <h1 className="screen-title">{copy.tabs.charts}</h1>
          <p aria-hidden="true" className="charts-range"><span className="charts-skeleton-block charts-skeleton-date" /></p>
        </div>
        <SelectorSkeleton className="charts-period" labels={insightsPeriods.map(period => charts.period.labels[period])} />
      </header>

      <section aria-hidden="true" className="charts-panel charts-summary">
        <div className="charts-summary-body">
          <div className="charts-summary-balance">
            <h3><span className="charts-skeleton-block charts-skeleton-label" /></h3>
            <p className="charts-balance-value"><span className="charts-skeleton-block charts-skeleton-value" /></p>
            <span className="charts-unit"><span className="charts-skeleton-block charts-skeleton-unit" /></span>
            <p className="charts-balance-label"><span className="charts-skeleton-block charts-skeleton-unit" /></p>
            <p className="charts-summary-note"><span className="charts-skeleton-block charts-skeleton-caption" /></p>
          </div>
          <div className="charts-summary-secondary">
            <dl className="charts-summary-metrics">
              {[charts.metrics.intake, charts.metrics.expenditure].map(metric => <div key={metric}>
                <dt>{metric}</dt>
                <dd><span className="charts-skeleton-block charts-skeleton-value" />
                  <span className="charts-unit"><span className="charts-skeleton-block charts-skeleton-unit" /></span>
                </dd>
              </div>)}
            </dl>
          </div>
        </div>
        <div className="charts-summary-foot">
          <span className="charts-method charts-skeleton-method"><span className="charts-skeleton-block" /></span>
        </div>
      </section>

      <section aria-hidden="true" className="charts-panel charts-energy">
        <div className="charts-plot-heading">
          <div>
            <h2>{charts.plot.heading}</h2>
            <p className="charts-secondary"><span className="charts-skeleton-block charts-skeleton-caption" /></p>
          </div>
          <div className="charts-legend"><span><i />{charts.metrics.intake}</span><span><i />{charts.metrics.expenditure}</span></div>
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
          <p className="charts-detail-prompt">{charts.detail.prompt}</p>
          <div className="charts-detail" data-selected="false" hidden />
        </div>
      </section>

      <section aria-hidden="true" className="charts-panel charts-activity-panel">
        <h2>{charts.activity.heading}</h2>
        <div className="charts-activity">
          {[charts.activity.steps, charts.activity.workoutExpense, charts.activity.workouts, charts.activity.mealStreak].map((metric, index) => <div key={metric}>
            <span className="charts-skeleton-block charts-skeleton-icon" />
            <h3>{metric}</h3>
            <p className="charts-activity-value"><span className="charts-skeleton-block charts-skeleton-unit" /></p>
            {index === 0 && <p className="charts-secondary"><span className="charts-skeleton-block charts-skeleton-unit" /></p>}
          </div>)}
        </div>
      </section>

      <section aria-hidden="true" className="charts-panel charts-comparison">
        <h2>{charts.comparison.heading}</h2>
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

function SelectorSkeleton({ className, labels }: { className: string; labels: readonly string[] }) {
  return <div className={`calori-glass-selector selector-skeleton ${className}`} aria-hidden="true">
    {labels.map(label => <span key={label}>{label}</span>)}
  </div>;
}
