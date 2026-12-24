import { interpretationSchema } from './conversation.ts';
import { MEAL_MACRO_KEYS, normalizeMacroGrams } from '../src/lib/mealMacros.ts';
import { AIError } from './aiSecurity.ts';
import { extractGeminiResponseText } from './geminiConfig.ts';

const string = { type: 'string' };
const number = { type: 'number' };
const boolean = { type: 'boolean' };
const insufficient = { type: 'object', required: ['error'], properties: { error: { ...string, enum: ['Información insuficiente'] } } };
const grams = { type: ['number', 'null'] };
const macros = { proteinG: grams, carbsG: grams, fatG: grams };
const goal = { type: 'object', properties: { operation: string, id: string, type: string,
  target: number, startDate: string, endDate: string, stepThreshold: number, activity: string } };
const action = { type: 'object', required: ['type', 'payload', 'estimated'], properties: {
  type: { ...string, enum: ['add_meal', 'add_workout', 'add_water', 'set_weight', 'set_steps'] },
  estimated: boolean, payload: { type: 'object', required: ['dateStr'], properties: {
    dateStr: string, name: string, type: string, time: string, details: string, calories: number, ...macros,
    activity: string, duration: number, distance: number, pace: string, weight: number, steps: number, water: number,
  } },
} };

// Optional for older transports. Only request this observation on images.
export const visualEvidence = {
  type: 'object', required: ['foodIdentified','wholePortion','scale','confidence'],
  properties: {
    foodIdentified: boolean, wholePortion: boolean,
    scale: {type:'string',enum:['known_reference','countable','none','uncertain']},
    confidence: {type:'string',enum:['sufficient','low']}, reference:string,
  },
};

// Only constrain the wire format. Authorization, goal resolution and write validation stay local.
export const outputSchemas = {
  chat: { type: 'object', required: ['reply', 'actions'], properties: {
    interpretation: interpretationSchema, quantityEvidence: {type:'string',enum:['visible','supplied','uncertain']}, reply: string, actions: { type: 'array', items: action }, presentation: string,
    goalProposal: { ...goal, type: ['object', 'null'] }, goalProposals: { type: 'array', items: goal },
  } },
  transcribe: { type: 'object', properties: { transcript: string }, required: ['transcript'] },
  meal: { anyOf: [
    insufficient,
    { type: 'object', required: ['description', 'calories', 'estimated', 'assumptions', ...MEAL_MACRO_KEYS],
      properties: { quantityEvidence: {type:'string',enum:['visible','supplied','uncertain']}, description: string, calories: number, estimated: boolean, assumptions: { type: 'array', items: string }, ...macros } },
  ] },
  workout: { anyOf: [
    insufficient,
    { type: 'object', required: ['activity', 'calories', 'estimated', 'assumptions'],
      properties: { activity: string, calories: number, estimated: boolean, assumptions: { type: 'array', items: string } } },
  ] },
};

// Never request irrelevant workout, weight or hydration numbers for a meal batch.
const {dateStr,name,type,time,details,calories}=action.properties.payload.properties;
export const mealOnlySchema={
  ...outputSchemas.chat,
  properties:{...outputSchemas.chat.properties,actions:{type:'array',items:{
    ...action,properties:{type:{type:'string',enum:['add_meal']},estimated:boolean,
      payload:{type:'object',required:['dateStr','name','type','time','calories','details'],
        properties:{dateStr,name,type,time,details,calories,...macros}}}
  }}}
};

export function formatError() {
  return new AIError('provider_invalid_response', 502, 'No se pudo validar la respuesta de IA.');
}

export function decodeAnswer(data: unknown) {
  const finish = (data as { candidates?: { finishReason?: string }[] })?.candidates?.[0]?.finishReason;
  if (finish && finish !== 'STOP') throw formatError();
  const raw = extractGeminiResponseText(data);
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(raw);
  try {
    if(/"water"\s*:\s*-?\d+\.\d{7,}/.test(raw))throw formatError();
    const value = JSON.parse(fenced ? fenced[1] : raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw formatError();
    // Never salvage a write, a fragment or a goal from a non-contract envelope.
    if (fenced && (!Array.isArray(value.actions) || value.actions.length || value.goalProposal || value.goalProposals ||
        typeof value.reply !== 'string')) throw formatError();
    return value;
  } catch { throw formatError(); }
}

// Some exact weights yield estimated=false. They are still estimates, not verified label data.
export function exactMealEstimate(value: Record<string, unknown>, text: string) {
  if (value.estimated !== false || typeof value.description !== 'string' ||
      typeof value.calories !== 'number' || !Number.isFinite(value.calories) || value.calories <= 0) return false;
  const quantity = /\b(\d+(?:[.,]\d+)?)\s*(g|kg|ml|l)\b/gi;
  const input = [...text.matchAll(quantity)], output = [...value.description.matchAll(quantity)];
  if (input.length !== 1 || output.length !== 1 || /[-−]\s*\d/.test(text + ' ' + value.description)) return false;
  const amount = Number(input[0][1].replace(',', '.'));
  const unit = input[0][2].toLowerCase();
  if (!(amount > 0 && Number.isFinite(amount)) || amount !== Number(output[0][1].replace(',', '.')) ||
      unit !== output[0][2].toLowerCase()) return false;
  const [p, c, f] = MEAL_MACRO_KEYS.map(key => normalizeMacroGrams(value[key]));
  if (p === null || c === null || f === null || p + c + f === 0 || (unit.endsWith('g') && p + c + f > amount * (unit === 'kg' ? 1000 : 1) + .2)) return false;
  return Math.abs(4 * (p + c) + 9 * f - value.calories) <= Math.max(20, value.calories * .15);
}
