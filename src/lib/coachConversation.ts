import type { DailyRecord, UserProfile } from '../types';
import type { ChatMessage, DataAction } from '../services/aiService';
import type { CoachCardSnapshot } from '../utils/coachPresentation';
import type { CoachGoalProposal } from '../utils/coachGoals';
import type { CoachGoalDecision } from '../utils/coachGoalDecision';
import type { RecordedCoachAction } from './coachActionReview';
import type { MealMacroDrafts } from './mealMacroDrafts';

export interface CoachMessage extends ChatMessage {
  id: string;
  localTime?: string;
  coachCard?: CoachCardSnapshot;
  goalProgress?: 'all' | 'workout_sessions' | 'step_days';
  recordedActions?: RecordedCoachAction[];
}

export function coachHistoryKey(owner: string, date?: string) {
  return `calori:assistant:messages:${owner}${date ? ':' + date : ''}`;
}

export function readStoredCoachMessages(key: string): CoachMessage[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(stored) ? stored.filter((message): message is CoachMessage =>
      message !== null && typeof message === 'object' &&
      typeof message.id === 'string' && typeof message.text === 'string' &&
      (message.role === 'user' || message.role === 'bot')) : [];
  } catch {
    return [];
  }
}

export interface ActionCommitDraft {
  dateStr: string;
  base: DailyRecord;
  entryIds: string[];
  types: DataAction['type'][];
}

export interface PendingCoachRecord {
  dateStr: string;
  actions: DataAction[];
  registerAgain: number[];
  requestText: string;
  uncertain?: { operationId: string; included: boolean[]; discardRequested?: boolean };
  checking?: boolean;
  commit: ActionCommitDraft;
  // UI state within this account's pending operation. Only messages are serialized.
  queryPhoto?: Blob;
  editedEntries?: number[];
  // Local inputs only. Never take overrides from the provider or old chats.
  editedMeasurements?: string[];
  distanceDrafts?: Partial<Record<number, string>>;
  macroDrafts?: Partial<Record<number, MealMacroDrafts>>;
  failureMessageId?: string;
  needsValidation?: boolean;
}

interface ConversationState {
  messages: CoachMessage[];
  pending: PendingCoachRecord | null;
  pendingGoals: CoachGoalProposal[];
  goalDecision: CoachGoalDecision | null;
  goalOfferIsCurrent: boolean;
  isEditingProposal: boolean;
  operation: 'response' | 'record' | 'goal' | null;
}

type ConversationUpdate = Partial<Omit<ConversationState, 'operation'>>;

// The account owns this state; mounting/unmounting Coach only adds/removes a
// subscriber. Media, focus and viewport effects remain owned by the visible UI.
export class CoachConversation {
  private state: ConversationState;
  private listeners = new Set<() => void>();
  private active = true;
  private operationToken: symbol | null = null;
  private goalConversationId = crypto.randomUUID();
  private readProfile: () => UserProfile | null;
  private persistMessages: (messages: CoachMessage[]) => void;

  constructor(messages: CoachMessage[], readProfile: () => UserProfile | null,
    persistMessages: (messages: CoachMessage[]) => void) {
    this.state = { messages, pending: null, pendingGoals: [], goalDecision: null,
      goalOfferIsCurrent: false, isEditingProposal: false, operation: null };
    this.readProfile = readProfile;
    this.persistMessages = persistMessages;
  }

  getSnapshot = () => this.state;
  getGoalConversationId = () => this.goalConversationId;
  getProfile = () => this.active ? this.readProfile() : null;
  isBusy = () => !this.active || this.state.operation !== null;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(next: ConversationState) {
    const previous = this.state;
    this.state = next;
    if (next.messages !== previous.messages) this.persistMessages(next.messages);
    this.listeners.forEach(listener => listener());
  }

  update(change: ConversationUpdate | ((previous: ConversationState) => ConversationUpdate)) {
    if (!this.active) return;
    this.publish({ ...this.state, ...(typeof change === 'function' ? change(this.state) : change) });
  }

  restart() {
    if (this.isBusy() || this.state.pending || this.state.pendingGoals.length) return;
    this.goalConversationId = crypto.randomUUID();
    this.update({ messages: [], goalDecision: null, goalOfferIsCurrent: false });
  }

  begin(operation: NonNullable<ConversationState['operation']>) {
    if (this.isBusy()) return null;
    const token = Symbol(operation);
    this.operationToken = token;
    this.publish({ ...this.state, operation });
    return token;
  }

  isCurrent = (token: symbol) => this.active && this.operationToken === token;

  finish(token: symbol, change: ConversationUpdate = {}) {
    if (!this.isCurrent(token)) return;
    this.operationToken = null;
    this.publish({ ...this.state, ...change, operation: null });
  }

  invalidate() {
    // An old account/epoch must not publish late responses or receipts, even
    // if the same person signs in again while the request is in flight.
    this.active = false;
    this.operationToken = null;
    this.listeners.clear();
  }
}

export class CoachConversationStore {
  private owner: string | null = null;
  private conversations = new Map<string, CoachConversation>();
  private readProfile: () => UserProfile | null;
  private onStorageError: () => void;

  constructor(readProfile: () => UserProfile | null, onStorageError: () => void = () => {}) {
    this.readProfile = readProfile;
    this.onStorageError = onStorageError;
  }

  configure(readProfile: () => UserProfile | null) {
    this.readProfile = readProfile;
  }

  resetOwner(owner: string | null) {
    this.conversations.forEach(conversation => conversation.invalidate());
    this.conversations.clear();
    this.owner = owner;
  }

  // A storage quota failure or another tab clearing local history must not
  // hide yesterday's in-memory recovery controls after midnight.
  pendingDates(owner: string) {
    if (owner !== this.owner) return [];
    return [...this.conversations].filter(([, chat]) => {
      const turn = chat.getSnapshot();
      return !!turn.pending || !!turn.operation || turn.pendingGoals.length > 0;
    }).map(([day]) => day);
  }

  hasDraft() {
    return !!this.owner && this.pendingDates(this.owner).length > 0;
  }

  // The lazy view uses the same history as Coach without opening or migrating it.
  hasTodayMessages(owner: string, today: string) {
    const open = this.owner === owner ? this.conversations.get(today) : undefined;
    if (open) return open.getSnapshot().messages.length > 0;
    if (readStoredCoachMessages(coachHistoryKey(owner, today)).length) return true;
    const legacyKey = coachHistoryKey(owner);
    try {
      return !localStorage.getItem(`${legacyKey}:migrated`) && readStoredCoachMessages(legacyKey).length > 0;
    } catch {
      return false;
    }
  }

  open(owner: string, dateStr: string, loadMessages: () => CoachMessage[]) {
    if (owner !== this.owner) throw new Error('La conversación no pertenece a la sesión activa.');
    let conversation = this.conversations.get(dateStr);
    if (!conversation) {
      const key = coachHistoryKey(owner, dateStr);
      conversation = new CoachConversation(loadMessages(), () => {
        const profile = this.readProfile();
        return profile?.user_id === owner ? profile : null;
      }, messages => {
        try {
          if (messages.length) localStorage.setItem(key, JSON.stringify(messages));
          else localStorage.removeItem(key);
        } catch { this.onStorageError(); }
      });
      this.conversations.set(dateStr, conversation);
    }
    return conversation;
  }
}
