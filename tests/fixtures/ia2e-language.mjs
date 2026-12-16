// Independent labels for the seeded owner's calendar, operations and evidence.
// Each line is one hand-written utterance, > separates conversational turns.
export const independent = [
  [
    'summary',
    'week',
    '610 kcal.*5000 pasos',
    `Che, ¿qué tal voy esta semana?
¿Cómo venimos esta semana hasta ahora?
Dame un panorama de esta semana
¿Cómo marcha esta semana para mí?
Mostrame mi progreso de esta semana
¿Qué tal estuve esta semana en general?
Mi evolución esta semana, porfa`,
  ],
  [
    'summary',
    'rolling',
    'kcal.*5000',
    `Haceme un balance de estos días
¿Qué onda mi progreso estos días?
¿Cómo estuve en general estos días?
¿Cómo voy en los últimos días?
¿Qué tal venimos estos días che?`,
  ],
  [
    'summary',
    'rolling',
    'kcal.*5000',
    'How am I progressing lately?\nHow have I been doing these days?\nGive me an overview of the past few days\nHow have things been going recently?',
    'en',
  ],
  [
    'steps',
    'week',
    '5000 pasos',
    `¿Qué promedio de pasos llevo esta semana?
Mis pasos esta semana, ¿cómo voy?
¿Me contás cómo van mis pasos esta semana?
En promedio esta semana cuántos pasos
Pasos por día esta semana`,
  ],
  [
    'steps',
    'previousWeek',
    '35000 pasos',
    `Total de pasos de la semana pasada, por favor
Pasos en total la semana pasada
La semana pasada, ¿cuántos pasos en total?
Necesito el total de pasos de la semana pasada`,
  ],
  [
    'steps',
    'month',
    '5000 steps',
    `How do my steps look this month?
Daily steps on average this month
What's my average number of steps this month?
Can I see my steps for this month?
My step count in steps per day this month please`,
    'en',
  ],
  [
    'water',
    'week',
    '1200 ml',
    `Agua diaria esta semana, ¿cómo voy?
¿Cuánta agua vengo tomando por día esta semana?
Mostrame mi promedio de agua de esta semana
¿Cómo va el registro de agua esta semana?
Esta semana qué tal vengo con el agua`,
  ],
  [
    'water',
    'month',
    '19200 ml',
    `Total de agua este mes hasta ahora
¿Cuánta agua en total llevo este mes?
Este mes, agua total por favor`,
  ],
  [
    'water',
    'previousWeek',
    '1200 ml',
    `How did I do with water last week?
My daily water intake last week
What was my average water consumption last week?
How much water per day did I log last week?`,
    'en',
  ],
  [
    'protein',
    'week',
    '42 g',
    `Esta semana, ¿cómo anduve de proteínas?
Promedio de proteína esta semana porfa
¿Qué tal voy con la proteína esta semana?
Mostrame proteínas diarias esta semana`,
  ],
  [
    'carbs',
    'month',
    '70 g',
    `Carbos diarios este mes
¿Cómo vengo de carbohidratos este mes?
Este mes, promedio de carbohidratos
¿Cuántos carbos por día este mes?`,
  ],
  [
    'fat',
    'week',
    '18 g',
    `Average fat intake this week
My fat per day this week please
How do my fats look this week?
What's my daily fat this week?`,
    'en',
  ],
  [
    'energy',
    'week',
    '1830 kcal',
    `Kcal en total esta semana, ¿tenés el dato?
Pasame el total de calorías de esta semana
Esta semana quiero saber el total de kcal
¿Cuántas calorías llevo en total esta semana?`,
  ],
  [
    'energy',
    'week',
    '610 kcal',
    `¿Cómo voy comiendo esta semana?
Promedio de kcal esta semana hasta hoy
¿Qué tal va mi ingesta esta semana?
Esta semana cómo estuve de calorías`,
  ],
  [
    'sessions',
    'previousMonth',
    '13 sesiones',
    `Contame cuántas sesiones hice el mes anterior
Necesito saber cuántas veces entrené el mes pasado
Entrenamientos que figuran del mes anterior
¿Estuve entrenando el mes pasado?
El mes pasado, ¿qué tal vengo con los entrenamientos?`,
  ],
  [
    'sessions',
    'month',
    'No recorded evidence',
    `Did I train this month?
How many workouts have I logged this month so far?
Any sessions this month?
Show my training this month please`,
    'en',
  ],
  [
    'sessions',
    'monthPair',
    '13 sesiones.*Sin evidencia.*parciales',
    `¿Entrené más que el mes pasado?
¿Voy al gimnasio menos que el mes anterior?
Compará mis entrenamientos con el mes pasado
¿Vengo entrenando mejor que el mes anterior?`,
  ],
  [
    'energy',
    'weekPair',
    '626 kcal.*610 kcal.*calidad',
    `¿Como mejor que la semana pasada en calorías?
Comparame la ingesta con la semana anterior
¿Estoy comiendo más que la semana pasada?
¿Menos kcal que la semana pasada?`,
  ],
  [
    'foods',
    'all',
    'Arroz con pollo × 118',
    `¿Qué platos aparecen más seguido en mi registro?
Che, ¿qué alimentos repito más?
¿Qué comidas acostumbro pedir?
Decime qué platos repito
¿Cuáles son mis comidas más habituales?
¿Qué suelo comer entre mis comidas?`,
  ],
  [
    'foods',
    'all',
    'Arroz con pollo × 118',
    `Which dishes do I eat most often?
What foods are common in my logs?
Which meals do I usually repeat?
What do I eat regularly?`,
    'en',
  ],
  [
    'foods',
    'all',
    'Sin evidencia',
    `¿Qué es lo típico que desayuno?
¿Qué desayuno más seguido?
Mostrame mi desayuno habitual
¿Qué acostumbro desayunar?`,
  ],
  [
    'meals',
    'friday',
    'Croxy',
    `Decime qué comí el viernes pasado
¿El viernes pasado qué comí al mediodía?
Contame qué comí el viernes pasado, che`,
  ],
  [
    'lastWorkout',
    'all',
    'Sin evidencia',
    `¿Cuándo pisé el gimnasio por última vez?
¿Última vez que pasé por el gimnasio?
¿Tenés la última vez que entrené en el gimnasio?`,
  ],
  [
    'steps',
    'previousMonth',
    '5000 pasos',
    `Mis pasos este mes>¿Y durante el mes anterior?
¿Cuántos pasos por día esta semana?>¿Y el mes pasado?
Promedio de pasos de este mes>¿Y el mes anterior por favor?`,
  ],
  [
    'water',
    'weekPair',
    '1200 ml.*1200 ml',
    `Agua esta semana>¿Y si lo comparás con la semana anterior?
¿Cómo vengo de agua esta semana?>Comparalo con la semana pasada`,
  ],
  [
    'advice',
    'recent',
    'horno',
    `Qué ceno esta noche con lo de hoy
Sugerime algo para almorzar con lo que comí
Ideas para la cena según mi registro
¿Qué me aconsejás comer a la noche?
Dame una receta para aprovechar lo que tengo
Mis pasos esta semana>¿Qué podría comer de cena?`,
  ],
];
