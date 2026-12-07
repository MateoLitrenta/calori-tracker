export const mealMacrosCopy = {
  es: {
    title: 'Macronutrientes',
    estimated: 'Macronutrientes estimados',
    labels: { proteinG: 'Proteínas', carbsG: 'Carbohidratos', fatG: 'Grasas' },
    unit: 'g',
    portionHint: 'Gramos totales de la porción que comiste. Dejá en blanco lo que no sepas.',
    unavailable: 'Sin datos de macronutrientes.',
    unknown: 'Sin datos',
    invalid: 'Ingresá un valor de 0 a 100.000 con hasta un decimal.',
  },
  en: {
    title: 'Macronutrients',
    estimated: 'Estimated macronutrients',
    labels: { proteinG: 'Protein', carbsG: 'Carbohydrates', fatG: 'Fat' },
    unit: 'g',
    portionHint: 'Total grams for the portion you ate. Leave unknown amounts blank.',
    unavailable: 'No macronutrient data.',
    unknown: 'No data',
    invalid: 'Enter a value from 0 to 100,000 with up to one decimal place.',
  },
} as const;
