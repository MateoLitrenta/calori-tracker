export const WORKOUT_GOAL_ACTIVITIES = {
  gym: 'Gimnasio',
  football: 'Fútbol',
  running: 'Correr',
  swimming: 'Natación',
  walking: 'Caminata',
} as const;

export type WorkoutGoalActivity = keyof typeof WORKOUT_GOAL_ACTIVITIES;

const aliases: Record<WorkoutGoalActivity, readonly string[]> = {
  gym: ['gimnasio', 'gym', 'pesas', 'musculacion', 'weight training'],
  football: ['futbol', 'soccer'],
  running: ['correr', 'running', 'run', 'trote', 'trotar'],
  swimming: ['natacion', 'nadar', 'swimming'],
  walking: ['caminata', 'caminar', 'walking'],
};

export function isWorkoutGoalActivity(value: unknown): value is WorkoutGoalActivity {
  return typeof value === 'string' && Object.hasOwn(WORKOUT_GOAL_ACTIVITIES, value);
}

export function classifyGoalActivity(value: unknown): WorkoutGoalActivity | undefined {
  if (typeof value !== 'string') return;
  const label = value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ');
  return (Object.keys(aliases) as WorkoutGoalActivity[]).find(activity => aliases[activity].includes(label));
}
