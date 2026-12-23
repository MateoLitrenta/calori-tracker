import { choices } from './onbDraft.ts';

export const fields = {
  food: ['diet', 'extras'],
  training: ['frequency', 'sports'],
  pace: ['pace', 'barriers'],
  coach: ['coach'],
  reminders: ['reminders'],
} as const;
export type Category = keyof typeof fields;
export type Preferences = {
  diet?: string; extras?: string[]; frequency?: string; sports?: string[];
  pace?: string; barriers?: string[]; coach?: string[]; reminders?: boolean;
};
export type PreferenceCommand = { op: 'read' } |
  { op: 'save'; category: Category; value: Preferences; revision: number };
type Verification = { verified: EditBase } | 'conflict' | 'error';
type Result = 'saved' | Verification;
type CategoryRevisions = Partial<Record<Category, number>>;
type SharedState = { values: Preferences; revision: number; pausedSports?: string[] };
type PreferenceState = SharedState & { categoryRevisions: CategoryRevisions };
type EditBase = SharedState & { category: Category; categoryRevision: number; session: symbol };
export type PreferenceResource = {
  session: symbol;
  status: 'loading' | 'ready' | 'error';
  reload: () => Promise<void>;
  verify: (base: EditBase) => Promise<Verification>;
  save: (category: Category, value: Preferences, origin: number | EditBase) => Promise<Result>;
} & PreferenceState;

const categories = Object.keys(fields) as Category[];
const multi = new Set(['sports', 'extras', 'barriers', 'coach']);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function check(test: unknown): asserts test {
  if (!test) throw Error('Invalid preference response');
}

// Project only this category. The order of a multi-select is not significant.
export function categoryValue(category: Category, values: Preferences): Preferences {
  const result: Preferences = {};
  for (const name of fields[category]) {
    const value = values[name];
    if (value === undefined) continue;
    if (name === 'reminders') {
      check(typeof value === 'boolean');
      result.reminders = value;
    } else if (multi.has(name)) {
      if (name === 'sports' && values.frequency === 'none') continue;
      check(Array.isArray(value) && value.every(id => choices[name].includes(id) && id !== 'none'));
      if (value.length) Object.assign(result, { [name]: choices[name].filter(id => value.includes(id)) });
    } else {
      check(typeof value === 'string' && choices[name].includes(value));
      Object.assign(result, { [name]: value });
    }
  }
  return result;
}

export function samePreferences(a: Preferences, b: Preferences) {
  return categories.every(k => JSON.stringify(categoryValue(k, a)) === JSON.stringify(categoryValue(k, b)));
}

// Keep the editor's original category independent of subsequent focus/online reads.
export function editBase(category: Category, state: PreferenceResource): EditBase {
  return {
    category, session: state.session, revision: state.revision, categoryRevision: state.categoryRevisions[category] ?? 0,
    values: categoryValue(category, state.values),
    pausedSports: category === 'training' ? state.pausedSports?.slice() : undefined,
  };
}

export function categoryUnchanged(base: EditBase, state: PreferenceState) {
  // Even a change followed by an explicit return to the initial value needs review.
  return base.categoryRevision === (state.categoryRevisions[base.category] ?? 0) &&
    samePreferences(base.values, categoryValue(base.category, state.values)) &&
    (base.category !== 'training' || JSON.stringify(base.pausedSports) === JSON.stringify(state.pausedSports));
}

