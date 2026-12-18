import { WORKOUT_GOAL_ACTIVITIES as sports } from '../utils/workoutCategories.ts';

export function registrationCopy(en:boolean){
  const t=(es:string,english:string)=>en?english:es;
  const headings:Record<string,[string,string]>={
    goal:[t('¿Qué te gustaría lograr?','What’s your main goal?'),t('Elegí lo que más te importa hoy. Podés cambiarlo después.','Choose your priority for now. You can change it later.')],
    personal:[t('¿Cómo te llamamos?','What should we call you?'),t('Usá tu nombre o un apodo.','Use your first name or a nickname.')],
    birth:[t('¿Cuándo naciste?','When were you born?'),t('Usamos tu edad para estimar el gasto energético. En tu perfil solo guardamos la edad.','We use your age to estimate energy expenditure. Only your age goes into your profile.')],
    height:[t('¿Cuánto medís?','How tall are you?'),t('Tu altura ayuda a estimar la energía que usás en reposo.','Your height helps estimate the energy you use at rest.')],
    weight:[t('¿Cuánto pesás?','How much do you weigh?'),t('Usá tu última medición. Va a ser tu punto de partida.','Use your latest measurement as your starting point.')],
    target:[t('¿A qué peso querés llegar?','What’s your goal weight?'),t('Es una referencia que podés ajustar, sin una fecha límite.','You can adjust this goal anytime. There’s no deadline.')],
    activity:[t('¿Cómo es tu actividad cotidiana?','How active is your day?'),t('Pensá en un día típico, sin contar el entrenamiento.','Think of a typical day outside your workouts.')],
    frequency:[t('¿Cuántos días entrenás por semana?','How often do you train?'),t('Elegí lo que hacés actualmente.','Choose what you do in a typical week.')],
    sports:[t('¿Qué actividades hacés?','What activities do you do?'),t('Elegí todas las que practiques.','Choose all that apply.')],
    diet:[t('¿Cómo es tu alimentación?','How do you usually eat?'),t('Elegí lo que mejor describa tus comidas.','Choose what best describes your meals.')],
    barriers:[t('¿Qué te cuesta más?','What gets in your way?'),t('Podés elegir más de una opción.','You can pick more than one.')],
    pace:[t('¿Cómo preferís avanzar?','What pace suits you?'),t('Elegí cómo organizarte. El ritmo no cambia tu objetivo calórico.','Choose a routine. This won’t affect your calorie target.')],
    coach:[t('¿Cómo querés que te acompañe CALORI?','How can CALORI help you?'),t('Elegí tus prioridades. Las funciones dependen del plan. La memoria opcional sigue apagada.','Choose your priorities. Features depend on the plan. Optional memory stays off.')],
    reminders:[t('¿Querés recibir recordatorios?','Would you like reminders?'),t('Para registrar comidas y entrenamientos o revisar tus hábitos.','For logging meals and workouts or checking your habits.')],
  };
  const labels={
    goal:en?['Lose weight','Maintain my weight','Build muscle','Improve habits and performance']:['Bajar de peso','Mantener mi peso','Ganar masa muscular','Mejorar mis hábitos y rendimiento'],
    sex:en?['Female','Male']:['Femenino','Masculino'],
    activity:en?['Mostly seated','Lightly active','Moderately active','Very active']:['Principalmente sedentaria','Ligeramente activa','Moderadamente activa','Muy activa'],
    frequency:en?['Not training right now','1 or 2 days','3 or 4 days','5 or more days']:['Por ahora no entreno','1 o 2 días','3 o 4 días','5 días o más'],
    sports:en?['Gym & strength','Running','Football','Walking','Cycling','Swimming','Tennis','Padel','Other','None right now']:
      [sports.gym+' y fuerza','Running',sports.football,sports.walking,'Ciclismo',sports.swimming,'Tenis','Pádel','Otra','Ninguna actualmente'],
    diet:en?['Omnivorous','Vegetarian','Vegan','Mediterranean','Other','No preference']:['Omnívora','Vegetariana','Vegana','Mediterránea','Otra','Sin preferencias'],
    extras:en?['More plants','Quick meals','Homemade','Low cost']:['Más vegetales','Comidas rápidas','Casera','Económica'],
    barriers:en?['Being consistent','Knowing what to eat','Managing portions','Finding time to train','Reaching my goals','Understanding my progress']:
      ['Mantener la constancia','Saber qué comer','Controlar las porciones','Encontrar tiempo para entrenar','Alcanzar mis objetivos','Entender mi progreso'],
    pace:en?['Gradually','Steadily','With more structure']:['De a poco','A un ritmo constante','Con más estructura'],
    coach:en?['Keep me motivated','Help me pick meals','Analyze progress','Support my workouts','Remind me of my goals']:
      ['Motivarme para ser constante','Ayudarme a elegir qué comer','Analizar mi progreso','Ayudarme a entrenar','Recordarme mis objetivos'],
  };
  const activity= en?['Desk work, short trips','Some walking and errands','On my feet much of the day','Physically demanding work']:['Trabajo de escritorio y pocos traslados','Caminatas cortas y mandados','Paso buena parte del día de pie','Trabajo físico intenso'];
  const pace=en?['One small habit at a time','A regular weekly check-in','A plan with clear checkpoints']:['Un hábito a la vez','Una revisión por semana','Un plan con etapas claras'];
  return {t,headings,labels,activity,pace};
}
