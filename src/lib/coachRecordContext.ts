import { liquidFood } from '../utils/coachFoods.ts';
import { coach } from '../i18n/coach.ts';
import { absoluteWater, stepIncrement } from '../utils/coachHabitAmounts.ts';
import { entryDateMismatch, habitDateIssue } from '../utils/coachHabitDate.ts';
import { foldRecordText } from '../utils/coachRecordIntent.ts';
import type { DataAction } from './coachActions.ts';

type Turn = { role: string; text: string; recordClosed?: boolean };
type Topic = 'steps' | 'water' | 'weight' | 'workout';
type Constraint = 'date' | 'waterTotal' | 'steps' | 'load' | 'entry' | 'entryDate' | 'consent';

export function mentionsWater(text: string) {
  return /\b(?:agua|water)\b/.test(text) ||
    /(?:\d|\b(?:medio|un|dos|tres|half a|one|two|three))\s*(?:ml|mililitros?|litros?|litres?|liters?|l)\b/.test(text)
    && !liquidFood(text);
}

const trainingLoad = /\b(?:sentadillas?|pesas|peso muerto|mancuernas?|squats?|deadlift|dumbbells?|press|levante|lifted)\b/;
const personalWeight = /\b(?:me pese|mi peso|hoy peso|estoy pesando|i weigh|i weighed|my (?:current )?weight)\b/;
const dayToday = /\b(?:hoy|today|esta manana|this morning|ahora (?:si|tome|bebi|me pese|corri)|acabo de|i just|just now)\b/;
const newDrink = /\b(?:suma(?:me|le)?|agrega(?:me)?|anadi(?:me)?|add|another|additional|extra|otr[oa]s?|mas(?! o menos)|more|nuevo consumo|new drink)\b/;

