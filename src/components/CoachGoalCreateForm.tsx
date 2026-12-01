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

export default function CoachGoalCreateForm({ today, onReview, onBack }: {
  today: string; onReview: (proposal: CoachGoalProposal) => void; onBack: () => void;
}) {
  const [type, setType] = useState<CoachGoalType>('workout_sessions');
  const [activity, setActivity] = useState('');
  const [period, setPeriod] = useState<Period>('week');
  const [custom, setCustom] = useState({ startDate: today, endDate: today });
  const [target, setTarget] = useState('');
  const [threshold, setThreshold] = useState('');
  const [error, setError] = useState('');
  const dates = period === 'custom' ? custom : goalPresetRange(period, today);
  const workout = type === 'workout_sessions';

  const review = (event: FormEvent) => {
    event.preventDefault();
    const proposal = parseGoalProposal({
      ...dates, operation: 'accept', id: generateUUID(), type, target: Number(target),
      ...(workout && activity ? { activity } : {}), stepThreshold: workout ? null : Number(threshold),
    });
    if (!proposal || !isGoalStartAllowed(dates, today)) {
      setError('Revisá la cantidad y las fechas. El período puede durar hasta 31 días y debe terminar hoy o más adelante.');
      return;
    }
    onReview(proposal);
  };

  return <form className="coach-goal-edit" onSubmit={review}>
    <h4 data-goal-step tabIndex={-1}>Nuevo objetivo</h4>
    <label>Tipo de objetivo
      <select value={type} onChange={event => { setType(event.target.value as CoachGoalType); setError(''); }}>
        <option value="workout_sessions">Entrenamientos</option>
        <option value="step_days">Pasos</option>
      </select>
    </label>
    {workout && <label>Actividad
      <select value={activity} onChange={event => setActivity(event.target.value)}>
        <option value="">Cualquier entrenamiento</option>
        {Object.entries(WORKOUT_GOAL_ACTIVITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>}
    <label>Período
      <select value={period} onChange={event => { setPeriod(event.target.value as Period); setError(''); }}>
        {periods.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {period === 'custom' ? <div className="coach-goal-date-fields">
      <label>Fecha de inicio
        <input type="date" required value={custom.startDate} onChange={event => setCustom({ ...custom, startDate: event.target.value })} />
      </label>
      <label>Fecha de fin
        <input type="date" required min={today} value={custom.endDate} onChange={event => setCustom({ ...custom, endDate: event.target.value })} />
      </label>
    </div> : <CoachGoalPeriod {...dates} />}
    <label>{workout ? 'Cantidad de sesiones' : 'Cantidad de días'}
      <input type="number" inputMode="numeric" min={1} max={workout ? 31 : goalDates(dates).length || 31}
        step={1} required value={target} onChange={event => setTarget(event.target.value)} />
    </label>
    {!workout && <label>Pasos por día
      <input type="number" inputMode="numeric" min={100} max={100000} step={1} required
        value={threshold} onChange={event => setThreshold(event.target.value)} />
    </label>}
    {error && <p className="coach-goal-feedback" data-tone="error" role="alert">{error}</p>}
    <div className="coach-goal-actions">
      <button type="submit">Revisar objetivo</button>
      <button type="button" className="coach-goal-back" onClick={onBack}>Volver</button>
    </div>
  </form>;
}
