import { clearDraft, readDraft, validated, type Answers, type Draft } from './onbDraft.ts';

// The server's insert-time ticket is authoritative. Auth metadata is only a
// routing hint: it cannot prove who owns a local draft or authorize an update.
export type RegistrationPreferences = Pick<Answers, 'goal' | 'activity' | 'frequency' | 'sports' |
  'diet' | 'extras' | 'barriers' | 'pace' | 'coach' | 'reminders' | 'target'>;
export type RegistrationState =
  | { status: 'legacy'; owner: string }
  | { status: 'pending'; owner: string; nonce: string }
  | { status: 'paywall'; owner: string; nonce: string; preferences: RegistrationPreferences }
  | { status: 'done'; owner: string; preferences: RegistrationPreferences };
type Request = { p_action: 'read' | 'complete' | 'dismiss'; p_nonce?: string; p_answers?: Answers; p_zone?: string };
type Dependencies = {
  currentOwner: () => Promise<string | undefined>;
  request: (params: Request) => Promise<unknown>;
  read?: typeof readDraft;
  clear?: typeof clearDraft;
};

export function onboardingHandoff(owner: string, {
  currentOwner, request, read = readDraft, clear = clearDraft,
}: Dependencies) {
  async function invoke(params: Request) {
    if (!owner || await currentOwner() !== owner) throw Error('Session changed');
    const result = await request(params) as RegistrationState;
    if (result?.owner !== owner || await currentOwner() !== owner ||
        !['legacy', 'pending', 'paywall', 'done'].includes(result.status) ||
        ('nonce' in result && params.p_nonce && params.p_nonce !== result.nonce) ||
        ((result.status === 'pending' || result.status === 'paywall') && !result.nonce) ||
        ((result.status === 'paywall' || result.status === 'done') && !result.preferences)) {
      throw Error('Unconfirmed registration');
    }
    return result;
  }

  async function complete(nonce: string, draft: Draft) {
    const answers = validated(draft);
    if (!answers || draft.nonce !== nonce) throw Error('Invalid draft');
    const saved = await invoke({ p_action: 'complete', p_nonce: nonce,
      p_answers: answers, p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
    if (saved.status !== 'paywall' && saved.status !== 'done') throw Error('Unconfirmed profile');
    await clear(nonce).catch(() => {}); // Never erase a newer draft or block access on storage failure.
    return saved;
  }

  async function resume() {
    const state = await invoke({ p_action: 'read' });
    if (state.status === 'paywall') await clear(state.nonce).catch(() => {});
    if (state.status !== 'pending') return state;
    const draft = await read().catch(() => null);
    // A matching but unfinished questionnaire must remain editable.
    if (draft?.nonce !== state.nonce || draft.step !== 'confirm' || !validated(draft)) return state;
    return complete(state.nonce, draft);
  }

  async function dismiss(nonce: string) {
    const result = await invoke({ p_action: 'dismiss', p_nonce: nonce });
    if (result.status !== 'done') throw Error('Unconfirmed dismissal');
  }

  return { resume, complete, dismiss };
}
