import type { Catalog } from './language.ts';

interface RecoveryMessages {
  heading: string; hint: string; verifying: string; expired: string; expiredHint: string;
  password: string; confirm: string; mismatch: string; short: string; save: string; saving: string;
  failure: string; same: string; weak: string; done: string; continue: string; back: string;
}

export const recovery = {
  es: {
    heading: 'Elegí una nueva contraseña', hint: 'Usá al menos 6 caracteres.',
    verifying: 'Verificando tu enlace…', expired: 'El enlace ya no está disponible',
    expiredHint: 'Volvé a iniciar sesión y elegí «¿Olvidaste tu contraseña?» para pedir un enlace nuevo.',
    password: 'Nueva contraseña', confirm: 'Confirmá la nueva contraseña', mismatch: 'Las contraseñas no coinciden.',
    short: 'Ingresá al menos 6 caracteres.', save: 'Guardar contraseña', saving: 'Guardando…',
    failure: 'No pudimos guardar tu contraseña. Intentá de nuevo.',
    same: 'Elegí una contraseña diferente de la anterior.', weak: 'Elegí una contraseña más segura.',
    done: 'Tu contraseña está actualizada', continue: 'Continuar a Calori', back: 'Volver a iniciar sesión',
  },
  en: {
    heading: 'Choose a new password', hint: 'Use at least 6 characters.',
    verifying: 'Checking your reset link…', expired: 'This reset link is no longer available',
    expiredHint: 'Return to the login page and choose “Forgot your password?” to request a new link.',
    password: 'New password', confirm: 'Confirm new password', mismatch: 'The passwords don’t match.',
    short: 'Enter at least 6 characters.', save: 'Save password', saving: 'Saving…',
    failure: 'We couldn’t save your password. Please try again.',
    same: 'Choose a different password from your previous one.', weak: 'Choose a stronger password.',
    done: 'Your password has been updated', continue: 'Continue to Calori', back: 'Back to log in',
  },
} as const satisfies Catalog<RecoveryMessages>;
