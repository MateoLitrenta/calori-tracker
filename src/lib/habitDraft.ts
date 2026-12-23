import { latestWeightMeasurement } from '../utils/profileWeight.ts';
import type { DailyRecord, DailyRecordsMap } from '../types';
import type { RecordWriteFailure, RecordWriter } from './recordFeedback';
import { snapshotEntryRecord } from './entrySubmission.ts';

type Counter = 'steps' | 'water';
type Field = Counter | 'weight';
interface Change {
  date: string;
  field: Field;
  before: number | undefined;
  after: number;
  lastTap?: number;
  receipt?: { version: DailyRecord['version']; generation: DailyRecord['generation']; expires: number };
}

export const validCounter = (value: number) => Number.isInteger(value) && value >= 0 && value <= 2147483647;

export function previousMeasurement(records: DailyRecordsMap, date: string) {
  const earlier = Object.fromEntries(Object.entries(records).filter(([, row]) => row?.dateStr < date));
  return latestWeightMeasurement(earlier, date);
}

type Status = 'editing' | 'saving' | 'saved' | 'unconfirmed' | 'conflict';
interface Draft {
  base: DailyRecord;
  values: Pick<DailyRecord, Field>;
  dirty: Set<Field>;
  status: Status;
  lastEdit: number;
  retry: DailyRecord | null;
  reversing?: Field;
  failure?: RecordWriteFailure;
  operationId?: string;
  confirmation?: { id: number; confirmedAt: number };
}
export const sameHabitVersion = (a: DailyRecord, b: DailyRecord) =>
  a.dateStr === b.dateStr && a.generation === b.generation && (a.version ?? null) === (b.version ?? null);

/** One queue for the counters and all inverse writes. Server CAS and operation receipts remain authoritative. */
export class HabitDraftController {
  private read: (date: string) => DailyRecord;
  private save: RecordWriter;
  private changed: () => void;
  private drafts = new Map<string, Draft>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private disposed = false;
  private listeners = new Set<() => void>();
  private epoch = 0;
  private confirmationSequence = 0;
  // Only the latest gesture is reversible. Never retain a day snapshot as an inverse.
  private change?: Change;
  private undoConflict?: string;

  constructor(read: (date: string) => DailyRecord, save: RecordWriter, changed: () => void = () => {}) {
    this.read = read; this.save = save;
    this.changed = () => { changed(); this.listeners.forEach(listener => listener()); };
  }

  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  configure(read: (date: string) => DailyRecord, save: RecordWriter) { this.read = read; this.save = save; }

  view(date: string, canonical?: DailyRecord) {
    const current = canonical ?? this.read(date), draft = this.drafts.get(date);
    return { steps: draft?.dirty.has('steps') ? draft.values.steps : current.steps,
      water: draft?.dirty.has('water') ? draft.values.water : current.water,
      undo: this.change?.date === date && this.change.receipt ? this.change : undefined,
      undoConflict: this.undoConflict === date,
      status: draft?.status, hasPendingChanges: Boolean(draft?.dirty.size),
      failure: draft?.failure, confirmation: draft?.confirmation };
  }

  // A read-only snapshot for Insights, including drafts for days with no saved row.
  unconfirmedDates() {
    return Array.from(this.drafts).flatMap(([day, draft]) => draft.dirty.size ? [day] : []);
  }

  rangeState(start: string, end: string) {
    let pending = false;
    for (const [day, draft] of this.drafts) {
      if (day < start || day > end || !draft.dirty.size) continue;
      if (draft.status === 'conflict' || draft.status === 'unconfirmed') return 'review';
      pending = true;
    }
    return pending ? 'pending' : 'confirmed';
  }

  begin(date: string) {
    const previous = this.drafts.get(date);
    if (this.disposed || (previous && previous.status !== 'saved')) return;
    const base = snapshotEntryRecord(this.read(date));
    this.drafts.set(date, { base, values: { steps: base.steps, water: base.water }, dirty: new Set(),
      status: 'editing', lastEdit: Date.now(), retry: null });
    this.changed();
  }

  cancelEdit(date: string) {
    const draft = this.drafts.get(date);
    if (draft?.status === 'editing' && !draft.dirty.size) {
      this.drafts.delete(date);
      this.changed();
    }
  }

