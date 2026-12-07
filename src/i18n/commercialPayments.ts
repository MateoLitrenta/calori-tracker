import type { Catalog } from './language.ts';

const es = {
  sandbox: 'Checkout de prueba de Paddle. Usá una tarjeta de prueba.',
  planChangesDisabled: 'Los cambios de plan todavía no están disponibles.',
  openingCheckout: 'Abriendo el checkout de Paddle…',
  openingPortal: 'Abriendo el portal de Paddle…',
  received: 'Paddle recibió el pago. El plan se actualiza cuando el servidor confirma la compra.',
  refresh: 'Actualizar estado',
  manageDetails: 'El portal de prueba de Paddle permite consultar pagos y facturas, actualizar el medio de pago y gestionar o cancelar la renovación.',
  errors: {
    unavailable: 'No pudimos abrir el checkout. Volvé a intentarlo.',
    session: 'Tu sesión cambió. Volvé a iniciar sesión para continuar.',
    pending: 'Ya hay una compra pendiente. Volvé al plan y al período que elegiste para retomarla.',
    subscription: 'Ya tenés una suscripción. Revisá su estado en Perfil.',
    portal: 'No pudimos abrir el portal de Paddle. Volvé a intentarlo.',
  },
};

export const commercialPaymentsCopy = {
  es,
  en: {
    sandbox: 'Paddle test checkout. Use a test card.',
    planChangesDisabled: 'Plan changes are not available yet.',
    openingCheckout: 'Opening Paddle Checkout…',
    openingPortal: 'Opening the Paddle portal…',
    received: 'Paddle received your payment. Your plan updates when the server confirms the purchase.',
    refresh: 'Refresh status',
    manageDetails: 'The Paddle test portal lets you view payments and invoices, update your payment method, and manage or cancel renewal.',
    errors: {
      unavailable: 'We couldn’t open checkout. Try again.',
      session: 'Your session changed. Sign in again to continue.',
      pending: 'You already have a pending purchase. Select the original plan and billing period to resume it.',
      subscription: 'You already have a subscription. Check its status in Profile.',
      portal: 'We couldn’t open the Paddle portal. Try again.',
    },
  },
} satisfies Catalog<typeof es>;
