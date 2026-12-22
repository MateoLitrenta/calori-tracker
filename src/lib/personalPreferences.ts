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
type Result = 'saved' | 'conflict' | 'error';
export type PreferenceResource = {
  values: Preferences;
  revision: number;
  status: 'loading' | 'ready' | 'error';
  reload: () => Promise<void>;
  save: (category: Category, value: Preferences, revision: number) => Promise<Result>;
};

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

type Snapshot = { revision: number; values: Preferences; conflict: boolean };
export function preferenceSnapshot(owner: string, raw: unknown): Snapshot {
  check(owner && object(raw) && raw.owner === owner && typeof raw.conflict === 'boolean');
  const { initial, overrides, revision } = raw;
  check(typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 0);
  check(object(initial) && object(overrides) && Object.keys(overrides).every(k => Object.hasOwn(fields, k)));
  const values: Preferences = {};
  for (const category of categories) {
    // Presence is the marker, including {}. A cleared category never falls back to ONB.1.
    const explicit = Object.hasOwn(overrides, category);
    const source = explicit ? overrides[category] : initial;
    check(object(source));
    const part = categoryValue(category, source);
    if (explicit) {
      check(Object.keys(source).length === Object.keys(part).length);
      for (const field of Object.keys(source)) {
        check(Object.hasOwn(part, field));
        if (Array.isArray(source[field])) check(new Set(source[field]).size === source[field].length);
      }
    }
    Object.assign(values, part);
  }
  return { values, revision, conflict: raw.conflict };
}

type Request = (owner: string, command: PreferenceCommand) => Promise<unknown>;

// A controller lives for one authenticated session. No local storage, optimistic
// success or background writes. Save acknowledgements invalidate older reads.
export function preferenceSession(owner: string, request: Request) {
  let active = false;
  let generation = 0;
  let reading: Promise<void> | undefined;
  let saving = false;
  let notify = () => {};
  let state: PreferenceResource = { values: {}, revision: 0, status: 'loading', reload, save };

  function publish(patch: Partial<PreferenceResource>) {
    state = { ...state, ...patch };
    notify();
  }
  function reload(): Promise<void> {
    if (!active || !owner || saving) return Promise.resolve();
    if (reading) return reading;
    const ticket = ++generation;
    reading = Promise.resolve().then(async () => {
      if (ticket !== generation) return;
      try {
        const next = preferenceSnapshot(owner, await request(owner, { op: 'read' }));
        if (ticket !== generation) return;
        check(!next.conflict && next.revision >= state.revision);
        publish({ values: next.values, revision: next.revision, status: 'ready' });
      } catch {
        // A transient failure must not remove an open editor or resurrect original answers.
        if (ticket === generation && state.status !== 'ready') publish({ status: 'error' });
      } finally {
        if (ticket === generation) reading = undefined;
      }
    });
    return reading;
  }

  async function save(category: Category, value: Preferences, revision: number): Promise<Result> {
    if (!owner || !active || saving || state.status !== 'ready') return 'error';
    const ticket = ++generation;
    saving = true;
    reading = undefined;
    try {
      const part = categoryValue(category, value);
      const unchanged = samePreferences(part, categoryValue(category, state.values));
      if (revision === state.revision && unchanged) return 'saved';
      // A reconnect can observe a write whose acknowledgement was lost. Only the
      // server may confirm this exact replay. Never rebase a draft automatically.
      if (revision !== state.revision && !(unchanged && revision + 1 === state.revision)) return 'conflict';
      const reply = await request(owner, { op: 'save', category, value: part, revision });
      if (ticket !== generation) return 'error';
      const next = preferenceSnapshot(owner, reply);
      check(next.revision >= state.revision);
      if (!next.conflict) {
        check(next.revision === revision + 1 && object(reply) && object(reply.overrides) &&
          Object.hasOwn(reply.overrides, category) && samePreferences(part, categoryValue(category, next.values)));
      }
      publish({ values: next.values, revision: next.revision, status: 'ready' });
      return next.conflict ? 'conflict' : 'saved';
    } catch {
      return 'error';
    } finally {
      if (ticket === generation) saving = false;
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
        reading = undefined;
        saving = false;
      };
    },
  };
}
