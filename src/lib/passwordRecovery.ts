import type { AuthChangeEvent, Session } from '@supabase/supabase-js';

export type RecoveryAccess = { status: 'checking' | 'expired' } | { status: 'ready'; owner: string };

// Only a recovery event from the Auth SDK enables the password form. An existing
// login, an unverified fragment or a direct visit to the callback is insufficient.
export function recoveryListener(onChange: (state: RecoveryAccess) => void) {
  let owner: string | undefined;
  return (event: AuthChangeEvent, session: Session | null) => {
    if (event === 'PASSWORD_RECOVERY' && session?.user.id) {
      owner = session.user.id;
      onChange({ status: 'ready', owner });
    } else if (event === 'INITIAL_SESSION') {
      // The implicit-flow SDK queues PASSWORD_RECOVERY after initialization.
      setTimeout(() => { if (!owner) onChange({ status: 'expired' }); }, 0);
    } else if (event === 'SIGNED_OUT' || (owner && session?.user.id !== owner)) {
      owner = undefined;
      onChange({ status: 'expired' });
    }
  };
}