  set(date: string, field: Counter, value: number, tap = false) {
    if (this.disposed || !validCounter(value)) return;
    if (value === this.view(date)[field]) {
      this.cancelEdit(date);
      return;
    }
    let draft = this.drafts.get(date);
    if (!draft || (draft.status === 'saved' && draft.dirty.size === 0)) {
      const base = snapshotEntryRecord(this.read(date));
      draft = { base, values: { steps: base.steps, water: base.water }, dirty: new Set(),
        status: 'editing', lastEdit: Date.now(), retry: null };
      this.drafts.set(date, draft);
    }
    const prior = this.change;
    const now = Date.now();
    const before = this.view(date)[field];
    const group = tap && prior?.lastTap != null && prior.date === date && prior.field === field &&
      now - prior.lastTap <= 1200 && prior.after === before &&
      (!prior.receipt || this.matches(prior, draft.base));
    this.change = { date, field, before: group ? prior.before : before, after: value, lastTap: tap ? now : undefined };
    this.undoConflict = undefined;
    if (draft.reversing === field) draft.reversing = undefined;
    draft.values[field] = value;
    draft.dirty.add(field); draft.lastEdit = Date.now();
    if (draft.status !== 'saving' && draft.status !== 'conflict' && draft.status !== 'unconfirmed') draft.status = 'editing';
    this.changed(); this.schedule();
  }

  add(date: string, field: Counter, amount: number) {
    this.set(date, field, Math.max(0, this.view(date)[field] + amount), true);
  }

  // Weight keeps its explicit submit/failed form. Only a verified reread can arm Undo.
  weightConfirmation(base: DailyRecord, value: number) {
    const epoch = this.epoch;
    return (record: DailyRecord, generation: string) => {
      if (this.disposed || epoch !== this.epoch || record.dateStr !== base.dateStr || record.weight !== value) return;
      // The user may have left the modal and returned to Home during the request.
      if (this.drafts.get(base.dateStr)?.dirty.size) return;
      this.drafts.delete(base.dateStr);
      this.change = { date: base.dateStr, field: 'weight', before: base.weight, after: value };
      this.undoConflict = undefined;
      this.confirmChange({ ...record, generation });
      this.changed();
    };
  }

  private confirmChange(record: DailyRecord) {
    const change = this.change;
    if (!change || change.date !== record.dateStr || change.receipt) return;
    if (record.version == null || !record.generation || change.before === change.after || record[change.field] !== change.after) {
      this.change = undefined;
      return;
    }
    change.receipt = { version: record.version, generation: record.generation, expires: Date.now() + 5000 };
  }

  private matches(change: Change, current: DailyRecord) {
    return current.dateStr === change.date && change.receipt?.generation === current.generation &&
      change.receipt?.version === current.version && change.after === current[change.field];
  }

  undo(date: string, token: Change) {
    if (this.disposed || token !== this.change || token.date !== date || !token.receipt ||
        Date.now() >= token.receipt.expires || this.drafts.get(date)?.dirty.size) return;
    this.change = undefined;
    const current = this.read(date);
    if (!this.matches(token, current)) {
      this.undoConflict = date;
      this.changed();
      return;
    }
    const base = snapshotEntryRecord(current);
    const values = { steps: base.steps, water: base.water, weight: base.weight };
    if (token.field === 'weight') values.weight = token.before;
    else values[token.field] = token.before!;
    this.drafts.set(date, { base, values, dirty: new Set([token.field]), reversing: token.field,
      status: 'editing', lastEdit: 0, retry: null });
    this.changed();
    this.schedule();
  }

