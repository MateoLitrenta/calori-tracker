import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Plus } from '@phosphor-icons/react';
import EntryFormShell from './EntryFormShell';
import CoachGoalCard, { CoachGoalCards, CoachGoalPeriod } from './CoachGoalCard';
import CoachGoalConfirmation from './CoachGoalConfirmation';
import CoachGoalCreateForm from './CoachGoalCreateForm';
import { CoachGoalsError, confirmCoachGoal } from '../services/coachGoals';
import { goalDates, parseGoalProposal, type CoachGoal, type CoachGoalProposal } from '../utils/coachGoals';
import { coachGoalDateLabel, goalLabel } from '../utils/coachGoalPresentation';
import type { HabitDay } from '../utils/coachContextContract';
import type { CoachGoalsResource } from '../hooks/useCoachGoals';
import './HomeVariants.css';
import './FitnessForms.css';

export default function CoachGoalsPanel({ resource, history, today, userId, onClose, restoreFocusTo }: {
  resource: CoachGoalsResource; history: HabitDay[]; today: string; userId: string; onClose: () => void;
  restoreFocusTo?: RefObject<HTMLElement | null>;
}) {
  const [editing, setEditing] = useState<CoachGoal | null>(null);
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState('');
  const [threshold, setThreshold] = useState('');
  const [proposal, setProposal] = useState<CoachGoalProposal | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const lock = useRef(false), mounted = useRef(true);
  const contentRef = useRef<HTMLDivElement>(null);
  const newGoalButton = useRef<HTMLButtonElement>(null);
  const returnGoalId = useRef<string>(null);
  const moveFocus = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const reset = () => { moveFocus.current = true; setEditing(null); setCreating(false); setProposal(null); setError(''); };
  const beginCreate = () => {
    returnGoalId.current = null;
    reset();
    setNotice('');
    setCreating(true);
  };
  const reviewCreate = (next: CoachGoalProposal) => {
    moveFocus.current = true;
    setProposal(next);
  };
  const choose = (goal: CoachGoal, cancel = false) => {
    returnGoalId.current = goal.id;
    reset(); setNotice(''); setEditing(goal); setTarget(String(goal.target)); setThreshold(String(goal.stepThreshold ?? ''));
    if (cancel) setProposal({ ...goal, operation: 'cancel', expectedVersion: goal.version });
  };
  const review = (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const next = parseGoalProposal({ ...editing, operation: 'update', expectedVersion: editing.version,
      target: Number(target), stepThreshold: editing.type === 'step_days' ? Number(threshold) : null });
    if (!next) { setError('Revisá la meta y el umbral de pasos.'); return; }
    if (next.target === editing.target && next.stepThreshold === editing.stepThreshold) { setError('Ingresá una meta diferente antes de continuar.'); return; }
    moveFocus.current = true; setError(''); setProposal(next);
  };
  const stale = editing && (resource.status !== 'ready' || !resource.goals.some(goal =>
    goal.id === editing.id && goal.version === editing.version && goal.status === 'active' && goal.endDate >= today));
  const confirm = async () => {
    if (!proposal || stale || lock.current) return;
    lock.current = true; setSaving(true); setError('');
    try {
      await confirmCoachGoal(proposal, today, userId);
      if (!mounted.current) return;
      reset(); setNotice(proposal.operation === 'cancel' ? 'Objetivo cancelado.'
        : proposal.operation === 'accept' ? 'Objetivo guardado.' : 'Objetivo actualizado.');
      await resource.reload();
    } catch (failure) {
      if (!mounted.current) return;
      setError(failure instanceof Error ? failure.message : 'No se pudo guardar el objetivo.');
      if (failure instanceof CoachGoalsError && failure.code === 'goal_conflict') {
        moveFocus.current = true;
        setProposal(null); setEditing(null); setCreating(false);
      }
      // Failed reads must clear previous cards, including after a disabled flag or account change.
      await resource.reload();
    } finally { lock.current = false; if (mounted.current) setSaving(false); }
  };
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!moveFocus.current || !content) return;
    const step = content.querySelector<HTMLElement>('[data-goal-step]');
    const card = Array.from(content.querySelectorAll<HTMLElement>('[data-goal-id]'))
      .find(element => element.dataset.goalId === returnGoalId.current);
    const fallback = content.closest('[role="dialog"]')?.querySelector<HTMLButtonElement>('.entry-sheet-header button');
    moveFocus.current = false;
    if (step) content.scrollTop = 0;
    (step ?? card ?? newGoalButton.current ?? fallback)?.focus();
  }, [creating, editing, proposal, resource.status, stale]);
  const currentGoals = resource.goals.filter(goal => goal.status === 'active' && goal.endDate >= today);
  return <EntryFormShell title="Mis objetivos" dateContext={<p className="entry-date-context">
    Registros al <time dateTime={today}>{coachGoalDateLabel(today)}</time>
  </p>} onClose={() => { if (!lock.current) onClose(); }} restoreFocusTo={restoreFocusTo} desktopModal fitness liquidGlass>
    <div className="entry-form coach-goals-panel" aria-busy={saving}>
      <div ref={contentRef} className="entry-form-content coach-goals-content">
        {notice && <p className="coach-goal-feedback" data-tone="success" role="status">{notice}</p>}
        {error && <p className="coach-goal-feedback" data-tone="error" role="alert">{error}</p>}
        {stale ? <div className="coach-goal-feedback">
          <p role="status">El objetivo requiere una nueva consulta antes de confirmar.</p>
          <button type="button" className="coach-goal-control" onClick={reset}>Volver a objetivos</button>
        </div> : proposal ? <div className="coach-goal-review">
          {proposal.operation === 'update' && editing && <p className="coach-goal-feedback">Antes: {goalLabel(editing)}. Nueva meta: {goalLabel(proposal)}.</p>}
          <CoachGoalConfirmation proposal={proposal} busy={saving} onConfirm={() => { void confirm(); }} onDismiss={reset} />
        </div> : creating ? <CoachGoalCreateForm today={today} onReview={reviewCreate} onBack={reset} />
          : editing ? <form onSubmit={review} className="coach-goal-edit">
              <div>
                <h4 data-goal-step tabIndex={-1}>Editar objetivo</h4>
                <p className="coach-goal-edit-target">Meta actual: {goalLabel(editing)}.</p>
                <CoachGoalPeriod startDate={editing.startDate} endDate={editing.endDate} />
              </div>
              <label>Nueva meta ({editing.type === 'workout_sessions' ? 'sesiones' : 'días'})
                <input type="number" inputMode="numeric" min={1} max={editing.type === 'workout_sessions' ? 31 : goalDates(editing).length}
                  step={1} required value={target} onChange={event => setTarget(event.target.value)} />
              </label>
              {editing.type === 'step_days' && <label>Pasos por día
                <input type="number" inputMode="numeric" min={100} max={100000} step={1} required value={threshold} onChange={event => setThreshold(event.target.value)} />
              </label>}
              <div className="coach-goal-actions"><button type="submit">Revisar cambio</button><button type="button" className="coach-goal-back" onClick={reset}>Volver</button></div>
            </form>
          : resource.status === 'ready' ? <>
            <div className="coach-goal-toolbar">
              <button type="button" ref={newGoalButton} className="coach-goal-control coach-goal-new" onClick={beginCreate}>
                <Plus size={18} aria-hidden="true" /> Nuevo objetivo
              </button>
              <button type="button" className="coach-goal-control coach-goal-refresh" onClick={() => { void resource.reload(); }}>Actualizar lista</button>
            </div>
            {currentGoals.length === 0 ? <div className="coach-goal-feedback">
              <p><strong>No tenés objetivos programados o en curso.</strong></p>
              <p>Creá una meta acá o planteala en el Coach.</p>
            </div> : <div className="coach-goal-list">{currentGoals.map(goal => <CoachGoalCard key={goal.id} goal={goal} history={history} today={today}>
              <div className="coach-goal-actions">
                <button type="button" className="coach-goal-edit-trigger" onClick={() => choose(goal)}>Editar objetivo</button>
                <button type="button" className="coach-goal-cancel-trigger" onClick={() => choose(goal, true)}>Cancelar objetivo</button>
              </div>
            </CoachGoalCard>)}</div>}
          </> : <CoachGoalCards resource={resource} history={history} today={today} />}
      </div>
    </div>
  </EntryFormShell>;
}
