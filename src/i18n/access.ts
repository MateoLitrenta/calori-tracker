import type { Catalog } from './language.ts';

interface AccessMessages {
  confirmationFailed: string;
  login: { title: string; description: string; action: string };
  register: { title: string; description: string; action: string };
  betaConfirmation: { tab: string; title: string; description: string; action: string; confirmation: string; expired: string };
  back: string;
  close: string;
  email: { label: string; placeholder: string };
  password: { label: string; currentPlaceholder: string; newPlaceholder: string };
  registrationConfirmation: { title: string; description: string; action: string };
  recovery: { trigger: string; title: string; description: string; action: string; back: string; confirmation: string };
  pending: string;
  errors: {
    fallback: string;
    emailRequired: string;
    emailInvalid: string;
    passwordRequired: string;
    passwordTooShort: string;
    invalidCredentials: string;
    emailNotConfirmed: string;
    weakPassword: string;
    retryLater: string;
    signupsDisabled: string;
    recoveryFailed: string;
  };
  status: { loggedIn: string; signedUp: string };
  signOut: {
    action: string;
    buttonPending: string;
    pending: string;
    success: string;
    title: string;
    description: string;
    draftWarning: string;
    cancel: string;
    error: string;
  };
}

export const access = {
  es: {
    confirmationFailed: 'No pudimos abrir el enlace. Si ya confirmaste tu correo, iniciá sesión con tu contraseña.',
    login: { title: 'Volvé a Calori.', description: 'Tu día, tus hábitos y tu Coach te esperan.', action: 'Iniciar sesión' },
    register: { title: 'Menos esfuerzo. Más contexto.', description: 'Creá tu cuenta. Después, te conocemos un poco mejor.', action: 'Crear cuenta' },
    betaConfirmation: {
      tab: 'Confirmar correo', title: 'Confirmá tu correo',
      description: 'Prepará tu buzón antes de pedir el correo. Abrí el enlace en este teléfono dentro de los 5 minutos de solicitarlo.',
      action: 'Reenviar confirmación',
      confirmation: 'Si tu cuenta Beta está pendiente de confirmación, te llegará un correo. Abrí el enlace en este teléfono antes de que pasen 5 minutos desde la solicitud.',
      expired: 'Venció el plazo para iniciar sesión con el enlace. Si ya confirmaste tu correo, iniciá sesión con tu contraseña.',
    },
    back: 'Volver a Calori',
    close: 'Cerrar',
    email: { label: 'Email', placeholder: 'tu@email.com' },
    password: { label: 'Contraseña', currentPlaceholder: 'Tu contraseña', newPlaceholder: 'Al menos 6 caracteres' },
    registrationConfirmation: {
      title: 'Revisá tu email',
      description: 'Si el registro está disponible para esta dirección, recibirás un enlace de confirmación. Después podés iniciar sesión para completar tu perfil.',
      action: 'Ir a iniciar sesión',
    },
    recovery: {
      trigger: '¿Olvidaste tu contraseña?', title: 'Recuperá tu contraseña',
      description: 'Ingresá el email de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.',
      action: 'Enviar enlace', back: 'Volver a iniciar sesión',
      confirmation: 'Si hay una cuenta asociada a ese email, recibirás un enlace para cambiar tu contraseña.',
    },
    pending: 'Un momento…',
    errors: {
      fallback: 'No pudimos completar el acceso. Intentá de nuevo.',
      emailRequired: 'Ingresá tu email.',
      emailInvalid: 'Ingresá un email válido.',
      passwordRequired: 'Ingresá tu contraseña.',
      passwordTooShort: 'Ingresá al menos 6 caracteres.',
      invalidCredentials: 'Credenciales inválidas',
      emailNotConfirmed: 'Confirmá tu email antes de iniciar sesión.',
      weakPassword: 'Elegí una contraseña más segura.',
      retryLater: 'Esperá un momento antes de intentar de nuevo.',
      signupsDisabled: 'La creación de cuentas no está disponible en este momento.',
      recoveryFailed: 'No pudimos procesar la solicitud. Intentá de nuevo.',
    },
    status: { loggedIn: 'Sesión iniciada', signedUp: '¡Bienvenido a Calori!' },
    signOut: {
      action: 'Cerrar sesión', buttonPending: 'Cerrando…', pending: 'Cerrando sesión…', success: 'Sesión cerrada',
      title: '¿Cerrar sesión?', description: 'Podrás volver a iniciar sesión cuando quieras. Tus registros guardados se conservarán.',
      draftWarning: 'Se perderán los cambios sin guardar.', cancel: 'Cancelar', error: 'No pudimos cerrar la sesión. Intentá nuevamente.',
    },
  },
  en: {
    confirmationFailed: 'We couldn’t open the link. If you already confirmed your email, log in with your password.',
    login: { title: 'Welcome back to Calori.', description: 'Your day, your habits, and your Coach are waiting.', action: 'Log in' },
    register: { title: 'Less effort. More context.', description: 'Create your account and tell us a little about yourself.', action: 'Create account' },
    betaConfirmation: {
      tab: 'Confirm email', title: 'Confirm your email',
      description: 'Have your inbox ready before requesting the email. Open the link on this phone within 5 minutes of requesting it.',
      action: 'Resend confirmation',
      confirmation: 'If your Beta account is awaiting confirmation, you’ll get an email. Open the link on this phone within 5 minutes of requesting it.',
      expired: 'The time to sign in with this link has expired. If you already confirmed your email, log in with your password.',
    },
    back: 'Back to Calori',
    close: 'Close',
    email: { label: 'Email', placeholder: 'you@example.com' },
    password: { label: 'Password', currentPlaceholder: 'Your password', newPlaceholder: 'At least 6 characters' },
    registrationConfirmation: {
      title: 'Check your email',
      description: 'If sign-up is available for this address, you’ll receive a confirmation link. You can then log in to set up your profile.',
      action: 'Go to log in',
    },
    recovery: {
      trigger: 'Forgot your password?', title: 'Reset your password',
      description: 'Enter the email address for your account and we’ll send you a link to choose a new password.',
      action: 'Send reset link', back: 'Back to log in',
      confirmation: 'If there’s an account associated with that email address, you’ll receive a link to reset your password.',
    },
    pending: 'One moment…',
    errors: {
      fallback: 'We couldn’t complete your request. Try again.',
      emailRequired: 'Enter your email address.',
      emailInvalid: 'Enter a valid email address.',
      passwordRequired: 'Enter your password.',
      passwordTooShort: 'Enter at least 6 characters.',
      invalidCredentials: 'Your email or password is incorrect.',
      emailNotConfirmed: 'Confirm your email address before logging in.',
      weakPassword: 'Choose a stronger password.',
      retryLater: 'Wait a moment before trying again.',
      signupsDisabled: 'Account registration is currently unavailable.',
      recoveryFailed: 'We couldn’t process your request. Try again.',
    },
    status: { loggedIn: 'You’re logged in', signedUp: 'Welcome to Calori!' },
    signOut: {
      action: 'Sign out', buttonPending: 'Signing out…', pending: 'Signing out…', success: 'Signed out',
      title: 'Sign out?', description: 'You can log back in anytime. Your saved records will be kept.',
      draftWarning: 'Unsaved changes will be lost.', cancel: 'Cancel', error: 'We couldn’t sign you out. Try again.',
    },
  },
} as const satisfies Catalog<AccessMessages>;

export type AccessError = keyof AccessMessages['errors'];

const authErrorCodes: Readonly<Record<string, AccessError>> = {
  invalid_credentials: 'invalidCredentials',
  email_not_confirmed: 'emailNotConfirmed',
  email_address_invalid: 'emailInvalid',
  weak_password: 'weakPassword',
  over_email_send_rate_limit: 'retryLater',
  over_request_rate_limit: 'retryLater',
  signup_disabled: 'signupsDisabled',
};

export function accessError(error: unknown): AccessError {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
      && Object.hasOwn(authErrorCodes, error.code)) {
    return authErrorCodes[error.code];
  }
  if (error instanceof Error && /^(?:invalid login credentials|credenciales inválidas)$/i.test(error.message)) {
    return 'invalidCredentials';
  }
  return 'fallback';
}
