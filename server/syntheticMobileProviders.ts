export function syntheticGeminiResponse(init?: RequestInit, channel: 'lab' | 'beta' = 'lab') {
  const name = channel === 'beta' ? 'Calori Beta' : 'Calori Lab';
  let request;
  try {
    if (typeof init?.body === 'string') request = JSON.parse(init.body);
  } catch {
    // Requests without a recognizable prompt use the chat fixture.
  }
  const systemInstruction = request?.systemInstruction?.parts?.[0]?.text;
  const parts = request?.contents?.[0]?.parts;
  const [prompt, audio] = Array.isArray(parts) ? parts : [];
  const transcribe = systemInstruction === undefined
    && typeof prompt?.text === 'string' && prompt.text.startsWith('Transcribí fielmente el audio en el idioma en que se habla')
    && typeof audio?.inlineData?.mimeType === 'string' && audio.inlineData.mimeType.startsWith('audio/');
  const estimateMeal = typeof systemInstruction === 'string'
    && systemInstruction.startsWith('Estimá las calorías y los macronutrientes de la comida descrita o visible.');
  let result;
  if (transcribe) {
    result = { transcript: 'Hoy caminé veinte minutos. This is a ' + name + ' dictation test.' };
  } else if (estimateMeal) {
    result = {
      quantityEvidence:'visible', calories: 320, description: 'Comida sintética del laboratorio',
      assumptions: ['Resultado simulado del laboratorio.'], estimated: true,
      proteinG: 14, carbsG: 39, fatG: 12,
    };
  } else if (channel === 'beta' && typeof systemInstruction === 'string' &&
      systemInstruction.startsWith('Estimá calorías gastadas prudentemente')) {
    result = { calories: 180, activity: 'Actividad sintética de Calori Beta',
      assumptions: ['Resultado simulado de Calori Beta.'], estimated: true };
  } else {
    result = {
      reply: channel === 'beta' ? 'Calori Beta está conectada. Esta respuesta es simulada.' :
        'El laboratorio móvil está conectado. Esta respuesta es una simulación de prueba.',
      actions: [], presentation: 'none',
    };
  }
  return Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }],
    ...(channel === 'lab' ? { usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } } : {}),
  });
}

export function syntheticOpenFoodFactsResponse(url: URL, channel: 'lab' | 'beta' = 'lab') {
  const code = /^\/api\/v3\.6\/product\/([0-9]{8,14})\.json$/.exec(url.pathname)?.[1];
  const fixtures: Record<string, { name: string; unit?: string; serving?: number; calories?: number; proteins?: number; carbohydrates?: number; fat?: number }> = {
    '2000000000015': { name: 'Cereal de laboratorio', unit: 'g', serving: 35, calories: 381, proteins: 9, carbohydrates: 78, fat: 4 },
    '2000000000022': { name: 'Bebida de laboratorio', unit: 'ml', serving: 250, calories: 39, proteins: 0, carbohydrates: 9.8 },
    '2000000000039': { name: 'Etiqueta sin datos' },
  };
  const fixture = code && Object.hasOwn(fixtures, code) ? fixtures[code] : undefined;
  if (!fixture) return Response.json({ status: 'failure', result: { id: 'product_not_found' } }, { status: 404 });
  const product = { code, product_name: fixture.name, brands: channel === 'beta' ? 'Calori Beta' : 'Calori Lab' };
  if (fixture.unit) {
    const nutrient = (value: number | undefined, unit: string) => ({ value, unit, source: 'packaging' });
    Object.assign(product, {
      product_quantity_unit: fixture.unit, serving_quantity: fixture.serving, serving_quantity_unit: fixture.unit,
      nutrition: { aggregated_set: { preparation: 'as_sold', per: '100' + fixture.unit, nutrients: {
        'energy-kcal': nutrient(fixture.calories, 'kcal'), proteins: nutrient(fixture.proteins, 'g'),
        carbohydrates: nutrient(fixture.carbohydrates, 'g'), ...(fixture.fat !== undefined && { fat: nutrient(fixture.fat, 'g') }),
      } } },
    });
  }
  return Response.json({ status: 'success', result: { id: 'product_found' }, code, product });
}
