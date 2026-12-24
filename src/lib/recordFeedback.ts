import type { DailyRecord } from '../types/index.ts';

export interface RecordWriteFailure {
  kind: 'conflict' | 'ambiguous' | 'session' | 'inactive' | 'invalid' | 'busy';
  message: string;
}

export type RecordResolution = 'confirmed' | 'changed' | 'conflict' | 'discarded' | 'unknown' | 'busy';
export type ResolveRecord = (operationId: string, mode: 'verify' | 'discard') => Promise<RecordResolution>;

export interface RecordWriteOptions {
  /** Stable across retries of one reviewed Coach card, never shared with manual entry. */
  proposalId?: string;
  onUncertain?: (operationId: string) => void;
  onChangedAfterCommit?: () => void;
  feedback?: 'contextual';
  onFailure?: (failure: RecordWriteFailure) => void;
  /** Canonical data only, after the receipt and reread have both been verified. */
  onConfirmed?: (record: DailyRecord, generation: string) => void;
}

export type RecordWriter = (date: string, record: DailyRecord, options?: RecordWriteOptions) => Promise<boolean>;

export const recordErrorAppearance = {
  className: 'home-record-error',
  style: {
    background: 'var(--fit-danger-soft)',
    color: 'var(--fit-danger)',
    border: '1px solid var(--fit-control-line)',
    borderRadius: 'var(--shape-surface)',
    boxShadow: 'inset 0 1px 0 var(--glass-nav-glint), var(--glass-nav-shadow)',
    overflowWrap: 'anywhere' as const,
  },
  iconTheme: { primary: 'var(--fit-danger)', secondary: 'var(--fit-danger-soft)' },
};