type Snapshot = PreferenceState & { conflict: boolean };
export function preferenceSnapshot(owner: string, raw: unknown): Snapshot {
  check(owner && object(raw) && raw.owner === owner && typeof raw.conflict === 'boolean');
  const { initial, overrides, revision, categoryRevisions: stamps } = raw;
  check(typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 0);
  check(object(initial) && object(overrides) && Object.keys(overrides).every(k => Object.hasOwn(fields, k)));
  check(object(stamps) && Object.keys(stamps).length === Object.keys(overrides).length);
  const categoryRevisions: CategoryRevisions = {};
  const values: Preferences = {};
  for (const category of categories) {
    // Presence is the marker, including {}. A cleared category never falls back to ONB.1.
    const explicit = Object.hasOwn(overrides, category);
    const source = explicit ? overrides[category] : initial;
    check(object(source));
    const part = categoryValue(category, source);
    if (explicit) {
      const stamp = stamps[category];
      check(Object.hasOwn(stamps, category) && typeof stamp === 'number' &&
        Number.isSafeInteger(stamp) && stamp > 0 && stamp <= revision);
      categoryRevisions[category] = stamp;
      check(Object.keys(source).length === Object.keys(part).length);
      for (const field of Object.keys(source)) {
        check(Object.hasOwn(part, field));
        if (Array.isArray(source[field])) check(new Set(source[field]).size === source[field].length);
      }
    }
    Object.assign(values, part);
  }
  const revisions = Object.values(categoryRevisions);
  check(new Set(revisions).size === revisions.length && Math.max(0, ...revisions) === revision);
  // Paused sports are only a recovery option, never an active preference.
  let pausedSports: string[] | undefined;
  if (Object.hasOwn(raw, 'pausedSports')) {
    check(object(overrides.training) && overrides.training.frequency === 'none');
    check(Array.isArray(raw.pausedSports));
    pausedSports = categoryValue('training', { sports: raw.pausedSports }).sports;
    check(pausedSports && pausedSports.length === raw.pausedSports.length);
  }
  return { values, revision, categoryRevisions, pausedSports, conflict: raw.conflict };
}

type Request = (owner: string, command: PreferenceCommand) => Promise<unknown>;

