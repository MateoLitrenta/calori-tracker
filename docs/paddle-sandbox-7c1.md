# Paddle Sandbox · Etapa 7C.1

La aplicación abre un checkout de prueba para una única línea recurrente. Calori verifica el precio y la identidad autenticada, guarda la relación y solicita que Paddle marque la transacción como facturada para bloquear los ítems antes de abrirla. La interfaz vuelve a consultar el estado después del checkout. El permiso cambia cuando el servidor confirma el cobro y aplica el período facturado en el catálogo de 7A. Preview y Production tienen las ventas deshabilitadas. [Checkout basado en una transacción](https://developer.paddle.com/build/transactions/pass-transaction-checkout/) · [Sandbox oficial](https://developer.paddle.com/sdks/sandbox/)

Las cifras y referencias v1 de esta guía describen el ensayo original. Para instalar los cuatro precios nuevos del laboratorio y conservar los vínculos históricos, consultá la versión aprobada. [Catálogo Sandbox de la etapa 3](suscripciones-landing.md#precios-y-asociaciones-de-paddle-sandbox)

La [guía 7C.3A](paddle-reconciliation-report-7c3a.md) describe el informe de diferencias de solo lectura. La recuperación por evento conserva su procedimiento y su autorización independiente.

## 1. Preparar Paddle

1. Creá una cuenta dedicada de Paddle Sandbox. En **Catalog → Products**, creá `Calori Pro` y `Calori Ultra`. Anotá los identificadores de ambos productos.
2. Creá dos precios recurrentes por producto, con frecuencia 1, cantidad mínima 1 y máxima 1. Los precios de Pro son USD 3.99 por mes y USD 16.99 por año. Los de Ultra son USD 5.99 y USD 22.99. El período anual se cobra completo. Usá el precio base, sin período de prueba, promociones ni precios regionales. Paddle muestra los impuestos que correspondan según su configuración y la dirección de prueba. Anotá los cuatro identificadores de precio. [Productos y precios](https://developer.paddle.com/build/products/create-products-prices/)
3. En **Checkout → Checkout settings**, configurá el enlace de pago predeterminado para el laboratorio, por ejemplo `https://localhost`. Calori abre el overlay con el identificador de transacción. Dejá deshabilitados los cambios de plan del portal y los correos de recuperación de carritos para el ensayo. [Configuración del enlace predeterminado](https://developer.paddle.com/errors/transactions/transaction_default_checkout_url_not_set/) · [Cambios del portal](https://developer.paddle.com/build/subscriptions/customer-portal-upgrades-downgrades/)
4. En **My account → Settings → Authentication**, generá una API key de Sandbox con vencimiento breve y permisos `customer.write`, `address.write`, `price.read`, `transaction.write`, `subscription.read`, `adjustment.read` y `customer_portal_session.write`. Creá aparte un client-side token de Sandbox, con prefijo `test_`. La key privada sólo se usa en el servidor. [Permisos de Paddle](https://developer.paddle.com/api-reference/about/permissions/) · [Portal del cliente](https://developer.paddle.com/build/customers/integrate-customer-portal/)
5. Creá un destino **URL** para tráfico **Platform only** en **Events → Notifications** recién cuando exista una URL de prueba aprobada. Seleccioná `transaction.completed`, `transaction.paid`, `transaction.payment_failed`, `transaction.past_due`, `transaction.canceled`, `subscription.created`, `subscription.activated`, `subscription.updated`, `subscription.past_due`, `subscription.paused`, `subscription.resumed`, `subscription.canceled`, `adjustment.created` y `adjustment.updated`. Guardá el secreto de ese destino de Sandbox fuera del checkout Git. Si se expuso la firma de un destino, dejá ese destino inactivo y creá otro con su propia firma. [Destinos](https://developer.paddle.com/webhooks/about/notification-destinations/) · [Verificación de firma](https://developer.paddle.com/webhooks/about/signature-verification/)

### Propuesta para recibir notificaciones

Para el reenvío HTTPS temporal, ejecutá `node scripts/staging/paddle-webhook-gateway.mjs` en una terminal aparte. Escucha en `127.0.0.1:4231` y reenvía al lanzador de Calori en `127.0.0.1:4230` exclusivamente `POST /api/commercial/paddle/webhook`. Conserva el cuerpo original y `Paddle-Signature`, limita el tamaño a 128 KiB y la frecuencia, y devuelve respuestas genéricas. Comprobá que el gateway rechaza el frontend, Auth y PostgREST con 404, otros métodos para el webhook con 405 y las firmas inválidas con 401. Después iniciá el Quick Tunnel sólo hacia `http://127.0.0.1:4231` y repetí las comprobaciones por HTTPS. [Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

## 2. Encender el laboratorio aislado

Usá Node.js 24.4.1 o compatible, Docker, Supabase CLI y `psql`. Creá el proyecto local de Supabase en un directorio privado y vacío, separado del checkout. Ejecutá `supabase init` y `supabase start` allí. Identificá en `supabase status` el API local en el puerto 54321, PostgreSQL local en 54322 y las claves locales. Ajustá la configuración del stack vacío si los puertos no coinciden. El stack debe iniciar sin migraciones de Calori y sin importar datos. [Supabase CLI](https://supabase.com/docs/reference/cli/introduction)

Desde el checkout del candidato, aplicá SQL al stack desechable. El acceso de `psql` debe resolverse por configuración local o entrada interactiva.

```powershell
function Invoke-PaddleLabSql($file) {
  psql -X -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -f $file
  if ($LASTEXITCODE -ne 0) { throw "Falló la preparación SQL del laboratorio" }
}
Invoke-PaddleLabSql 'supabase/proposals/staging-v9-1/010_bootstrap.psql'
Invoke-PaddleLabSql 'supabase/proposals/security-rls-v9-1/020_upgrade.sql'
Get-ChildItem 'supabase/proposals/commercial-v7-a/*.sql' | Sort-Object Name | ForEach-Object {
  Invoke-PaddleLabSql $_.FullName
}
```

En macOS, el equivalente desde la raíz del candidato es el siguiente.

```bash
set -e
calori_lab_psql() { psql -X -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -f "$1"; }
calori_lab_psql supabase/proposals/staging-v9-1/010_bootstrap.psql
calori_lab_psql supabase/proposals/security-rls-v9-1/020_upgrade.sql
for proposal in supabase/proposals/commercial-v7-a/*.sql; do
  calori_lab_psql "$proposal"
done
```

En la base desechable retenida del ensayo anterior, verificá qué propuestas están aplicadas antes de ejecutar SQL. Con `005` aplicada, `provider_period_starts_at` en `commercial_private.paddle_subscriptions` y `superseded_at` en `commercial_private.paddle_payments` identifican `006`. La tabla `commercial_private.paddle_event_recoveries` y la función `public.recover_paddle_event(text, jsonb)` identifican `007`. Aplicá únicamente las propuestas faltantes en ese orden. Conservá la tabla de eventos y verificá que Docker publique los puertos de Supabase únicamente en `127.0.0.1` antes de habilitar el gateway.

En una sesión local de `psql`, registrá la correspondencia con los seis identificadores que anotaste. En el siguiente ejemplo, sustituí cada marcador entre ángulos por su identificador real de Sandbox. Los importes y su versión provienen de las filas referenciadas.

```sql
begin;
insert into commercial_private.paddle_prices (environment, internal_price_id, product_id, price_id) values
  ('sandbox', 'pro-month-usd-v1', '<producto-pro>', '<precio-pro-mes>'),
  ('sandbox', 'pro-year-usd-v1', '<producto-pro>', '<precio-pro-año>'),
  ('sandbox', 'ultra-month-usd-v1', '<producto-ultra>', '<precio-ultra-mes>'),
  ('sandbox', 'ultra-year-usd-v1', '<producto-ultra>', '<precio-ultra-año>');
update commercial_private.settings set enabled = true where singleton;
notify pgrst, 'reload schema';
commit;
```

Prepará el frontend con el SHA exacto que se va a ensayar. El siguiente procedimiento crea un checkout temporal y lo apunta a Supabase local.

```powershell
$env:CALORI_STAGING_PROJECT_REF = 'local'
$env:CALORI_STAGING_ALLOW_LOCAL = '1'
$env:CALORI_STAGING_ACK = 'synthetic-only:local'
$env:CALORI_STAGING_URL = 'http://127.0.0.1:54321'
$env:CALORI_STAGING_PUBLISHABLE_KEY = Read-Host 'Publishable o anon key del Supabase local'
node scripts/staging/prepare-frontend.mjs ../calori-paddle-sandbox-candidate
Set-Location ../calori-paddle-sandbox-candidate
npm.cmd ci
```

Guardá un archivo privado de variables fuera de Git o leelas con entrada oculta en una terminal local. No pongas los secretos en parámetros de comandos, catálogos, logs ni variables `VITE_*`. El client-side token se comparte con el navegador únicamente para abrir el checkout de prueba.

```dotenv
CALORI_COMMERCIAL_REQUIRE_SCHEMA=true
CALORI_PADDLE_ENVIRONMENT=sandbox
CALORI_PADDLE_LAB_ACK=synthetic-only
CALORI_PADDLE_SANDBOX_SALES=false
CALORI_PADDLE_API_KEY=
CALORI_PADDLE_CLIENT_TOKEN=
CALORI_PADDLE_WEBHOOK_SECRET=
SUPABASE_AI_SECRET_KEY=
```

`SUPABASE_AI_SECRET_KEY` lleva la clave privada del stack local. Una vez aprobado el destino y cargada la configuración, cambiá `CALORI_PADDLE_SANDBOX_SALES` a `true` sólo en el archivo privado. Arrancá `node --env-file=<ruta-privada> scripts/staging/run-paddle-sandbox.mjs` y abrí `http://127.0.0.1:4230/app`. El lanzador sólo escucha en loopback. El checkout rechaza configuraciones de Vercel, Supabase remoto, tokens de cobro real y orígenes de navegador distintos del laboratorio.

Si la firma contiene puntuación, leela como valor opaco en una shell local con `IFS= read -r -s CALORI_PADDLE_WEBHOOK_SECRET` y después exportá la variable. Pasá el valor tal como lo copia Paddle. La verificación HMAC sigue usando el secreto completo y los bytes originales del cuerpo.

## 3. Ensayo y recuperación

- Registrá cuentas dedicadas, por ejemplo `calori-staging-a@example.test` hasta `calori-staging-e@example.test`. Completá el onboarding con información sintética y hacé una prueba por combinación de precio. Paddle recibe un alias de prueba generado por el servidor y un código postal de prueba de EE. UU. Sandbox puede reenviar correos de prueba a la dirección del operador. Para los pagos usá exclusivamente las tarjetas oficiales publicadas en Sandbox, incluida la tarjeta de rechazo. [Tarjetas y correos de ensayo](https://developer.paddle.com/sdks/sandbox/#test-cards)
- Cerrá y reabrí el mismo checkout para probar abandono. Mientras exista una compra pendiente, el mismo precio se puede retomar y un precio diferente queda bloqueado. Si necesitás cambiarlo, cancelá la transacción de prueba desde el panel de Sandbox y verificá la notificación correspondiente. Ante un timeout ambiguo, contrastá la referencia y el cliente con el estado de Paddle antes de liberar la reserva. No reenvíes la creación de la transacción a ciegas.
- Verificá pago pendiente, captura y rechazo, renovación, cancelación al final del período, expiración y reembolso total. Abrí el portal desde Perfil para comprobar próxima renovación, cancelación, método de pago e historial. Compará el plan y el uso en Calori antes y después. Repetí la lectura con otra cuenta. Los cambios de plan quedan bloqueados hasta aprobar el prorrateo.
- Para la renovación adelantada, usá una compra sintética mensual nueva. En Paddle Sandbox, abrí la suscripción, elegí **Edit billing date**, indicá la hora en UTC y desactivá **Issue credit**. Anotá la cobertura original y el calendario antes y después del cambio. La captura confirmada del período actual permite sustituir la cobertura anterior del mismo vínculo y conserva los pagos históricos. Compará el acceso y el consumo después de `subscription.updated` y después de `transaction.completed`. Para verificar el flujo ordinario, confirmá que el evento de captura queda `applied` sin una fila de recuperación. [Cambiar la fecha de facturación](https://developer.paddle.com/build/subscriptions/change-billing-dates/)
- En los reembolsos, contrastá la línea de la transacción y sus ajustes aprobados con la API de Sandbox. Registrá moneda, subtotal, impuesto, total y estado. Un reembolso parcial conserva el acceso hasta que la suma de ajustes aprobados cubra el pago completo. Para el ensayo `full`, creá una clave temporal Sandbox con sólo `adjustment.write` y vencimiento breve. Guardala por separado como `CALORI_PADDLE_ADJUSTMENT_KEY` y revocala al concluir. Usá una transacción reciente de una cuenta sintética, completada y aún sin ajustes. [Importes y ajustes](https://developer.paddle.com/build/transactions/create-transaction-adjustments/) · [Crear un ajuste](https://developer.paddle.com/api-reference/adjustments/create-adjustment/)
- Un fallo temporal deja el evento pendiente en `commercial_private.paddle_events` y devuelve 503 a Paddle. Si se agotan los reintentos, reenviá la entrega desde Paddle Sandbox. Para el caso específico de una renovación o devolución que terminó `ignored`, verificá el ID exacto en la base local y usá la recuperación de abajo. La reversión de una disputa y la conciliación periódica quedan para etapas posteriores. [Reintentos de Paddle](https://developer.paddle.com/webhooks/about/respond-to-webhooks/)
- Al finalizar, desactivá en **Events → Notifications** el destino exacto del ensayo para conservar sus registros. Revocá la clave temporal en **My account → Settings → Authentication → API keys**. Confirmá los dos estados en Paddle y cerrá el Quick Tunnel y los lanzadores locales. Detené sólo el proyecto local de Supabase del ensayo, conservando sus volúmenes. Omití identificadores de sesión del portal, tokens, datos de tarjeta y cuerpos completos de la evidencia. [Destinos de notificaciones](https://developer.paddle.com/webhooks/about/notification-destinations/) · [Gestión de claves](https://developer.paddle.com/api-reference/api-keys/)

### Comandos de ensayo reproducibles

```bash
node --env-file=/ruta/privada/lab.env scripts/staging/refund-paddle-sandbox.mjs txn_… --ack-synthetic-full-refund
node --env-file=/ruta/privada/lab.env scripts/staging/recover-paddle-sandbox-event.mjs evt_… --ack-local-sandbox
node --test tests/paddle-checkout.test.mjs tests/paddle-webhooks.test.mjs tests/paddle-subscriptions-postgres.test.mjs tests/paddle-sandbox-portal-runner.test.mjs
```

El ejecutor del portal `scripts/staging/check-paddle-sandbox-portal.mjs` recibe `PLAYWRIGHT_MODULE` con la ruta al módulo instalado y `CALORI_PADDLE_ACCOUNTS_FILE` con la ruta absoluta a un JSON privado de contraseñas sintéticas. El comando acepta los argumentos `a inspect`, `a visible` o `b cancel-at-period-end`. Conservá el archivo con modo 0600 fuera de Git. Las contraseñas de ejemplo se generan para cada cuenta con `openssl rand -hex 24`.

Cada recuperación usa un `evt_…` del historial y relee la transacción o el ajuste en Paddle Sandbox. La fila original conserva su estado `ignored` y la ejecución queda en `commercial_private.paddle_event_recoveries`. Consultá el pago y la cobertura después de `applied` y volvé a ejecutar el mismo comando para comprobar `duplicate`. Conservá únicamente resultados saneados.

## 4. Evolución a 7C.2

La relación Sandbox vincula un UUID opaco estable, un propietario de Calori y una cuenta del proveedor. La etapa 7C.2 reutiliza ese UUID para asociar el `sub_` confirmado con RevenueCat, con una fila por proveedor, ambiente y suscripción. El cálculo existente de permisos y cuotas sigue en Calori. [Integración de prueba 7C.2](paddle-revenuecat-7c2.md)

## Estado del ensayo

La [evidencia de 7C.1](evidence/commercial-7c1/README.md) distingue las pruebas automatizadas, los resultados observados en Paddle Sandbox y las verificaciones pendientes. El checklist económico, la política de prorrateo y la activación comercial siguen pendientes. [Propuestas SQL](../supabase/proposals/commercial-v7-a) · [Modelo económico](monetizacion-7a.md)
