import { goalEditor } from '../i18n/goalEditor.ts';
import { goalPresentation } from '../i18n/goalPresentation.ts';
import type { Language } from '../i18n/language.ts';
import { CoachGoalPeriod } from './CoachGoalCard';
import { type CoachGoalDecision, type CoachGoalDecisionChoice } from '../utils/coachGoalDecision';
import { goalLabel } from '../utils/coachGoalPresentation';

export default function CoachGoalDecisionCard({ decision, busy, onChoose, language = 'es' }: {
  decision: CoachGoalDecision;
  busy: boolean; language?: Language;
  onChoose: (choice: CoachGoalDecisionChoice) => void;
}) {
  const copy = goalEditor[language];
  return <div className="chat-confirmation coach-goal-confirmation chat-goal-offer coach-goal-decision order-last"
    role="group" aria-label={copy.decision} aria-busy={busy}>
    <div className="chat-goal-offer-body">
      <h3 className="coach-goal-confirmation-title">{copy.choose}</h3>
      <ul className="coach-goal-decision-matches">
        {decision.matches.map(({ existing, requested }) => <li key={`${existing.id}:${requested.target}:${requested.stepThreshold}`}>
          <p className="coach-goal-decision-activity">{requested.type === 'step_days' ? copy.steps
            : requested.activity ? goalPresentation[language].activities[requested.activity] : copy.workouts}</p>
          <CoachGoalPeriod language={language} startDate={requested.startDate} endDate={requested.endDate} />
          <dl className="coach-goal-decision-values">
            <div><dt>{copy.existing}</dt><dd>{goalLabel(existing, language)}</dd></div>
            <div><dt>{copy.requested}</dt><dd>{goalLabel(requested, language)}</dd></div>
          </dl>
        </li>)}
      </ul>
      {!decision.canModify && <p className="coach-goal-evidence">{copy.chooseGoal}</p>}
    </div>
    <div className="chat-proposal-actions">
      <button type="button" className={decision.canModify ? 'chat-goal-confirm chat-proposal-confirm' : 'chat-secondary'}
        disabled={busy || !decision.canModify} onClick={() => onChoose('update')}>{copy.choices.update}</button>
      <button type="button" className={decision.canModify ? 'chat-secondary' : 'chat-goal-confirm chat-proposal-confirm'}
        disabled={busy} onClick={() => onChoose('create')}>{copy.choices.create}</button>
      <button type="button" className="chat-secondary chat-proposal-discard"
        disabled={busy} onClick={() => onChoose('cancel')}>{copy.choices.cancel}</button>
    </div>
  </div>;
}
