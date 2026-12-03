import { goalEditor } from '../i18n/goalEditor.ts';
import { goalPresentation } from '../i18n/goalPresentation.ts';
import { formatNumber, interpolate, translatePlural, type Language } from '../i18n/language.ts';
import { useLayoutEffect, useRef, useState } from 'react';
import { type CoachGoalProposal } from '../utils/coachGoals';
import { CoachGoalPeriod } from './CoachGoalCard';
import CoachGoalCreateForm from './CoachGoalCreateForm';

export default function CoachGoalConfirmation({ proposal, busy, onConfirm, onDismiss, edit, inConversation = false, language = 'es' }: {
  proposal: CoachGoalProposal; busy: boolean; onConfirm: () => void; onDismiss: () => void;
  edit?: { today: string; onReview: (proposal: CoachGoalProposal) => boolean };
  inConversation?: boolean; language?: Language;
}) {
  const copy = goalEditor[language];
  const activity = proposal.activity ? goalPresentation[language].activities[proposal.activity] : copy.training;
  const [editing, setEditing] = useState(false);
  const conversationOffer = inConversation && proposal.operation === 'accept' && !editing;
  const card = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const changeEditor = (open: boolean) => {
    restoreFocus.current = true;
    setEditing(open);
  };
  useLayoutEffect(() => {
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    card.current?.querySelector<HTMLElement>(editing ? '[data-goal-step]' : '.chat-goal-edit-trigger')?.focus({ preventScroll: true });
  }, [editing]);

  return <div className={`chat-confirmation coach-goal-confirmation order-last${conversationOffer ? ' chat-goal-offer' : ''}`}
    ref={card} role="group" aria-label={editing ? copy.editGroup : copy.confirmGroup} aria-busy={busy}>
    {editing && edit ? <CoachGoalCreateForm language={language} today={edit.today} busy={busy} initialProposal={proposal}
      onBack={() => changeEditor(false)} onReview={next => { if (edit.onReview(next)) changeEditor(false); }} /> : <>
      <div className={conversationOffer ? 'chat-goal-offer-body' : undefined}>
        <h3 className="coach-goal-confirmation-title" data-goal-step tabIndex={-1}>{proposal.operation === 'cancel' ? copy.cancelTitle
          : proposal.operation === 'update' ? copy.updateTitle : copy.proposed}</h3>
        <p className="coach-goal-confirmation-target">{proposal.type === 'workout_sessions'
          ? translatePlural(language, proposal.target, copy.sessionTarget, { activity: language === 'en' ? activity.toLowerCase() : activity })
          : translatePlural(language, proposal.target, copy.stepTarget, { steps: formatNumber(language, proposal.stepThreshold!) })}</p>
        <CoachGoalPeriod language={language} startDate={proposal.startDate} endDate={proposal.endDate} />
        {conversationOffer ? <p className="coach-goal-evidence">
          {proposal.type === 'workout_sessions' && (proposal.activity
            ? copy.countsActivity : copy.countsSessions)}{' '}
          {copy.saveOnConfirm}
        </p> : <>
          {proposal.type === 'workout_sessions' && <p className="coach-goal-evidence">{proposal.activity
            ? interpolate(copy.periodActivity, { activity })
            : copy.allSessions}</p>}
          <p className="coach-goal-evidence">{proposal.operation === 'cancel' ? copy.stopTracking
            : copy.saveOnlyGoal}</p>
        </>}
      </div>
      <div className={conversationOffer ? 'chat-proposal-actions' : 'coach-goal-actions'}>
        <button type="button" disabled={busy} onClick={onConfirm}
          className={conversationOffer ? 'chat-goal-confirm chat-proposal-confirm' : 'chat-goal-confirm'}>
          {copy.confirm[proposal.operation]}
        </button>
        {edit && <button type="button" disabled={busy} onClick={() => changeEditor(true)}
          className="chat-secondary chat-goal-edit-trigger">{copy.edit}</button>}
        <button type="button" disabled={busy} onClick={onDismiss}
          className={conversationOffer ? 'chat-secondary chat-proposal-discard' : 'chat-secondary'}>{copy.discard}</button>
      </div>
    </>}
  </div>;
}