  // Never offer to force a stale inverse over a concurrent edit. Keep unrelated input.
  private conflict(date: string, draft: Draft) {
    if (draft.reversing) {
      draft.dirty.delete(draft.reversing);
      draft.reversing = undefined;
      this.undoConflict = date;
      if (!draft.dirty.size) this.drafts.delete(date);
    }
    draft.status = 'conflict';
    draft.retry = null;
  }

  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.disposed || this.running) return;
    const next = [...this.drafts.entries()].find(([, draft]) => draft.status === 'editing' && draft.dirty.size);
    if (next) this.timer = setTimeout(() => { this.timer = null; void this.flush(next[0]); },
      Math.max(0, 400 - (Date.now() - next[1].lastEdit)));
  }

  private async flush(date: string, retry = false) {
    const draft = this.drafts.get(date);
    if (!draft || this.running || this.disposed) return;
    const epoch = this.epoch;
    const current = this.read(date);
    if (!(retry && draft.failure?.kind === 'ambiguous') && !sameHabitVersion(draft.base, current)) {
      this.conflict(date, draft); draft.failure = { kind: 'conflict',
        message: 'El día cambió después de empezar tu edición. Revisá los valores guardados antes de aplicar tu borrador.' };
      this.changed(); this.schedule(); return;
    }
    const candidate = retry && draft.failure?.kind === 'ambiguous' && draft.retry ? draft.retry : { ...snapshotEntryRecord(draft.base),
      ...(draft.dirty.has('weight') ? { weight: draft.values.weight } : {}),
      ...(draft.dirty.has('steps') ? { steps: draft.values.steps } : {}),
      ...(draft.dirty.has('water') ? { water: draft.values.water } : {}) };
    this.running = true; draft.status = 'saving'; draft.failure = undefined;
    draft.retry = snapshotEntryRecord(candidate); this.changed();
    const acknowledgement: { record: DailyRecord | null; confirmedAt: number } = { record: null, confirmedAt: 0 };
    let failure: RecordWriteFailure | undefined;
    try {
      const saved = await this.save(date, candidate, { feedback: 'contextual',
        onUncertain: id => { draft.operationId = id; },
        onFailure: value => { failure = value; },
        onConfirmed: (record, generation) => {
          acknowledgement.record = snapshotEntryRecord(record, generation);
          acknowledgement.confirmedAt = Date.now();
        } });
      if (this.disposed || epoch !== this.epoch) return;
      const confirmed = acknowledgement.record;
      // Never derive a new version from a boolean or an optimistic UI value.
      if (saved && confirmed) {
        draft.base = confirmed; draft.retry = null;
        for (const field of ['steps', 'water'] as const) {
          if (!draft.dirty.has(field)) draft.values[field] = confirmed[field];
          if (draft.values[field] === confirmed[field]) draft.dirty.delete(field);
        }
        if (draft.dirty.has('weight') && (draft.values.weight ?? null) === (confirmed.weight ?? null)) draft.dirty.delete('weight');
        if (draft.reversing && !draft.dirty.has(draft.reversing)) draft.reversing = undefined;
        draft.status = draft.dirty.size ? 'editing' : 'saved';
        if (draft.status === 'saved') {
          this.confirmChange(confirmed);
          draft.confirmation = { id: ++this.confirmationSequence, confirmedAt: acknowledgement.confirmedAt };
        }
      } else {
        draft.failure = failure ?? { kind: 'ambiguous', message: 'No pudimos confirmar el guardado. Tu borrador se conserva.' };
        draft.status = draft.failure.kind === 'conflict' ? 'conflict' : 'unconfirmed';
        if (draft.status === 'conflict') this.conflict(date, draft);
      }
    } catch {
      if (!this.disposed && epoch === this.epoch) { draft.status = 'unconfirmed'; draft.failure = { kind: 'ambiguous',
        message: 'No pudimos confirmar el guardado. Tu borrador se conserva.' }; }
    } finally {
      if (epoch === this.epoch) {
        this.running = false;
        if (!this.disposed) { this.changed(); this.schedule(); }
      }
    }
  }

  // Resolving a lost response must not schedule an inverse write or silently
  // accept newer taps as part of the verified operation.
  resolveIntent(date: string, id: string, outcome: 'confirmed' | 'discarded' | 'changed' | 'conflict', record?: DailyRecord) {
    const draft = this.drafts.get(date);
    if (draft?.operationId !== id || draft.status !== 'unconfirmed' || !draft.retry) return;
    if (outcome === 'conflict') {
      this.conflict(date, draft);
      this.changed();
      return;
    }
    for (const field of draft.dirty) {
      if (draft.values[field] === draft.retry[field]) draft.dirty.delete(field);
    }
    if (!draft.dirty.size) {
      this.drafts.delete(date);
      if (outcome === 'confirmed' && record) this.confirmChange(record);
      else if (this.change?.date === date) this.change = undefined;
    } else {
      this.conflict(date, draft);
    }
    this.changed();
  }

  retry(date: string) { if (this.drafts.get(date)?.status === 'unconfirmed') void this.flush(date, true); }

  review(date: string, displayed: DailyRecord) {
    const draft = this.drafts.get(date);
    if (!draft || draft.status !== 'conflict') return false;
    if (!sameHabitVersion(displayed, this.read(date))) {
      draft.failure = { kind: 'conflict', message: 'El día volvió a cambiar. Revisá nuevamente los valores actualizados.' };
      this.changed(); return false;
    }
    // A reviewed edit starts at the newly accepted server value, never at the stale one.
    const last = this.change;
    const field = last?.date === date && draft.dirty.has(last.field) ? last.field : [...draft.dirty].at(-1);
    if (field && field !== 'weight') {
      this.change = { date, field, before: displayed[field], after: draft.values[field] };
    }
    draft.base = snapshotEntryRecord(displayed); draft.retry = null; draft.failure = undefined;
    draft.status = 'editing'; draft.lastEdit = Date.now();
    this.changed(); this.schedule(); return true;
  }

  discard(date: string) {
    // An uncertain commit must be reconciled, never discarded as though it could not have happened.
    if (this.drafts.get(date)?.status !== 'conflict') return;
    if (this.change?.date === date) this.change = undefined;
    this.drafts.delete(date); this.changed(); this.schedule();
  }

  connect() { this.disposed = false; this.schedule(); }
  dispose() { this.disposed = true; if (this.timer) clearTimeout(this.timer); this.timer = null; }
  resetOwner() {
    this.change = undefined; this.undoConflict = undefined;
    this.epoch++; this.dispose(); this.running = false; this.drafts.clear(); this.changed();
  }
}
