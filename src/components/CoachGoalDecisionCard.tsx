import { CoachGoalPeriod } from './CoachGoalCard';
import { goalDecisionLabels, type CoachGoalDecision, type CoachGoalDecisionChoice } from '../utils/coachGoalDecision';
import { goalLabel } from '../utils/coachGoalPresentation';
import { WORKOUT_GOAL_ACTIVITIES } from '../utils/coachGoals';

export default function CoachGoalDecisionCard({ decision, busy, onChoose }: {
  decision: CoachGoalDecision;
  busy: boolean;
  onChoose: (choice: CoachGoalDecisionChoice) => void;
}) {
  return <div className="chat-confirmation coach-goal-confirmation chat-goal-offer coach-goal-decision order-last"
    role="group" aria-label="Decisión sobre el objetivo" aria-busy={busy}>
    <div className="chat-goal-offer-body">
      <h3 className="coach-goal-confirmation-title">Elegí cómo seguir</h3>
      <ul className="coach-goal-decision-matches">
        {decision.matches.map(({ existing, requested }) => <li key={`${existing.id}:${requested.target}:${requested.stepThreshold}`}>
          <p className="coach-goal-decision-activity">{requested.type === 'step_days' ? 'Pasos'
            : requested.activity ? WORKOUT_GOAL_ACTIVITIES[requested.activity] : 'Entrenamientos'}</p>
          <CoachGoalPeriod startDate={requested.startDate} endDate={requested.endDate} />
          <dl className="coach-goal-decision-values">
            <div><dt>Objetivo existente</dt><dd>{goalLabel(existing)}</dd></div>
            <div><dt>Nueva cantidad solicitada</dt><dd>{goalLabel(requested)}</dd></div>
          </dl>
        </li>)}
      </ul>
      {!decision.canModify && <p className="coach-goal-evidence">Elegí el que querés editar en «Mis objetivos».</p>}
    </div>
    <div className="chat-proposal-actions">
      <button type="button" className={decision.canModify ? 'chat-goal-confirm chat-proposal-confirm' : 'chat-secondary'}
        disabled={busy || !decision.canModify} onClick={() => onChoose('update')}>{goalDecisionLabels.update}</button>
      <button type="button" className={decision.canModify ? 'chat-secondary' : 'chat-goal-confirm chat-proposal-confirm'}
        disabled={busy} onClick={() => onChoose('create')}>{goalDecisionLabels.create}</button>
      <button type="button" className="chat-secondary chat-proposal-discard"
        disabled={busy} onClick={() => onChoose('cancel')}>{goalDecisionLabels.cancel}</button>
    </div>
  </div>;
}
