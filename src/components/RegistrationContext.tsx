import RegistrationIllustration from './RegistrationIllustration';

type Context = [string, string, string, string, string];

// Context is illustrative. The right-hand form remains the only source of
// questions, progress, measurements and account actions at every width.
const stages: Record<string, Context> = {
  goal: ['goal', 'Tu punto de partida', 'Empezá con una prioridad. Podés revisarla en el resumen.', 'Your starting point', 'Start with one priority. You can review it in your summary.'],
  personal: ['person', 'Un perfil a tu medida', 'Podés usar un apodo. La referencia para el cálculo se elige por separado.', 'A profile of your own', 'Use a nickname if you like. Choose the calculation reference separately.'],
  birth: ['calendar', 'Tu edad en el cálculo', 'La fecha sirve para calcular tu edad. En el perfil se guarda solo la edad.', 'Age in your estimate', 'Your birthday is used to calculate age. Only your age goes into your profile.'],
  height: ['ruler', 'Tus medidas, a tu manera', 'Cambiá de unidad cuando quieras. La medida que ingresaste se conserva.', 'Measure your way', 'Switch units at any time. Your original measurement stays the same.'],
  weight: ['scale', 'Tu primera referencia', 'Podés usar la regla o escribir el valor con un decimal.', 'Your first measurement', 'Drag the scale or type a value with one decimal place.'],
  target: ['goal', 'Una meta flexible', 'Tu peso objetivo es una referencia que podés revisar a medida que avanzás.', 'A flexible goal', 'Your goal weight is a reference you can revisit along the way.'],
  activity: ['shoe', 'Movimiento cotidiano', 'Pensá en tus traslados y tu jornada habitual. Los entrenamientos van después.', 'Everyday movement', 'Think about your commute and usual day. Workouts come next.'],
  frequency: ['calendar', 'Tu semana habitual', 'Si hoy no entrenás, podés pasar directamente a alimentación.', 'A typical week', 'If you’re not training right now, you can go straight to food preferences.'],
  sports: ['strength', 'Tu combinación de deportes', 'Podés combinar fuerza, caminatas y otras actividades en tu perfil.', 'Your mix of activities', 'Include strength training, walking and other activities in your profile.'],
  diet: ['food', 'Lo que disfrutás comer', 'Elegí una opción principal. Los detalles adicionales son opcionales.', 'Food you enjoy', 'Choose one main option. Add as many extra preferences as you like.'],
  barriers: ['steps', 'Un paso a la vez', 'Marcá las dificultades que reconocés en tu día a día.', 'One step at a time', 'Select the challenges you encounter in your daily routine.'],
  pace: ['steps', 'A tu propio ritmo', 'Esta elección te ayuda a organizarte y mantiene el mismo objetivo calórico.', 'At your own pace', 'This preference helps you plan your routine and keeps your calorie target unchanged.'],
  coach: ['chat', 'Tu conversación con el Coach', 'Tus preferencias ayudan a ordenar las sugerencias disponibles en tu plan.', 'Your Coach conversation', 'Your preferences help prioritize suggestions available on your plan.'],
  prepare: ['chat', 'Todo en un mismo lugar', 'Estamos preparando tu resumen.', 'All in one place', 'Your summary is being prepared.'],
  summary: ['profile', 'Tu plan inicial', 'Podés volver a cualquier respuesta para ajustarla antes de guardar.', 'Your starting plan', 'Revisit any answer and adjust it before saving.'],
  reminders: ['bell', 'Vos elegís', 'Podés seguir sin recordatorios. Por ahora solo guardamos tu preferencia.', 'It’s up to you', 'You can skip reminders. For now we only save your preference.'],
  account: ['profile', 'Tu espacio en CALORI', 'Accedé al registro manual y al historial gratis, sin tarjeta.', 'Your space in CALORI', 'Enjoy manual logging and history for free, with no card required.'],
  login: ['person', 'Tu progreso sigue acá', 'Volvé a tus registros y a tus objetivos.', 'Pick up where you left off', 'Return to your logs and goals.'],
  email: ['mail', 'Un último paso', 'Con tu cuenta podés volver a tu perfil cuando quieras.', 'One last step', 'Your account lets you return to your profile at any time.'],
  confirm: ['mail', 'Revisá tu correo', 'Cuando confirmes la cuenta vas a poder continuar con tu perfil.', 'Check your inbox', 'After confirmation, you can continue with your profile.'],
  home: ['food', 'Empezá por una comida', 'Sumá tu primer registro y revisá cómo cambia el resumen del día.', 'Start with a meal', 'Log your first meal and see how your daily summary changes.'],
};

export default function RegistrationContext({ step, en }: { step: string; en: boolean }) {
  const stage = stages[step];
  if (!stage) return null;
  return <aside className="ob-stage">
    <div className="ob-brand"><img src="/brand/calori-favicon.png" alt=""/>CALORI</div>
    <div className="ob-stage-scene" key={step}>
      <RegistrationIllustration scene={stage[0]} />
      <div><strong>{stage[en ? 3 : 1]}</strong><p>{stage[en ? 4 : 2]}</p></div>
    </div>
  </aside>;
}