// Only a standalone instruction ends the draft. A question or a request
// to cancel a specific goal still belongs to its own conversation flow.
function endsRecordRequest(q: string): boolean {
  return /^(?:(?:mejor,? )?cancela(?:r|lo|la)?|dejalo|descarta|dejemoslo)(?: el registro| lo anterior)?[.! ]*$/.test(q)
    || /^no (?:(?:lo |la )?(?:guardes|anotes|registres)|quiero (?:registrar|guardar|anotar))(?: nada| eso| esto)?[.! ]*$/.test(q)
    || /^(?:olvidate de (?:eso|lo anterior)|olvida (?:eso|lo anterior)|ya no importa)[.! ]*$/.test(q)
    || /^(?:forget (?:that|it|the previous request)|never mind|nevermind|cancel(?: it| that| the entry)?|discard (?:that|it)|ignore (?:that|my last message|what i said)|(?:do not|don't) (?:save|log|record) (?:this|that|it))[.! ]*$/.test(q);
}

const changeSubject = /\b(?:cambio de tema|cambiemos de tema|otra cosa|nuevo registro|empecemos de nuevo|cambiando de tema|new topic|new entry|start over|something else|unrelated)\b/;

// A read containing a quantity must not become a request to change it.
export function recordInquiry(q: string) {
  // Mentioning a target in addition to an explicit command does not turn
  // that command into an informational question.
  if (/^(?:[¿¡ ]*)(?:(?:por favor|please)[, ]+)?(?:sumame|agregame|anadime|poneme|add(?! up)|put|log|enter)\b.*\b(?:pasos|steps|agua|water)\b/.test(q)) return false;
  return /^(?:[¿¡ ]*)(?:como se|como (?:puedo|hago)|explica\w*|decime si|que (?:tal|peso|pasa|pasaria|significa|cantidad|comi|dia|tengo)|para que|por que|cuanto\w*|cuanta\w*|how (?:many|much|do|can|does|did)|tell me|what|why|explain|did i|have i|do i|are my|is my)\b/.test(q)
    || /\b(?:add up|promedio|average|historial de|registros (?:de|del)|ultimos|last \d+|goal|target|objetivo|meta|si camino|if i|recomenda\w*|deberia|should i)\b/.test(q)
    || /\b(?:ya (?:figuran?|anote|registre|estan? (?:registrados?|anotados?))|already (?:logged|recorded|saved))\b/.test(q);
}

function subject(q: string): Topic | undefined {
  if (mentionsWater(q)) return 'water';
  if (/\b(?:pasos|steps)\b/.test(q)) return 'steps';
  if (personalWeight.test(q)) return 'weight';
  if (trainingLoad.test(q) || /\b(?:entrene|entrenamiento|corri|correr|nade|jugue|caminata|gimnasio|workout|trained|ran|swam|played|gym|went for a walk)\b/.test(q)) return 'workout';
  if (/\b(?:peso|pesando|weigh|weight|weighed)\b/.test(q)) return 'weight';
  if (/\b(?:camine|walked)\b/.test(q)) return 'steps';
}

// A declarative measurement is a possible log regardless of its verb.
// This is a restriction on untrusted prose, never permission for an action.
export function measurementRequest(q: string) {
  const command = /\b(?:suma\w*|anadi\w*|agrega\w*|anota\w*|poneme|pones?|carga\w*|actualiza\w*|modifica\w*|corr[ie]g\w*|asenta\w*|deja\w*|put|jot|log|add|record|enter|count|set|update)\b/.test(q);
  if (/[¿?]/.test(q) && !command) return false;
  const topic = subject(q);
  // Reporting an activity without a number is still compatible with
  // starting a log. Missing details can only come from a later user turn.
  const report = /^(?:(?:hoy|ayer|today|yesterday|esta manana|this morning)[, ]+)?(?:yo )?(?:camine|nade|corri|entrene|me pese|empece|termine|hice|tome|bebi|i (?:just )?(?:started|finished|went|walked|trained|ran|swam|weighed|drank))\b/.test(q);
  return !!topic && (command || report || /\d|\b(?:medio|half|mil|thousand)\b/.test(q))
    || /^(?:fueron|eran|it was|tome|bebi|i drank)?\s*\d+(?:[., ]\d+)*\s*(?:ml|kg|l)\b/.test(q);
}

export type RecordContext = {
  topic?: Topic; otherDay?: boolean; waterTotal?: boolean; stepDelta?: boolean;
  load?: boolean; walking?: boolean; continuing?: boolean; cancelled?: boolean;
};

// Fold only the current conversation. No owner-global cache, previous value,
// model permission or proposed action enters this state. The day and the
// operation are independent constraints. Correcting one cannot clear both.
export function recordContext(messages: readonly Turn[], today: string, workoutDay = today): RecordContext {
  let state: RecordContext = {};
  for (const turn of messages) {
    if (turn.role === 'bot') {
      // Local terminal events close a draft. Older clients have only the
      // localized cancellation text. A question mark isn't a state boundary.
      if (turn.recordClosed === true || turn.text === coach.es.proposal.cancelled || turn.text === coach.en.proposal.cancelled ||
          turn.text.startsWith(coach.es.receipt.savedToday) || turn.text.startsWith(coach.en.receipt.savedToday)) state = {};
      continue;
    }
    const q = foldRecordText(turn.text);
    if (endsRecordRequest(q)) {
      state = state.topic ? {cancelled:true} : {};
      continue;
    }
    if (state.cancelled || changeSubject.test(q)) state = {};
    if (recordInquiry(q)) { state = {}; continue; }
    const topic = subject(q);
    const load = trainingLoad.test(q) && !personalWeight.test(q);
    const walking = /\b(?:camine|caminata|walked|walk)\b/.test(q);
    const related = (state.walking && (walking || topic === 'steps' && state.topic === 'workout')) ||
      (state.load && topic === 'weight' && !personalWeight.test(q));
    const fresh = topic && state.topic && topic !== state.topic && !related;
    const meal = /\b(?:comi|desayune|almorce|cene|merende|i ate|i had (?:breakfast|lunch|dinner))\b/.test(q);
    if (fresh || meal) state = {};
    if (!topic && (meal || !state.topic && /[¿?]/.test(q))) continue;
    if (!state.topic && !topic) {
      // A date may precede the activity name ("ayer hice ...", then a
      // duration). No amount, person or consent can be taken from that turn.
      if (habitDateIssue(q,today)) state = {otherDay:true};
      else if (dayToday.test(q)) state = {};
      continue;
    }
    const continuing = !!state.topic || !!state.otherDay;
    state.topic = topic ?? state.topic;
    state.continuing = continuing;
    if (habitDateIssue(q,today)) {
      state.otherDay = state.topic !== 'workout' || entryDateMismatch(q,workoutDay,today);
    } else if (dayToday.test(q)) state.otherDay = false;
    if (state.topic === 'water') {
      if (absoluteWater(q)) state.waterTotal = true;
      else if (newDrink.test(q)) state.waterTotal = false;
    }
    if (state.topic === 'steps') {
      if (stepIncrement(q)) state.stepDelta = true;
      else if (/\b(?:total|totales|set|replace|reemplaza\w*)\b/.test(q) && /\d/.test(q)
          && !/\b(?:no|not|don't|except|sin)\b/.test(q)) state.stepDelta = false;
    }
    if (walking) state.walking = true;
    if (load) state.load = true;
    else if (personalWeight.test(q)) state.load = false;
  }
  return state;
}

export function habitFollowupIssue(messages: readonly Turn[], actions: DataAction[], today: string,
  context = recordContext(messages,today,actions.find(a => a.type === 'add_workout')?.payload.dateStr as string | undefined)): Constraint | undefined {
  if (context.cancelled || actions.length && endsRecordRequest(foldRecordText(messages.at(-1)?.text ?? ''))) return 'consent';
  if (!context.continuing && !(context.otherDay && !context.topic && actions.length)) return;
  if (context.topic === 'workout' && actions.some(a => a.type === 'add_workout')) {
    const answer = foldRecordText(messages.at(-1)?.text ?? '');
    if (/^(?:(?:perdon|sorry)[, ]+)?(?:(?:era|quise decir|i meant|it was) )?(?:hoy|ayer|today|yesterday)[.! ]*$/.test(answer))
      return 'entry';
  }
  const applies = (type: DataAction['type']) => !actions.length || actions.some(a => a.type === type);
  if (context.otherDay) {
    if (actions.some(a => a.type === 'add_workout') || context.topic === 'workout' && !actions.length) return 'entryDate';
    if (!actions.length || actions.some(a => a.type === 'add_water' || a.type === 'set_steps' || a.type === 'set_weight')) return 'date';
  }
  if (context.waterTotal && applies('add_water')) return 'waterTotal';
  if (context.stepDelta && applies('set_steps')) return 'steps';
  if (context.load && actions.some(a => a.type === 'set_weight')) return 'load';
}
