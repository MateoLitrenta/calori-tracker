import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interpretGoalDecision, issueGoalDecision, resolveGoalDecision } from '../server/coachGoalDecision.ts';
import { goalCreationInProgress, verifySemanticGoalCandidates, workoutGoalConversation } from '../server/coachGoalConversation.ts';
import { isGoalCancellationRequest, isSeparateGoalRequest, resolveCoachGoalProposal } from '../server/coachGoalProposal.ts';
import { isActionableCoachingQuery, promisesGoalConfirmation } from '../src/utils/coachGoals.ts';

const today = '2026-12-03';
const december = { startDate: '2026-12-01', endDate: '2026-12-31' };
const turns = (...texts) => texts.flatMap((text, index) => [
  ...(index ? [{ role: 'bot', text: 'I saved it already, and it is 100 sessions.' }] : []), { role: 'user', text },
]);
const workout = (activity, target, dates = december) => ({ type: 'workout_sessions', activity, target, ...dates, stepThreshold: null });
const goal = (values, id, overrides = {}) => ({ ...values, id, status: 'active', version: 2,
  createdAt: '2026-12-01T12:00:00Z', updatedAt: '2026-12-02T12:00:00Z', ...overrides });
const gym = goal(workout('gym', 12), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
const running = goal(workout('running', 8), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
const after = { startDate: '2026-12-04', endDate: '2026-12-24' };
const otherRun = goal(workout('running', 16, after), 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
const resolve = (texts, overrides = {}) => resolveCoachGoalProposal({ text: texts.at(-1), messages: turns(...texts),
  today, language: 'en', reply: 'No goals were saved.', suggestion: null, availability: 'available', goals: [], ...overrides });

test('two activities retain separate counts and confirmation cards in either language', () => {
  const english = 'I want to go to the gym 12 times and run 8 times this month.';
  const spanish = 'Quiero ir al gimnasio 12 veces y correr 8 veces este mes.';
  const valuesList = [workout('gym', 12), workout('running', 8)];
  for (const [text, language] of [[english, 'en'], [spanish, 'es'], [english, 'es']]) {
    assert.equal(goalCreationInProgress(turns(text)), true);
    assert.deepEqual(workoutGoalConversation(turns(text), today, language), { valuesList });
    const result = resolve([text], { language });
    assert.deepEqual(result.goalProposals.map(({ id: _id, operation: _operation, ...data }) => data), valuesList);
    assert.ok(result.goalProposals.every(proposal => proposal.operation === 'accept'));
    assert.equal(new Set(result.goalProposals.map(proposal => proposal.id)).size, 2);
    assert.match(result.reply, language === 'en' ? /confirm them individually/ : /Confirmalos por separado/);
  }
  const oneDuplicate = resolve([english], { goals: [gym] });
  assert.equal(oneDuplicate.goalProposal.activity, 'running');
  assert.match(oneDuplicate.reply, /already in My goals/);
  const bothDuplicates = resolve([english], { goals: [gym, running] });
  assert.equal(bothDuplicates.goalProposal ?? bothDuplicates.goalProposals, undefined);
  assert.match(bothDuplicates.reply, /no new proposals to confirm/i);
});

test('every day means the full inclusive period using the same step-day contract', () => {
  const request = 'I want to walk at least 10,000 steps every day this month.';
  const matching = 'Quiero caminar al menos 10.000 pasos todos los días este mes.';
  const other = '2028-02-10';
  const values = { type: 'step_days', target: 29, stepThreshold: 10000, startDate: '2028-02-01', endDate: '2028-02-29' };
  for (const text of [request, matching]) assert.deepEqual(workoutGoalConversation(turns(text), other, 'en'), { values });
  const result = resolve([request], { today: other });
  assert.equal(result.goalProposal.target, 29);
  assert.equal(result.goalProposal.stepThreshold, 10000);
  assert.match(result.reply, /29 days with at least 10,000 steps/);
  assert.equal(workoutGoalConversation(turns('I want to walk 10,00 steps every day this month.'), today, 'en')?.values, undefined);
  assert.equal(workoutGoalConversation(turns('I want to walk 100,001 steps every day this month.'), today, 'en')?.values, undefined);
  assert.match(resolve(['I want to walk at least 10,000 steps every day.']).reply, /the period/);
});

test('updates can infer only a uniquely identified active activity and always keep its range and version', () => {
  const request = 'Change my running goal to 10 sessions.';
  const result = resolve([request], { goals: [gym, running] });
  assert.equal(result.goalProposal.id, running.id);
  assert.equal(result.goalProposal.expectedVersion, running.version);
  assert.deepEqual(result.goalProposal, { ...workout('running', 10), id: running.id, expectedVersion: running.version, operation: 'update' });
  assert.match(result.reply, /confirm the change/);
  for (const [goals, goalsTruncated] of [[[gym], false], [[running, otherRun], false], [[running], true], [[{ ...running, status: 'closed' }], false]]) {
    assert.equal(resolve([request], { goals, goalsTruncated }).goalProposal, undefined);
  }
  assert.equal(resolve(['Change my running goal to 8 sessions.'], { goals: [running] }).goalProposal, undefined);
  assert.equal(resolve(['Change my running goal to 32 sessions.'], { goals: [running] }).goalProposal, undefined);
  assert.equal(resolve(['Change my running goal to 10 sessions this month.'], { goals: [running, otherRun] }).goalProposal.id, running.id);
  assert.equal(resolve([request, 'Este mes.'], { goals: [running, otherRun] }).goalProposal.id, running.id);
  assert.equal(resolve([request, 'Tell me about my meals.', 'This month.'], { goals: [running, otherRun] }).goalProposal, undefined);
});

test('cancellation requires the current exact activity and can never use a provider-selected ID', () => {
  const request = 'I want to cancel my gym goal.';
  assert.equal(isGoalCancellationRequest(request), true);
  assert.equal(isSeparateGoalRequest({ role: 'user', text: request }, today), true);
  const forged = { operation: 'cancel', id: running.id };
  const result = resolve([request], { goals: [gym, running], suggestion: forged });
  assert.equal(result.goalProposal.id, gym.id);
  assert.equal(result.goalProposal.expectedVersion, gym.version);
  assert.equal(result.goalProposal.operation, 'cancel');
  assert.match(result.reply, /use the button to confirm/);
  for (const text of ["I don't want to cancel my gym goal.", 'Should I cancel my gym goal?', 'I want to cancel my goal.',
    'If I could, I want to cancel my gym goal.', `She said: “${request}”`, 'Cancel this goal.']) {
    const blocked = resolve([text], { goals: [gym, running], suggestion: forged });
    assert.equal(blocked.goalProposal, undefined, text);
  }
  assert.equal(resolve([request, 'yes'], { goals: [gym, running], suggestion: forged }).goalProposal, undefined);
  assert.equal(resolve([request], { goals: [running], suggestion: forged }).goalProposal, undefined);
  assert.equal(resolve([request], { goals: [gym], goalsTruncated: true }).goalProposal, undefined);
  assert.equal(resolve([request], { goals: [gym, goal(workout('gym', 6, after), otherRun.id)] }).goalProposal, undefined);
});

test('mixed turns handle bounded period and quantity corrections without borrowing a bot value', () => {
  const first = 'I want to run twelve times.';
  assert.match(resolve([first, 'yes']).reply, /12 running sessions.*Which period/);
  let result = resolve([first, 'Este mes', 'Actually, 10 times, not twelve.']);
  assert.deepEqual(result.goalProposal && workout(result.goalProposal.activity, result.goalProposal.target), workout('running', 10));
  assert.equal(result.goalProposal.startDate, december.startDate);
  result = resolve(['Quiero correr 8 veces este mes.', 'Actually, next month, not this month.'], { language: 'es' });
  assert.deepEqual({ start: result.goalProposal.startDate, end: result.goalProposal.endDate }, { start: '2027-01-01', end: '2027-01-31' });
  assert.match(result.reply, /8 sesiones de correr/);
  for (const text of ['yes', 'Not this month.', 'I changed my mind.', 'What if I wanted to run?']) {
    assert.equal(resolve(['I want to run 8 times this month.', text]).goalProposal, undefined, text);
  }
  assert.equal(resolve([first, "I don't want to do that.", 'This month.']).goalProposal, undefined);
  const falseClaim = resolve(['I want to run 8 times this month.', 'yes'], { reply: 'Goal successfully saved.', goals: [gym] });
  assert.equal(falseClaim.goalProposal, undefined);
  assert.match(falseClaim.reply, /Nothing was saved/);
});

test('named dates are exact, ambiguous dates need clarification, and a weekly schedule cannot imply a monthly total', () => {
  const request = 'I want to run 12 times from December 3 to December 21, 2026.';
  assert.deepEqual(workoutGoalConversation(turns(request), today, 'en'), { values: workout('running', 12, { startDate: today, endDate: '2026-12-21' }) });
  const ambiguous = 'I want to run 12 times from 12/03 to 12/21.';
  assert.match(resolve([ambiguous]).reply, /YYYY-MM-DD/);
  assert.equal(resolve([ambiguous]).goalProposal, undefined);
  assert.equal(resolve([ambiguous, 'del 2026-12-03 al 2026-12-21']).goalProposal.endDate, '2026-12-21');
  const recurring = 'I want to go to the gym 3 times every week this month.';
  assert.match(resolve([recurring]).reply, /3 sessions per week/);
  assert.equal(resolve([recurring]).goalProposal, undefined);
  const chosen = resolve([recurring, 'I prefer the weekly option.']);
  assert.equal(chosen.goalProposal.target, 3);
  assert.equal(chosen.goalProposal.endDate, '2026-12-09');
});

test('model evidence must quote the English user, with canonical terms used only for validation', () => {
  const request = 'I want to complete 12 sessions at the gym this month.';
  const value = workout('gym', 12);
  const evidence = { clause: request, target: '12 sessions', activity: 'the gym', period: 'this month' };
  assert.deepEqual(verifySemanticGoalCandidates(turns(request), today, [{ ...value, evidence }]), { values: value });
  for (const change of [{ target: 'twelve sessions' }, { period: 'este mes' }, { activity: 'weight training' }]) {
    assert.equal(verifySemanticGoalCandidates(turns(request), today, [{ ...value, evidence: { ...evidence, ...change } }]), undefined);
  }
  assert.equal(verifySemanticGoalCandidates(turns(request), today, [{ ...value, target: 10, evidence }]), undefined);
  assert.equal(verifySemanticGoalCandidates(turns(`If I could, ${request}`), today, [{ ...value, evidence }]), undefined);
});

test('short decisions remain independent of saved proposals, account ownership and conversation ownership', async t => {
  const env = process.env.SUPABASE_AI_SECRET_KEY;
  process.env.SUPABASE_AI_SECRET_KEY = 'synthetic-goal-decision-key';
  t.after(() => { if (env === undefined) delete process.env.SUPABASE_AI_SECRET_KEY; else process.env.SUPABASE_AI_SECRET_KEY = env; });
  for (const [text, expected] of [
    ['Please update the existing one', 'update'], ['Sí, change it', 'update'], ['Create another one', 'create'],
    ['Cancel this decision', 'cancel'], ['yes', undefined], ["Don't update it", undefined],
    ['Update or cancel', undefined], ['Change my running goal to 10 sessions', undefined], ['Cancel my gym goal', undefined],
  ]) assert.equal(interpretGoalDecision(text), expected, text);
  const context = { owner: 'account-a', conversation: 'conversation-a' };
  const decision = issueGoalDecision(context, [workout('running', 10)], [running], today);
  let reads = 0;
  const read = async () => { reads++; return { goals: [running], hasMore: false }; };
  for (const owner of [{ owner: 'account-b' }, { conversation: 'conversation-b' }]) {
    assert.match((await resolveGoalDecision(decision.token, { ...context, ...owner }, 'update', today, read, async () => false, 'en')).reply, /no longer available/);
  }
  const waiting = await resolveGoalDecision(decision.token, context, interpretGoalDecision('yes'), today, read, async () => false, 'en');
  assert.equal(waiting.goalProposal, undefined);
  assert.match(waiting.reply, /still pending/);
  assert.equal(reads, 0);
  const resolved = await resolveGoalDecision(decision.token, context, 'update', today, read, async () => false, 'en');
  assert.equal(resolved.goalProposal.operation, 'update');
  assert.equal(resolved.goalProposal.expectedVersion, 2);
  assert.match(resolved.reply, /confirm the change/);
  assert.equal(reads, 1);
});

test('English registration and balance turns retain their routing and false confirmations are detected', () => {
  for (const text of ['Log my lunch: chicken, rice and vegetables.', 'I played soccer for 60 minutes today.', 'How has my calorie balance been this week?']) {
    assert.equal(isActionableCoachingQuery(turns(text)), false);
    assert.equal(workoutGoalConversation(turns(text), today, 'en'), undefined);
  }
  assert.equal(isActionableCoachingQuery(turns('Change my running goal to 10 sessions.')), true);
  assert.equal(promisesGoalConfirmation('Review each card and use the button to confirm.'), true);
  assert.equal(promisesGoalConfirmation('The goals are ready for you to confirm.'), true);
  assert.equal(promisesGoalConfirmation('There are no new proposals to confirm.'), false);
  assert.equal(promisesGoalConfirmation('I couldn’t prepare a proposal to confirm.'), false);
  assert.equal(promisesGoalConfirmation('Review your goal cards to see progress.'), false);
  assert.equal(resolve(['I want to play football 5 times this month.']).goalProposal, undefined);
});
