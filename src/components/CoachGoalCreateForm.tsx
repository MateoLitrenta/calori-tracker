import { useState, type FormEvent } from 'react';
import { generateUUID } from '../utils/helpers';
import { goalDates, goalPresetRange, isGoalStartAllowed, parseGoalProposal, WORKOUT_GOAL_ACTIVITIES,
  type CoachGoalProposal, type CoachGoalType } from '../utils/coachGoals';
import { CoachGoalPeriod } from './CoachGoalCard';

const periods = [
  { value: 'week', label: 'Esta semana' },
  { value: 'month', label: 'Este mes' },
  { value: 'next_month', label: 'Próximo mes' },
  { value: 'custom', label: 'Fechas personalizadas' },
] as const;
type Period = typeof periods[number]['value'];

export default function CoachGoalCreateForm({ today, onReview, onBack, initialProposal, busy = false }: {
  today: string; onReview: (proposal: CoachGoalProposal) => void; onBack: () => void;
  initialProposal?: CoachGoalProposal; busy?: boolean;
}) {
  const [type, setType] = useState<CoachGoalType>(initialProposal?.type ?? 'workout_sessions');
  const [activity, setActivity] = useState<string>(initialProposal?.activity ?? '');
  const [period, setPeriod] = useState<Period>(initialProposal ? 'custom' : 'week');
  const [custom, setCustom] = useState({ startDate: initialProposal?.startDate ?? today, endDate: initialProposal?.endDate ?? today });
  const [target, setTarget] = useState(initialProposal ? String(initialProposal.target) : '');
  const [threshold, setThreshold] = useState(initialProposal?.stepThreshold != null ? String(initialProposal.stepThreshold) : '');
  const [error, setError] = useState('');
  const dates = period === 'custom' ? custom : goalPresetRange(period, today);
  const workout = type === 'workout_sessions';

  const review = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const proposal = parseGoalProposal({
      ...dates, operation: 'accept', id: initialProposal?.id ?? generateUUID(), type, target: Number(target),
      ...(workout && activity ? { activity } : {}), stepThreshold: workout ? null : Number(threshold),
    });
    if (!proposal || !isGoalStartAllowed(dates, today)) {
      setError('Revisá la cantidad y las fechas. El período puede durar hasta 31 días y debe terminar hoy o más adelante.');
      return;
    }
    onReview(proposal);
  };

  return <form className={initialProposal ? 'coach-goal-edit chat-goal-proposal-editor' : 'coach-goal-edit'} onSubmit={review}>
    <h4 data-goal-step tabIndex={-1}>{initialProposal ? 'Editar propuesta' : 'Nuevo objetivo'}</h4>
    <label>Tipo de objetivo
      <select value={type} disabled={busy} onChange={event => { setType(event.target.value as CoachGoalType); setError(''); }}>
        <option value="workout_sessions">Entrenamientos</option>
        <option value="step_days">Pasos</option>
      </select>
    </label>
    {workout && <label>Actividad
      <select value={activity} disabled={busy} onChange={event => setActivity(event.target.value)}>
        <option value="">Cualquier entrenamiento</option>
        {Object.entries(WORKOUT_GOAL_ACTIVITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>}
    <label>Período
      <select value={period} disabled={busy} onChange={event => { setPeriod(event.target.value as Period); setError(''); }}>
        {periods.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {period === 'custom' ? <div className="coach-goal-date-fields">
      <label>Fecha de inicio
        <input type="date" required value={custom.startDate} disabled={busy} onChange={event => setCustom({ ...custom, startDate: event.target.value })} />
      </label>
      <label>Fecha de fin
        <input type="date" required min={today} value={custom.endDate} disabled={busy} onChange={event => setCustom({ ...custom, endDate: event.target.value })} />
      </label>
    </div> : <CoachGoalPeriod {...dates} />}
    <label>{workout ? 'Cantidad de sesiones' : 'Cantidad de días'}
      <input type="number" inputMode="numeric" min={1} max={workout ? 31 : goalDates(dates).length || 31}
        step={1} required value={target} disabled={busy} onChange={event => setTarget(event.target.value)} />
    </label>
    {!workout && <label>Pasos por día
      <input type="number" inputMode="numeric" min={100} max={100000} step={1} required
        value={threshold} disabled={busy} onChange={event => setThreshold(event.target.value)} />
    </label>}
    {error && <p className="coach-goal-feedback" data-tone="error" role="alert">{error}</p>}
    <div className="coach-goal-actions">
      <button type="submit" disabled={busy}>{initialProposal ? 'Revisar cambios' : 'Revisar objetivo'}</button>
      <button type="button" disabled={busy} className="coach-goal-back" onClick={onBack}>Volver</button>
    </div>
  </form>;
}
