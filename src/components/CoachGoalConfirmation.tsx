import { useLayoutEffect, useRef, useState } from 'react';
import { WORKOUT_GOAL_ACTIVITIES, type CoachGoalProposal } from '../utils/coachGoals';
import { CoachGoalPeriod } from './CoachGoalCard';
import CoachGoalCreateForm from './CoachGoalCreateForm';

export default function CoachGoalConfirmation({ proposal, busy, onConfirm, onDismiss, edit, inConversation = false }: {
  proposal: CoachGoalProposal; busy: boolean; onConfirm: () => void; onDismiss: () => void;
  edit?: { today: string; onReview: (proposal: CoachGoalProposal) => boolean };
  inConversation?: boolean;
}) {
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
    ref={card} role="group" aria-label={editing ? 'Edición de objetivo' : 'Confirmación de objetivo'} aria-busy={busy}>
    {editing && edit ? <CoachGoalCreateForm today={edit.today} busy={busy} initialProposal={proposal}
      onBack={() => changeEditor(false)} onReview={next => { if (edit.onReview(next)) changeEditor(false); }} /> : <>
      <div className={conversationOffer ? 'chat-goal-offer-body' : undefined}>
        <h3 className="coach-goal-confirmation-title" data-goal-step tabIndex={-1}>{proposal.operation === 'cancel' ? 'Cancelar objetivo aceptado'
          : proposal.operation === 'update' ? 'Modificar objetivo aceptado' : 'Objetivo propuesto'}</h3>
        <p className="coach-goal-confirmation-target">{proposal.type === 'workout_sessions'
          ? `${proposal.target} ${proposal.target === 1 ? 'sesión' : 'sesiones'} de ${proposal.activity ? WORKOUT_GOAL_ACTIVITIES[proposal.activity] : 'entrenamiento'}`
          : `${proposal.target} ${proposal.target === 1 ? 'día' : 'días'} con al menos ${proposal.stepThreshold!.toLocaleString('es-AR')} pasos registrados`}</p>
        <CoachGoalPeriod startDate={proposal.startDate} endDate={proposal.endDate} />
        {conversationOffer ? <p className="coach-goal-evidence">
          {proposal.type === 'workout_sessions' && (proposal.activity
            ? 'Cuenta las sesiones registradas de esta actividad. ' : 'Cuenta las sesiones de entrenamiento registradas. ')}
          Solo se guarda al confirmar.
        </p> : <>
          {proposal.type === 'workout_sessions' && <p className="coach-goal-evidence">{proposal.activity
            ? `Cuenta las sesiones registradas como ${WORKOUT_GOAL_ACTIVITIES[proposal.activity]} durante el período.`
            : 'Cuenta todas las sesiones de entrenamiento registradas del período.'}</p>}
          <p className="coach-goal-evidence">{proposal.operation === 'cancel' ? 'Dejarás de seguir este objetivo.'
            : 'Solo se guarda al confirmar. No registra actividades ni cambia tu perfil.'}</p>
        </>}
      </div>
      <div className={conversationOffer ? 'chat-proposal-actions' : 'coach-goal-actions'}>
        <button type="button" disabled={busy} onClick={onConfirm}
          className={conversationOffer ? 'chat-goal-confirm chat-proposal-confirm' : 'chat-goal-confirm'}>
          {proposal.operation === 'cancel' ? 'Confirmar cancelación' : proposal.operation === 'update' ? 'Confirmar modificación' : 'Aceptar objetivo'}
        </button>
        {edit && <button type="button" disabled={busy} onClick={() => changeEditor(true)}
          className="chat-secondary chat-goal-edit-trigger">Editar propuesta</button>}
        <button type="button" disabled={busy} onClick={onDismiss}
          className={conversationOffer ? 'chat-secondary chat-proposal-discard' : 'chat-secondary'}>Descartar propuesta</button>
      </div>
    </>}
  </div>;
}
