import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Plus } from '@phosphor-icons/react';
import EntryFormShell from './EntryFormShell';
import CoachGoalCard, { CoachGoalCards, CoachGoalPeriod } from './CoachGoalCard';
import CoachGoalConfirmation from './CoachGoalConfirmation';
import CoachGoalCreateForm from './CoachGoalCreateForm';
import PersonalTargets from './PersonalTargets';
import { useAppStore } from '../hooks/useAppStore';
import { CoachGoalsError, confirmCoachGoal } from '../services/coachGoals';
import { commercialFeatureIssue, commercialIssueFrom, useCommercialExperience, type CommercialIssue } from '../lib/commercialExperience.ts';
import CommercialNotice from './CommercialNotice.tsx';
import { goalDates, parseGoalProposal, type CoachGoal, type CoachGoalProposal } from '../utils/coachGoals';
import { coachGoalDateLabel, goalLabel } from '../utils/coachGoalPresentation';
import { coachGoals } from '../i18n/coachGoals.ts';
import { interpolate, type Language } from '../i18n/language.ts';
import type { HabitDay } from '../utils/coachContextContract';
import type { CoachGoalsResource } from '../hooks/useCoachGoals';
import './HomeVariants.css';
import './FitnessForms.css';

export default function CoachGoalsPanel({ resource, history, today, userId, onClose, restoreFocusTo, language = 'es' }: {
  resource: CoachGoalsResource; history: HabitDay[]; today: string; userId: string; onClose: () => void;
  restoreFocusTo?: RefObject<HTMLElement | null>;
  language?: Language;
}) {
  const copy = coachGoals[language];
  const { activeProfile, saveTargets } = useAppStore();
  const commercial = useCommercialExperience()?.resource;
  const commercialStatus = commercial?.status === 'ready' ? commercial.value : undefined;
  const [editing, setEditing] = useState<CoachGoal | null>(null);
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState('');
  const [threshold, setThreshold] = useState('');
  const [proposal, setProposal] = useState<CoachGoalProposal | null>(null);
  const [error, setError] = useState<{ kind: 'invalid' | 'same' | 'saveFailed' | 'conflict'; original?: string } | null>(null);
  const [notice, setNotice] = useState<'cancelled' | 'saved' | 'updated' | null>(null);
  const [commercialIssue, setCommercialIssue] = useState<CommercialIssue | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false), mounted = useRef(true);
  const contentRef = useRef<HTMLDivElement>(null);
  const newGoalButton = useRef<HTMLButtonElement>(null);
  const returnGoalId = useRef<string>(null);
  const moveFocus = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const reset = () => {
    moveFocus.current = true; setEditing(null); setCreating(false); setProposal(null); setError(null); setCommercialIssue(null);
  };
  const beginCreate = () => {
    const restricted = commercialFeatureIssue(commercialStatus, { feature: 'goals' });
    if (restricted) { setCommercialIssue(restricted); commercial?.refresh(); return; }
    returnGoalId.current = null;
    reset();
    setNotice(null);
    setCreating(true);
  };
  const reviewCreate = (next: CoachGoalProposal) => {
    moveFocus.current = true;
    setProposal(next);
  };
  const choose = (goal: CoachGoal, cancel = false) => {
    returnGoalId.current = goal.id;
    reset(); setNotice(null); setEditing(goal); setTarget(String(goal.target)); setThreshold(String(goal.stepThreshold ?? ''));
    if (cancel) setProposal({ ...goal, operation: 'cancel', expectedVersion: goal.version });
  };
  const review = (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const next = parseGoalProposal({ ...editing, operation: 'update', expectedVersion: editing.version,
      target: Number(target), stepThreshold: editing.type === 'step_days' ? Number(threshold) : null });
    if (!next) { setError({ kind: 'invalid' }); return; }
    if (next.target === editing.target && next.stepThreshold === editing.stepThreshold) { setError({ kind: 'same' }); return; }
    moveFocus.current = true; setError(null); setProposal(next);
  };
  const stale = editing && (resource.status !== 'ready' || !resource.goals.some(goal =>
    goal.id === editing.id && goal.version === editing.version && goal.status === 'active' && goal.endDate >= today));
  const confirm = async () => {
    if (!proposal || stale || lock.current) return;
    lock.current = true; setSaving(true); setError(null); setCommercialIssue(null);
    try {
      await confirmCoachGoal(proposal, today, userId);
      if (!mounted.current) return;
      reset(); setNotice(proposal.operation === 'cancel' ? 'cancelled' : proposal.operation === 'accept' ? 'saved' : 'updated');
      await resource.reload();
    } catch (failure) {
      if (!mounted.current) return;
      const conflict = failure instanceof CoachGoalsError && failure.code === 'goal_conflict';
      const limited = failure instanceof CoachGoalsError && failure.code === 'commercial_active_goal_limit';
      if (limited) setCommercialIssue(commercialIssueFrom(failure, { feature: 'goals' }));
      else setError({ kind: conflict ? 'conflict' : 'saveFailed', original: failure instanceof Error ? failure.message : undefined });
      if (conflict) {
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
  return <EntryFormShell language={language} title={copy.title} dateContext={<p className="entry-date-context">
    {copy.through} <time dateTime={today}>{coachGoalDateLabel(today, language)}</time>
  </p>} onClose={() => { if (!lock.current) onClose(); }} restoreFocusTo={restoreFocusTo} desktopModal fitness liquidGlass>
    <div className="entry-form coach-goals-panel" aria-busy={saving}>
      <div ref={contentRef} className="entry-form-content coach-goals-content">
        {!stale && !creating && !editing && !proposal && activeProfile?.user_id === userId &&
          <PersonalTargets key={userId} profile={activeProfile} language={language} save={saveTargets} />}
        {notice && <p className="coach-goal-feedback" data-tone="success" role="status">{copy[notice]}</p>}
        {commercialIssue && <CommercialNotice issue={commercialIssue} language={language} dismiss={() => setCommercialIssue(null)} />}
        {error && <p className="coach-goal-feedback" data-tone="error" role="alert">{(language === 'es' && error.original) || copy[error.kind]}</p>}
        {stale ? <div className="coach-goal-feedback">
          <p role="status">{copy.stale}</p>
          <button type="button" className="coach-goal-control" onClick={reset}>{copy.backToGoals}</button>
        </div> : proposal ? <div className="coach-goal-review">
          {proposal.operation === 'update' && editing && <p className="coach-goal-feedback">{interpolate(copy.beforeAfter, { before: goalLabel(editing, language), after: goalLabel(proposal, language) })}</p>}
          <CoachGoalConfirmation language={language} proposal={proposal} busy={saving} onConfirm={() => { void confirm(); }} onDismiss={reset} />
        </div> : creating ? <CoachGoalCreateForm language={language} today={today} onReview={reviewCreate} onBack={reset} />
          : editing ? <form onSubmit={review} className="coach-goal-edit">
              <div>
                <h4 data-goal-step tabIndex={-1}>{copy.edit}</h4>
                <p className="coach-goal-edit-target">{interpolate(copy.currentTarget, { target: goalLabel(editing, language) })}</p>
                <CoachGoalPeriod language={language} startDate={editing.startDate} endDate={editing.endDate} />
              </div>
              <label>{copy.target[editing.type]}
                <input type="number" inputMode="numeric" min={1} max={editing.type === 'workout_sessions' ? 31 : goalDates(editing).length}
                  step={1} required value={target} onChange={event => setTarget(event.target.value)} />
              </label>
              {editing.type === 'step_days' && <label>{copy.stepsPerDay}
                <input type="number" inputMode="numeric" min={100} max={100000} step={1} required value={threshold} onChange={event => setThreshold(event.target.value)} />
              </label>}
              <div className="coach-goal-actions"><button type="submit">{copy.review}</button><button type="button" className="coach-goal-back" onClick={reset}>{copy.back}</button></div>
            </form>
          : resource.status === 'ready' ? <>
            <div className="coach-goal-toolbar">
              <button type="button" ref={newGoalButton} className="coach-goal-control coach-goal-new" onClick={beginCreate}>
                <Plus size={18} aria-hidden="true" /> {copy.create}
              </button>
              <button type="button" className="coach-goal-control coach-goal-refresh" onClick={() => { void resource.reload(); }}>{copy.refresh}</button>
            </div>
            {currentGoals.length === 0 ? <div className="coach-goal-feedback">
              <p><strong>{copy.noneCurrent}</strong></p>
              <p>{copy.suggest}</p>
            </div> : <div className="coach-goal-list">{currentGoals.map(goal => <CoachGoalCard language={language} key={goal.id} goal={goal} history={history} today={today}>
              <div className="coach-goal-actions">
                <button type="button" className="coach-goal-edit-trigger" onClick={() => choose(goal)}>{copy.edit}</button>
                <button type="button" className="coach-goal-cancel-trigger" onClick={() => choose(goal, true)}>{copy.cancel}</button>
              </div>
            </CoachGoalCard>)}</div>}
          </> : <CoachGoalCards language={language} resource={resource} history={history} today={today} />}
      </div>
    </div>
  </EntryFormShell>;
}
