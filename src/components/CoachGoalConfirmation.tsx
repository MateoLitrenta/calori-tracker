import { WORKOUT_GOAL_ACTIVITIES, type CoachGoalProposal } from '../utils/coachGoals';
import { CoachGoalPeriod } from './CoachGoalCard';

export default function CoachGoalConfirmation({ proposal, busy, onConfirm, onDismiss }: {
  proposal: CoachGoalProposal; busy: boolean; onConfirm: () => void; onDismiss: () => void;
}) {
  return <div className="chat-confirmation coach-goal-confirmation order-last"
    role="group" aria-label="Confirmación de objetivo" aria-busy={busy}>
    <h3 className="coach-goal-confirmation-title" data-goal-step tabIndex={-1}>{proposal.operation === 'cancel' ? 'Cancelar objetivo aceptado'
      : proposal.operation === 'update' ? 'Modificar objetivo aceptado' : 'Objetivo propuesto'}</h3>
    <p className="coach-goal-confirmation-target">{proposal.type === 'workout_sessions'
      ? `${proposal.target} ${proposal.target === 1 ? 'sesión' : 'sesiones'} de ${proposal.activity ? WORKOUT_GOAL_ACTIVITIES[proposal.activity] : 'entrenamiento'}`
      : `${proposal.target} ${proposal.target === 1 ? 'día' : 'días'} con al menos ${proposal.stepThreshold!.toLocaleString('es-AR')} pasos registrados`}</p>
    <CoachGoalPeriod startDate={proposal.startDate} endDate={proposal.endDate} />
    {proposal.type === 'workout_sessions' && <p className="coach-goal-evidence">{proposal.activity
      ? `Cuenta las sesiones registradas como ${WORKOUT_GOAL_ACTIVITIES[proposal.activity]} durante el período.`
      : 'Cuenta todas las sesiones de entrenamiento registradas del período.'}</p>}
    <p className="coach-goal-evidence">{proposal.operation === 'cancel' ? 'Dejarás de seguir este objetivo.'
      : 'Solo se guarda al confirmar. No registra actividades ni cambia tu perfil.'}</p>
    <div className="coach-goal-actions">
      <button type="button" disabled={busy} onClick={onConfirm} className="chat-goal-confirm">
        {proposal.operation === 'cancel' ? 'Confirmar cancelación' : proposal.operation === 'update' ? 'Confirmar modificación' : 'Aceptar objetivo'}
      </button>
      <button type="button" disabled={busy} onClick={onDismiss} className="chat-secondary">Descartar propuesta</button>
    </div>
  </div>;
}
