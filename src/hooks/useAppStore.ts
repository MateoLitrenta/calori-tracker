import { usePreferences } from './usePreferences.ts';
import { createContext, createElement, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import type { UserProfile, DailyRecord } from '../types';
import type { RegistrationPreferences } from '../lib/onboardingHandoff.ts';
import * as db from '../lib/db';
import { supabase } from '../lib/supabase';
import { canSaveTargets, normalizeActivityLevel } from '../utils/helpers';
import toast from 'react-hot-toast';
import type { User } from '@supabase/supabase-js';
import type { RecordWriteFailure, RecordWriteOptions, ResolveRecord } from '../lib/recordFeedback';
import { HabitDraftController } from '../lib/habitDraft';
import { CoachConversationStore } from '../lib/coachConversation';

const useAppStoreState = () => {
  const [user, setUser] = useState<User | null>(null);
  const [activeProfile, setActiveProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [avatarRevision, setAvatarRevision] = useState(0);
  const userId = user?.id;
  const userEmail = user?.email;
  const targetRequest = useRef(0);
  const [profileRead, setProfileRead] = useState(0);
  const pendingRecordWrites = useRef(new Set<string>());
  const pendingIntents = useRef(new Map<string, db.RecordIntent>());
  // Publish dates only. A timed-out intent stays uncertain until the server acknowledges it.
  const [unsettledDates, setUnsettledDates] = useState<string[]>([]);
  const [recovery, setRecovery] = useState<{ operationId: string; date?: string } | null>(null);
  const publishUnsettled = () => {
    const intents = [...pendingIntents.current.values()];
    setUnsettledDates(intents.map(intent => intent.kind === 'reset' ? '*' : intent.date!));
    // Coach owns its card. Other writers recover in a contextual prompt.
    const manual = intents.find(i => i.mayHaveCommitted && !i.proposalId);
    setRecovery(manual ? { operationId: manual.operationId, date: manual.date } : null);
  };
  const identity = useRef({ userId: null as string | null, epoch: 0 });
  const profileRef = useRef(activeProfile);
  const [habitDrafts] = useState(() => new HabitDraftController(day => ({ dateStr: day,
    date: new Date(day + 'T12:00:00'), meals: [], workouts: [], steps: 0, water: 0, version: null }), async () => false));
  const [coachConversations] = useState(() => new CoachConversationStore(() => null,
    () => toast.error('No se pudo guardar la conversación en este dispositivo.')));
  const [registration, setRegistration] = useState<{ owner: string; preferences?: RegistrationPreferences; welcome: boolean } | null>(null);
  useEffect(() => { profileRef.current = activeProfile; }, [activeProfile]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!pendingIntents.current.size && !coachConversations.hasDraft()) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [coachConversations]);

  // Auth & Initial Data Load
  useEffect(() => {
    let isMounted = true;
    let sessionUserId: string | null = null;
    let authEventObserved = false;
    const applyUser = (nextUser: User | null) => {
      if (!isMounted) return;
      if (identity.current.userId !== (nextUser?.id ?? null)) {
        identity.current = { userId: nextUser?.id ?? null, epoch: identity.current.epoch + 1 };
        setRegistration(null);
        pendingIntents.current.clear();
        setUnsettledDates([]);
        setRecovery(null);
        habitDrafts.resetOwner();
        coachConversations.resetOwner(nextUser?.id ?? null);
      }
      if (nextUser && nextUser.id !== sessionUserId) {
        setLoading(true);
        setActiveProfile(null);
      }
      sessionUserId = nextUser?.id ?? null;
      setUser(nextUser);
      if (!nextUser) {
        setActiveProfile(null);
        setLoading(false);
      }
    };
    
    // Check active session on mount
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!authEventObserved) applyUser(session?.user ?? null);
    }).catch(() => { if (!authEventObserved) applyUser(null); });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventObserved = true;
      applyUser(session?.user ?? null);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [habitDrafts, coachConversations]);

  // Fetch profile when user changes
  useEffect(() => {
    let isMounted = true;
    const loadProfile = async () => {
      if (!userId) return;
      const epoch = identity.current.epoch;
      setLoading(true);
      const data = await db.fetchUserData(userId, userEmail);
      if (!isMounted || identity.current.userId !== userId || identity.current.epoch !== epoch) return;
      if (data && data.user_id === userId) {
        ++targetRequest.current;
        setActiveProfile(data);
        setProfileRead(n => n + 1);
      }
      setLoading(false);
    };

    loadProfile();
    return () => { isMounted = false; };
  }, [userId, userEmail]);

  useEffect(() => {
    if (!user) return;
    const onAvatarUpdated = (event: Event) => {
      const { userId, path } = (event as CustomEvent<{ userId: string; path: string | null }>).detail;
      if (userId !== user.id) return;
      setActiveProfile(prev => prev?.user_id === userId ? { ...prev, avatar_path: path } : prev);
      setAvatarRevision(value => value + 1);
    };
    window.addEventListener('calori-avatar-updated', onAvatarUpdated);
    return () => window.removeEventListener('calori-avatar-updated', onAvatarUpdated);
  }, [user]);

  const targetOwner = activeProfile?.user_id;
  const sameSession = (owner: string, epoch: number) =>
    identity.current.userId === owner && identity.current.epoch === epoch;

  useEffect(() => {
    if (!targetOwner || targetOwner !== userId || !db.personalTargets) return;
    const epoch = identity.current.epoch;
    let alive = true;
    const refresh = async () => {
      const request = ++targetRequest.current;
      const current = () => alive && request === targetRequest.current && sameSession(targetOwner, epoch);
      try {
        const rows = await db.personalTargets(targetOwner);
        if (!current()) return;
        setActiveProfile(prev => {
          if (!current() || prev?.user_id !== targetOwner) return prev;
          if (rows.length < (prev.targetHistory?.[0]?.version ?? 0)) return { ...prev, targetStatus: 'error' };
          const metrics = rows[0]?.currentProfile;
          const profile = metrics ? { age: metrics.age, sex: metrics.sex, height: metrics.height,
            weight: metrics.weight, goal: metrics.goal } : {};
          return { ...prev, ...profile, targetStatus: 'ready', targetHistory: rows };
        });
      } catch {
        // Keep revisions for historic context, but never treat a failed read
        // (including a missing RPC) as a successfully confirmed empty list.
        if (current()) setActiveProfile(prev => current() && prev?.user_id === targetOwner
          ? { ...prev, targetStatus: 'error' } : prev);
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      alive = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [targetOwner, userId, profileRead]);

  const saveTargets = async (expected: number, values: import('../utils/personalTargets.ts').Targets, day: string) => {
    if (!userId || targetOwner !== userId || !activeProfile?.targetHistory ||
        activeProfile.targetStatus !== 'ready' || !canSaveTargets(activeProfile, values, day)) throw new Error('Targets unavailable');
    const epoch = identity.current.epoch;
    if (!sameSession(userId, epoch)) throw Error('Session changed');
    try {
      const rows = await db.personalTargets(userId, { expected, values, day });
      if (!sameSession(userId, epoch)) throw Error('Session changed');
      ++targetRequest.current;
      setActiveProfile(prev => sameSession(userId, epoch) && prev?.user_id === userId &&
        (prev.targetHistory?.[0]?.version ?? 0) <= rows[0].version
        ? { ...prev, targetHistory: rows, targetStatus: 'ready' } : prev);
    } catch (error) {
      if (sameSession(userId, epoch)) {
        ++targetRequest.current;
        setActiveProfile(prev => sameSession(userId, epoch) && prev?.user_id === userId
          ? { ...prev, targetStatus: 'error' } : prev);
      }
      throw error;
    }
  };

  const updateProfile = async (updated: UserProfile) => {
    if (!user || !activeProfile || activeProfile.user_id !== user.id ||
        updated.id !== activeProfile.id || updated.user_id !== user.id) throw new Error('No hay un perfil activo');
    const owner = user.id, epoch = identity.current.epoch;
    if (!sameSession(owner, epoch)) throw Error('Session changed');
    const contextChanged = updated.age !== activeProfile.age || updated.sex !== activeProfile.sex ||
      updated.weight !== activeProfile.weight || updated.height !== activeProfile.height || updated.goal !== activeProfile.goal;
    let rows: UserProfile['targetHistory'];
    try {
      rows = await db.syncProfile(updated, activeProfile);
    } catch (error) {
      if (contextChanged && sameSession(owner, epoch)) {
        ++targetRequest.current;
        setActiveProfile(prev => sameSession(owner, epoch) && prev?.user_id === owner
          ? { ...prev, targetStatus: 'error' } : prev);
      }
      throw error;
    }
    if (!sameSession(owner, epoch)) throw Error('Session changed');
    if (rows) ++targetRequest.current;
    setActiveProfile(prev => {
      if (!sameSession(owner, epoch) || !prev || prev.id !== updated.id) return prev;
      if (rows && rows.length < (prev.targetHistory?.[0]?.version ?? 0)) return prev;
      const { name, age, sex, height, weight, goal } = updated;
      return { ...prev, name, activity: normalizeActivityLevel(updated.activity),
        ...(contextChanged ? { age, sex, height, weight, goal } : {}),
        ...(rows ? { targetHistory: rows, targetStatus: 'ready' as const } : {}) };
    });
  };

  const updateAvatarPath = async (path: string | null) => {
    if (!user || !activeProfile || activeProfile.user_id !== user.id) throw new Error('No hay un perfil activo');
    await db.syncAvatarPath(user.id, path);
    window.dispatchEvent(new CustomEvent('calori-avatar-updated', { detail: { userId: user.id, path } }));
  };

  const completeOnboarding = async (details: Pick<UserProfile, 'name' | 'age' | 'sex' | 'height' | 'weight'>) => {
    if (!user || activeProfile?.user_id !== user.id) throw new Error('No hay un perfil activo');
    await db.completeOnboarding(user.id, details);
    setActiveProfile(prev => prev?.user_id === user.id
      ? { ...prev, ...details, name: details.name.trim(), onboarding_completed: true }
      : prev);
  };

  // Read the committed measurements and targets, never project the draft into
  // the live profile. Account switches invalidate both reads and UI callbacks.
  const prepareRegisteredProfile = async () => {
    if (!userId || activeProfile?.user_id !== userId) throw Error('Missing owner');
    const epoch = identity.current.epoch;
    if (!sameSession(userId, epoch)) throw Error('Session changed');
    if (activeProfile.onboarding_completed) return activeProfile.name;
    const profile = await db.fetchUserData(userId, userEmail);
    if (profile?.user_id !== userId || !profile.onboarding_completed || !sameSession(userId, epoch)) {
      throw Error('Missing confirmed profile');
    }
    ++targetRequest.current;
    setActiveProfile(profile);
    setProfileRead(n => n + 1);
    return profile.name;
  };

  const finishRegistration = (owner: string, preferences?: RegistrationPreferences, welcome = false) => {
    if (userId === owner && identity.current.userId === owner) setRegistration({ owner, preferences, welcome });
  };

  const publishSnapshot = (owner: string, epoch: number, snapshot: db.RecordSnapshot) => {
    if (!sameSession(owner, epoch) || profileRef.current?.user_id !== owner) return false;
    const fields = { records: snapshot.records, recordGeneration: snapshot.generation ?? undefined,
      recordProtocol: snapshot.protocol, mealMacrosWritable: snapshot.mealMacrosWritable,
      estimatedMacrosWritable: snapshot.estimatedMacrosWritable };
    profileRef.current = { ...profileRef.current, ...fields };
    setActiveProfile(prev => sameSession(owner, epoch) && prev?.user_id === owner ? { ...prev, ...fields } : prev);
    return true;
  };

  const reportRecordFailure = (key: string, failure: RecordWriteFailure, options?: RecordWriteOptions) => {
    options?.onFailure?.(failure);
    if (options?.feedback !== 'contextual') toast.error(failure.message, { id: 'record-write-' + key });
  };

  const renderEpoch = identity.current.epoch;
  const resolveRecord: ResolveRecord = async (operationId, mode) => {
    const owner = user?.id, epoch = renderEpoch;
    if (!owner || !sameSession(owner, epoch)) return 'unknown';
    const key = owner + ':' + epoch, intent = pendingIntents.current.get(key);
    if (!intent || intent.operationId !== operationId || !intent.mayHaveCommitted) return 'unknown';
    if (pendingRecordWrites.current.has(key)) return 'busy';
    pendingRecordWrites.current.add(key);
    try {
      if (mode === 'discard') intent.discardRequested = true;
      const result = await db.resolveRecordIntent(owner, intent, mode, () => sameSession(owner, epoch));
      if (!sameSession(owner, epoch) || result.status === 'unknown') return 'unknown';
      // The server returns the receipt and canonical diary in one snapshot.
      // The older standalone snapshot RPC is not SQL READ ONLY.
      const snapshot = result.snapshot;
      if (snapshot.protocol !== 'atomic' || !snapshot.generation ||
          !publishSnapshot(owner, epoch, snapshot)) return 'unknown';
      pendingIntents.current.delete(key);
      publishUnsettled();
      const outcome = result.status === 'superseded' ? (intent.discardRequested ? 'discarded' : 'conflict')
        : result.receipt.generation === snapshot.generation &&
          (intent.kind === 'reset' || result.receipt.version === snapshot.records[intent.date!]?.version)
          ? 'confirmed' : 'changed';
      if (intent.date && !intent.proposalId) {
        habitDrafts.resolveIntent(intent.date, operationId, outcome, snapshot.records[intent.date]);
      }
      return outcome;
    } catch {
      // A failed check (including a missing RPC) cannot be interpreted as a negative receipt.
      return 'unknown';
    } finally { pendingRecordWrites.current.delete(key); }
  };

  const persistIntent = async (owner: string, epoch: number, key: string, intent: db.RecordIntent, options?: RecordWriteOptions) => {
    if (profileRef.current?.mealMacrosWritable !== true && db.intentHasMealMacros(intent)) {
      reportRecordFailure(key, { kind: 'inactive', message: db.mealMacrosUnavailableMessage }, options);
      return false;
    }
    let acknowledged = false;
    try {
      const receipt = await db.commitRecordIntent(owner, intent, () => sameSession(owner, epoch));
      acknowledged = true;
      if (!sameSession(owner, epoch)) return false;
      const snapshot = await db.fetchRecordSnapshot(owner);
      if (!publishSnapshot(owner, epoch, snapshot)) return false;
      pendingIntents.current.delete(key);
      publishUnsettled();
      // A replay acknowledges the original commit, not a promise that no one
      // changed/reset that day afterwards. Never resurrect its old snapshot.
      if ((intent.kind === 'save' && (snapshot.records[intent.date!]?.version !== String(receipt.version) || snapshot.generation !== receipt.generation)) ||
          (intent.kind === 'reset' && snapshot.generation !== receipt.generation)) {
        options?.onChangedAfterCommit?.();
        reportRecordFailure(key, { kind: 'conflict', message: 'El guardado anterior se confirmó, pero los registros cambiaron después. Revisá los datos actualizados antes de continuar.' }, options);
        return false;
      }
      if (intent.kind === 'save' && snapshot.generation) options?.onConfirmed?.(snapshot.records[intent.date!], snapshot.generation);
      return true;
    } catch (error) {
      if (!sameSession(owner, epoch)) return false;
      const failure = error as { kind?: db.RecordFailureKind; message?: string };
      const keepIntent = acknowledged || failure.kind === 'ambiguous' || intent.mayHaveCommitted;
      if (keepIntent) {
        intent.mayHaveCommitted = true;
        options?.onUncertain?.(intent.operationId);
      }
      else pendingIntents.current.delete(key);
      publishUnsettled();
      if (failure.kind === 'conflict' || (db.intentHasMealMacros(intent) && (failure.kind === 'inactive' || failure.kind === 'invalid'))) {
        try { publishSnapshot(owner, epoch, await db.fetchRecordSnapshot(owner)); } catch { /* Keep the draft and old CAS tokens; do not guess a new baseline. */ }
      }
      reportRecordFailure(key, { kind: keepIntent ? 'ambiguous' : failure.kind ?? 'invalid',
        message: failure.message || 'No pudimos confirmar el guardado. Tu borrador se conserva.' }, options);
      return false;
    }
  };

  const updateRecord = async (dateStr: string, record: DailyRecord, options?: RecordWriteOptions) => {
    const profile = profileRef.current, owner = identity.current.userId, epoch = identity.current.epoch;
    if (!owner || epoch !== renderEpoch || user?.id !== owner || profile?.user_id !== owner || record.dateStr !== dateStr) return false;
    const key = owner + ':' + epoch;
    // Generation also protects reset and other days. Only one local intention
    // is in flight per account; other devices are checked by the server CAS.
    if (pendingRecordWrites.current.has(key)) {
      reportRecordFailure(key, { kind: 'busy', message: 'Hay un guardado en curso. Tu borrador se conserva; esperá a que termine para reintentar.' }, options);
      return false;
    }
    pendingRecordWrites.current.add(key);
    try {
      if (profile.recordProtocol !== 'atomic') {
        publishSnapshot(owner, epoch, await db.fetchRecordSnapshot(owner));
        reportRecordFailure(key, { kind: 'inactive', message: 'El guardado seguro no estaba habilitado. Revisá los datos actualizados antes de reintentar; tu formulario se conserva.' }, options);
        return false;
      }
      const candidate = db.createRecordIntent(record, profile.mealMacrosWritable === true, profile.records[dateStr]?.meals,
        profile.estimatedMacrosWritable === true);
      const pending = pendingIntents.current.get(key);
      candidate.proposalId = options?.proposalId;
      if (pending && (pending.kind !== 'save' || pending.discardRequested ||
          pending.proposalId !== candidate.proposalId || pending.fingerprint !== candidate.fingerprint ||
          pending.generation !== candidate.generation || pending.expectedVersion !== candidate.expectedVersion)) {
        // A different draft is never authorization to send the earlier request.
        // Keep both the uncertain UUID and the caller's form until explicit resolution.
        publishUnsettled();
        reportRecordFailure(key, profile.mealMacrosWritable !== true && db.intentHasMealMacros(pending)
          ? { kind: 'inactive', message: db.mealMacrosUnavailableMessage }
          : { kind: 'busy', message: pending.proposalId
            ? 'Revisá el guardado pendiente en el Coach antes de guardar este cambio. Tu borrador se conserva.'
            : 'Verificá el guardado pendiente antes de guardar este cambio. Tu borrador se conserva.' }, options);
        return false;
      }
      const intent = pending ?? candidate;
      pendingIntents.current.set(key, intent);
      publishUnsettled();
      return await persistIntent(owner, epoch, key, intent, options);
    } catch (error) {
      if (sameSession(owner, epoch)) reportRecordFailure(key, { kind: error instanceof db.RecordPersistenceError ? error.kind : 'invalid',
        message: (error as Error).message || 'No pudimos preparar el guardado. Tu borrador se conserva.' }, options);
      return false;
    } finally { pendingRecordWrites.current.delete(key); }
  };

  const resetData = async () => {
    const owner = identity.current.userId, epoch = identity.current.epoch, profile = profileRef.current;
    if (!owner || epoch !== renderEpoch || user?.id !== owner || profile?.user_id !== owner) throw new Error('No hay una sesión activa');
    const key = owner + ':' + epoch;
    if (pendingRecordWrites.current.has(key)) throw new Error('Hay un guardado en curso. Esperá antes de reiniciar los registros.');
    pendingRecordWrites.current.add(key);
    try {
      if (profile.recordProtocol !== 'atomic') {
        publishSnapshot(owner, epoch, await db.fetchRecordSnapshot(owner));
        throw new Error('El guardado seguro no estaba habilitado. Revisá los datos actualizados antes de confirmar el reinicio.');
      }
      const pending = pendingIntents.current.get(key);
      if (pending && (pending.kind !== 'reset' || pending.discardRequested || pending.generation !== profile.recordGeneration)) {
        publishUnsettled();
        throw new Error('Revisá el guardado anterior antes de confirmar el reinicio.');
      }
      const intent = pending ?? db.createResetIntent(profile.recordGeneration);
      pendingIntents.current.set(key, intent);
      publishUnsettled();
      if (!await persistIntent(owner, epoch, key, intent, { feedback: 'contextual' })) throw new Error('No se confirmó el reinicio. Revisá los registros antes de reintentar.');
    } finally { pendingRecordWrites.current.delete(key); }
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  // UI subscriptions can unmount while the account's draft and writer stay alive.
  // Bind callbacks after render; only Auth identity changes clear the owner epoch.
  useEffect(() => {
    coachConversations.configure(() => profileRef.current);
    habitDrafts.configure(day => {
      const profile = profileRef.current;
      return { ...(profile?.records[day] ?? { dateStr: day, date: new Date(day + 'T12:00:00'), meals: [], workouts: [], steps: 0, water: 0, version: null }),
        generation: profile?.recordGeneration };
    }, updateRecord);
  });
  useEffect(() => {
    if (userId && activeProfile?.user_id === userId) habitDrafts.connect();
    else habitDrafts.dispose();
  }, [habitDrafts, userId, activeProfile?.user_id]);
  useEffect(() => () => habitDrafts.dispose(), [habitDrafts]);

  // Wait for the committed onboarding profile. A legacy account needs no ONB.1 ticket.
  const preferenceOwner = targetOwner && targetOwner === userId && activeProfile.onboarding_completed
    ? targetOwner : '';
  const preferences = usePreferences(preferenceOwner, db.requestPreferences);

  return {
    preferences,
    user,
    activeProfile,
    avatarRevision,
    loading,
    updateProfile,
    saveTargets,
    updateAvatarPath,
    completeOnboarding,
    registration: registration?.owner === userId ? registration : null,
    prepareRegisteredProfile,
    finishRegistration,
    updateRecord,
    habitDrafts,
    unsettledDates,
    resolveRecord,
    recovery,
    hideRecovery: () => setRecovery(null),
    coachConversations,
    resetData,
    signOut
  };
};

// One owner for Auth, profile and records. Calling useAppStore from another
// screen subscribes to this state rather than creating another local copy.
const AppStoreContext = createContext<ReturnType<typeof useAppStoreState> | null>(null);

export const AppStoreProvider = ({ children }: { children: ReactNode }) =>
  createElement(AppStoreContext.Provider, { value: useAppStoreState() }, children);

export const useAppStore = () => {
  const store = useContext(AppStoreContext);
  if (!store) throw new Error('useAppStore debe usarse dentro de AppStoreProvider');
  return store;
};