// A controller lives for one authenticated session. No local storage, optimistic
// success or background writes. Save acknowledgements invalidate older reads.
export function preferenceSession(owner: string, request: Request) {
  let active = false;
  let generation = 0;
  let reading: Promise<void> | undefined;
  let refreshRequested = false;
  let saving = false;
  // Retain the actual revision used by this draft if the retry loses its reply.
  // A different draft (or session) must never reuse this receipt.
  const pending = new WeakMap<EditBase, { part: Preferences; revision: number }>();
  let notify = () => {};
  let state: PreferenceResource = { session: Symbol(), values: {}, revision: 0, categoryRevisions: {}, status: 'loading', reload, verify, save };

  function publish(patch: Partial<PreferenceResource>) {
    state = { ...state, ...patch };
    notify();
  }
  function applySnapshot(next: Snapshot) {
    const { values, revision, categoryRevisions, pausedSports } = next;
    publish({ values, revision, categoryRevisions, pausedSports, status: 'ready' });
  }

  function reload(): Promise<void> {
    if (!active || !owner) return Promise.resolve();
    refreshRequested = true;
    // A save or explicit check owns the session until its finally block.
    if (saving) return Promise.resolve();
    if (reading) return reading;
    const ticket = ++generation;
    reading = Promise.resolve().then(async () => {
      let retried = false;
      try {
        while (ticket === generation && refreshRequested) {
          // Consume all signals up to dispatch. A later signal needs a snapshot
          // taken after it, even if this request happens to succeed.
          refreshRequested = false;
          let received = false;
          try {
            const raw = await request(owner, { op: 'read' });
            if (ticket !== generation) return;
            received = true;
            const next = preferenceSnapshot(owner, raw);
            check(!next.conflict && next.revision >= state.revision);
            applySnapshot(next);
          } catch (error) {
            if (ticket !== generation) return;
            if (refreshRequested) continue;
            // One transport retry per batch. Never retry a rejected snapshot,
            // an invalid session, rate limiting or another client error.
            const status = object(error) ? error.status : undefined;
            const transient = status === undefined || status === 0 || status === 408 ||
              (typeof status === 'number' && status >= 500 && status < 600);
            if (!received && !retried && transient && !(object(error) && error.kind === 'session')) {
              retried = true;
              refreshRequested = true;
            } else if (state.status !== 'ready') publish({ status: 'error' });
          }
        }
      } finally {
        if (ticket === generation) reading = undefined;
      }
    });
    return reading;
  }

  function finishExclusive(ticket: number) {
    if (ticket !== generation) return;
    saving = false;
    if (refreshRequested) void reload();
  }

  // A failed background reload deliberately leaves the cache intact. It cannot
  // answer a user's explicit check of a write whose acknowledgement was lost.
  async function verify(base: EditBase): Promise<Verification> {
    const prior = pending.get(base);
    if (!prior || !owner || !active || saving || base.session !== state.session) return 'error';
    const ticket = ++generation;
    saving = true;
    reading = undefined;
    try {
      const next = preferenceSnapshot(owner, await request(owner, { op: 'read' }));
      if (ticket !== generation) return 'error';
      check(!next.conflict && next.revision >= state.revision && next.revision >= prior.revision);
      const category = base.category;
      const matchesReceipt = next.categoryRevisions[category] === prior.revision + 1 &&
        samePreferences(prior.part, categoryValue(category, next.values));
      const unchanged = categoryUnchanged(base, next);
      // A different category may advance independently. Neither matching text
      // alone nor a later reversal of this category establishes our receipt.
      pending.delete(base);
      applySnapshot(next);
      if (!matchesReceipt && !unchanged) return 'conflict';
      return { verified: editBase(category, state) };
    } catch {
      return 'error';
    } finally {
      finishExclusive(ticket);
    }
  }

  async function save(category: Category, value: Preferences, origin: number | EditBase): Promise<Result> {
    if (!owner || !active || saving || state.status !== 'ready') return 'error';
    const base = typeof origin === 'number' ? undefined : origin;
    if (base && (base.category !== category || base.session !== state.session)) return 'error';
    const prior = base && pending.get(base);
    let part: Preferences;
    try { part = categoryValue(category, value); } catch { return 'error'; }
    // A different intention needs a fresh read and a separate, explicit save.
    // In particular, the original value in the cache may already be obsolete.
    if (base && prior && !samePreferences(part, prior.part)) return verify(base);
    const ticket = ++generation;
    saving = true;
    reading = undefined;
    try {
      let revision = prior?.revision ?? (typeof origin === 'number' ? origin : origin.revision);
      const unchanged = samePreferences(part, categoryValue(category, state.values));
      if (!prior && revision === state.revision && unchanged) return 'saved';
      // Let the server confirm an exact replay after a lost acknowledgement.
      if (revision !== state.revision && !(unchanged && revision + 1 === state.categoryRevisions[category])) {
        if (!base || revision > state.revision || !categoryUnchanged(base, state)) return 'conflict';
        revision = state.revision;
      }
      // Only one bounded retry, still protected by the server's revision check.
      for (let attempt = 0; attempt < 2; attempt++) {
        if (base) pending.set(base, { part, revision });
        const reply = await request(owner, { op: 'save', category, value: part, revision });
        if (ticket !== generation) return 'error';
        const next = preferenceSnapshot(owner, reply);
        check(next.revision >= state.revision);
        if (next.conflict) check(next.revision > revision);
        else {
          // An unrelated save may have advanced the global revision after our lost reply.
          check(next.categoryRevisions[category] === revision + 1 &&
            samePreferences(part, categoryValue(category, next.values)));
        }
        if (base) pending.delete(base);
        applySnapshot(next);
        if (!next.conflict) return 'saved';
        if (!base || !categoryUnchanged(base, next)) return 'conflict';
        if (ticket !== generation) return 'error';
        revision = next.revision;
      }
      return 'conflict';
    } catch {
      return 'error';
    } finally {
      finishExclusive(ticket);
    }
  }
  return {
    snapshot: () => state,
    subscribe(fn: () => void) {
      active = true;
      notify = fn;
      return () => {
        active = false;
        notify = () => {};
        generation++;
        refreshRequested = false;
        reading = undefined;
        saving = false;
      };
    },
  };
}
