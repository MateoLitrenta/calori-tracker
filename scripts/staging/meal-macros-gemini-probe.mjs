// Run only against a dedicated, authorized Google test project.
import { crc32, deflateSync } from 'node:zlib';
import { MEAL_MACRO_KEYS, normalizeMacroGrams, roundMacroGrams } from '../../src/lib/mealMacros.ts';

const mode = process.argv[2];
const model = 'gemini-3.5-flash-lite';
const providerUrl = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent';
const real = mode === '--real';
const key = real ? process.env.CALORI_GEMINI_TEST_KEY : 'synthetic-macronutrient-probe';
if (mode !== '--mock' && !real) {
  console.error('Use --mock or --real.');
  process.exit(2);
}
if (real && (!key?.trim() || /^(synthetic|mock|fixture|placeholder)/i.test(key)
  || process.env.CALORI_GEMINI_TEST_ACK !== 'test-project:synthetic:three-attempts')) {
  console.error('The live probe requires a dedicated test-project key and explicit three-attempt acknowledgement.');
  process.exit(2);
}
process.env.GEMINI_API_KEY = key;
process.env.GEMINI_MODEL = model;
process.env.CALORI_COMMERCIAL_REQUIRE_SCHEMA = 'false';
process.env.AI_COACH_GOALS_ENABLED = 'false';

// Approximate a plated egg locally; the case also declares the synthetic
// portion in text. The encoded image stays in memory.
function syntheticMealPng() {
  const width = 192, height = 144;
  const scan = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const plate = ((x - 96) / 86) ** 2 + ((y - 74) / 66) ** 2;
      const egg = ((x - 95) / 48) ** 2 + ((y - 72) / 33) ** 2 + Math.sin(x * .85 + y * .14) * .085;
      const yolk = ((x - 100) / 19) ** 2 + ((y - 69) / 17) ** 2;
      const tint = plate < .86 ? [238, 240, 241] : plate < 1 ? [196, 206, 213] : [74, 103, 115];
      const color = yolk < 1 ? [250, 178, 38] : egg < .89 ? [255, 251, 223] : egg < 1 ? [205, 159, 98] : tint;
      const texture = ((x * 13 + y * 23) % 11) - 5;
      color.forEach((channel, index) => {
        scan[y * (width * 3 + 1) + 1 + x * 3 + index] = Math.min(255, Math.max(0, channel + texture));
      });
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const chunk = (type, data) => {
    const name = Buffer.from(type);
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length);
    name.copy(head, 4);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(Buffer.concat([name, data])));
    return Buffer.concat([head, data, sum]);
  };
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(scan)), chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
}

const today = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const cases = [
  {
    name: 'text', body: { mode: 'estimate', estimateType: 'meal', text: '120 g de pechuga de pollo cocida sin piel, pesada después de cocinar', details: 'Sin aceite agregado.' },
    mock: { description: 'Pechuga de pollo', calories: 198, proteinG: 37.2, carbsG: 0, fatG: 4.3, assumptions: [], estimated: true },
  },
  {
    name: 'image', body: { mode: 'estimate', estimateType: 'meal', details: 'Imagen sintética de un huevo grande sin aceite agregado.',
      attachment: { kind: 'image', mimeType: 'image/png', data: syntheticMealPng() } },
    mock: { description: 'Huevo', calories: 72, proteinG: 6.3, carbsG: 0.4, fatG: 4.8, assumptions: [], estimated: true },
  },
  {
    name: 'coach', body: { today, messages: [{ role: 'user',
      text: 'Te pido un registro para hoy a las 15:00: 100 g de arroz blanco cocido, pesado cocido, sin aceite agregado.' }] },
    mock: { reply: 'Te propongo el registro para confirmar.', presentation: 'none', actions: [{ type: 'add_meal', estimated: true,
      payload: { dateStr: today, name: 'Arroz blanco', type: 'Almuerzo', time: '15:00', details: '', calories: 130, proteinG: 2.7, carbsG: 28.2, fatG: 0.3 } }] },
  },
];

const nativeFetch = globalThis.fetch;
const nativeInfo = console.info;
let active;
let attempts = 0;
globalThis.fetch = (url, options) => {
  if (url !== providerUrl || options?.method !== 'POST' || new Headers(options.headers).get('x-goog-api-key') !== key
    || !active || active.attempts !== 0 || attempts >= cases.length) {
    throw new Error('Unexpected outbound request or attempt limit.');
  }
  active.attempts++;
  attempts++;
  if (real) return nativeFetch(url, { ...options, redirect: 'error' });
  return Promise.resolve(Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(active.mock) }] } }] }));
};

function readValues(result) {
  const calories = result?.calories;
  if (!Number.isFinite(calories) || calories <= 0) throw new Error('The handler did not produce valid calories.');
  const macros = Object.fromEntries(MEAL_MACRO_KEYS.map(key => [key, normalizeMacroGrams(result[key])]));
  const { proteinG, carbsG, fatG } = macros;
  const macroKcal = proteinG === null || carbsG === null || fatG === null ? null : roundMacroGrams(proteinG * 4 + carbsG * 4 + fatG * 9);
  const differenceKcal = macroKcal === null ? null : roundMacroGrams(macroKcal - calories);
  const heuristic = differenceKcal === null ? 'incomplete' : Math.abs(differenceKcal) <= Math.max(20, calories * .15) ? 'approximate' : 'review';
  return { calories, ...macros, macroKcal, differenceKcal, heuristic };
}

try {
  // The JSON report is the only standard output of the probe.
  console.info = () => {};
  const { default: api } = await import('../../api/ai/chat.ts');
  const { authorizedAIHandler } = await import('../../tests/fixtures/ai-auth-mock.mjs');
  const handler = authorizedAIHandler(api);
  process.env.AI_TEXT_DAILY_LIMIT = '2';
  process.env.AI_IMAGE_DAILY_LIMIT = '1';
  const reports = [];
  for (const entry of cases) {
    active = { ...entry, attempts: 0 };
    const response = await handler.fetch(new Request('http://127.0.0.1/api/ai/chat', {
      method: 'POST', body: JSON.stringify({ ...entry.body, language: 'es' }),
    }));
    const body = await response.json();
    if (!response.ok || active.attempts !== 1) {
      throw new Error(entry.name + ' did not pass its single attempt (handler HTTP ' + response.status + ').');
    }
    const result = entry.name === 'coach' ? body.actions?.[0]?.payload : body;
    if (entry.name === 'coach') {
      const action = body.actions?.[0];
      if (body.actions?.length !== 1 || action.type !== 'add_meal' || action.estimated !== true
        || result?.dateStr !== today || result?.time !== '15:00') {
        throw new Error('The Coach proposal did not preserve the requested meal date and time.');
      }
    } else if (body.estimated !== true || typeof body.description !== 'string' || !body.description.trim()) {
      throw new Error('The meal estimation contract was incomplete.');
    }
    reports.push({ case: entry.name, status: response.status, ...readValues(result) });
  }
  console.log(JSON.stringify({ provider: real ? 'gemini-test-project' : 'synthetic', model, attempts, reports }, null, 2));
} catch (error) {
  // The probe's own validation errors have no request payload or credentials.
  console.error('The probe stopped after ' + attempts + ' provider attempt(s).');
  if (error instanceof Error && /^(text|image|coach|The Coach proposal|The meal estimation|The handler)/.test(error.message)) {
    console.error(error.message);
  }
  process.exitCode = 1;
} finally {
  globalThis.fetch = nativeFetch;
  console.info = nativeInfo;
}
