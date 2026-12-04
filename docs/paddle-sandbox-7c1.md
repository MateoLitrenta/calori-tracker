# Paddle Sandbox · Etapa 7C.1

La aplicación abre un checkout de prueba para una única línea recurrente. Calori verifica el precio y la identidad autenticada, guarda la relación y solicita que Paddle marque la transacción como facturada para bloquear los ítems antes de abrirla. La interfaz vuelve a consultar el estado después del checkout. El permiso cambia cuando el servidor confirma el cobro y aplica el período facturado en el catálogo de 7A. Preview y Production tienen las ventas deshabilitadas. [Checkout basado en una transacción](https://developer.paddle.com/build/transactions/pass-transaction-checkout/) · [Sandbox oficial](https://developer.paddle.com/sdks/sandbox/)

## 1. Preparar Paddle

1. Creá una cuenta dedicada de Paddle Sandbox. En **Catalog → Products**, creá `Calori Pro` y `Calori Ultra`. Anotá los identificadores de ambos productos.
2. Creá dos precios recurrentes por producto, con frecuencia 1, cantidad mínima 1 y máxima 1. Los precios de Pro son USD 3.99 por mes y USD 16.99 por año. Los de Ultra son USD 5.99 y USD 22.99. El período anual se cobra completo. Usá el precio base, sin período de prueba, promociones ni precios regionales. Paddle muestra los impuestos que correspondan según su configuración y la dirección de prueba. Anotá los cuatro identificadores de precio. [Productos y precios](https://developer.paddle.com/build/products/create-products-prices/)
3. En **Checkout → Checkout settings**, configurá el enlace de pago predeterminado para el laboratorio, por ejemplo `https://localhost`. Calori abre el overlay con el identificador de transacción. Dejá deshabilitados los cambios de plan del portal y los correos de recuperación de carritos para el ensayo. [Configuración del enlace predeterminado](https://developer.paddle.com/errors/transactions/transaction_default_checkout_url_not_set/) · [Cambios del portal](https://developer.paddle.com/build/subscriptions/customer-portal-upgrades-downgrades/)
4. En **Developer tools → Authentication**, generá una API key de Sandbox con vencimiento breve y permisos `customer.write`, `address.write`, `price.read`, `transaction.write`, `subscription.read`, `adjustment.read` y `customer_portal_session.write`. Creá aparte un client-side token de Sandbox, con prefijo `test_`. La key privada sólo se usa en el servidor. [Permisos de Paddle](https://developer.paddle.com/api-reference/about/permissions/) · [Portal del cliente](https://developer.paddle.com/build/customers/integrate-customer-portal/)
5. Creá un destino **URL** en **Developer tools → Notifications** recién cuando exista una URL de prueba aprobada. Seleccioná `transaction.completed`, `transaction.paid`, `transaction.payment_failed`, `transaction.past_due`, `transaction.canceled`, `subscription.created`, `subscription.activated`, `subscription.updated`, `subscription.past_due`, `subscription.paused`, `subscription.resumed`, `subscription.canceled`, `adjustment.created` y `adjustment.updated`. Guardá el secreto de ese destino de Sandbox fuera del checkout Git. [Notificaciones](https://developer.paddle.com/webhooks/overview/) · [Verificación de firma](https://developer.paddle.com/webhooks/about/signature-verification/)

### Propuesta para recibir notificaciones

La aprobación solicitada es para un reenvío HTTPS temporal y exclusivo de `POST /api/commercial/paddle/webhook` a `http://127.0.0.1:4230` en el laboratorio. El reenvío debe conservar el cuerpo original y el encabezado `Paddle-Signature`, rechazar los demás métodos y rutas, limitar el tamaño a 128 KiB, limitar la frecuencia y omitir cuerpos y credenciales de sus logs. Calori valida la firma de ese destino y el estado de los objetos Sandbox. La red de pruebas expone únicamente el webhook, sin acceso al frontend, Auth, PostgREST ni PostgreSQL. Desactivá el destino y cerrá el reenvío al terminar. La Preview de Vercel conserva su protección SSO.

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

## 3. Ensayo y recuperación

- Registrá cuentas dedicadas, por ejemplo `calori-staging-a@example.test` hasta `calori-staging-e@example.test`. Completá el onboarding con información sintética y hacé una prueba por combinación de precio. Paddle recibe un alias de prueba generado por el servidor y un código postal de prueba de EE. UU. Sandbox puede reenviar correos de prueba a la dirección del operador. Para los pagos usá exclusivamente las tarjetas oficiales publicadas en Sandbox, incluida la tarjeta de rechazo. [Tarjetas y correos de ensayo](https://developer.paddle.com/sdks/sandbox/#test-cards)
- Cerrá y reabrí el mismo checkout para probar abandono. Mientras exista una compra pendiente, el mismo precio se puede retomar y un precio diferente queda bloqueado. Si necesitás cambiarlo, cancelá la transacción de prueba desde el panel de Sandbox y verificá la notificación correspondiente. Ante un timeout ambiguo, contrastá la referencia y el cliente con el estado de Paddle antes de liberar la reserva. No reenvíes la creación de la transacción a ciegas.
- Verificá pago pendiente, captura y rechazo, renovación, cancelación al final del período, expiración y reembolso total. Abrí el portal desde Perfil para comprobar próxima renovación, cancelación, método de pago e historial. Compará el plan y el uso en Calori antes y después. Repetí la lectura con otra cuenta. Los cambios de plan quedan bloqueados hasta aprobar el prorrateo.
- Un fallo temporal deja el evento pendiente en `commercial_private.paddle_events` y devuelve 503 a Paddle. Si se agotan los reintentos automáticos, reenviá la entrega del evento desde Paddle Sandbox con una firma nueva. La reconciliación lee la transacción y sus ajustes, y cuando corresponde la suscripción, desde la API de Paddle. La ejecución Sandbox depende de esos reintentos y del reenvío del operador, por lo que falta un reconciliador periódico para un futuro despliegue comercial. Un reembolso parcial y la reversión de una disputa requieren revisión. [Reintentos y reenvíos](https://developer.paddle.com/webhooks/about/respond-to-webhooks/) · [Ciclo de suscripción](https://developer.paddle.com/build/subscriptions/provision-access-webhooks/)
- Al finalizar, detené el lanzador, apagá el destino de prueba, revocá la API key temporal y detené sólo el proyecto local de Supabase del ensayo. Conservá el identificador de evento y los resultados del ensayo si necesitás evidencia. Omití identificadores de sesión del portal, tokens, datos de tarjeta y cuerpos completos.

## 4. Evolución a 7C.2

La relación Sandbox vincula un UUID opaco estable, un propietario de Calori y una cuenta del proveedor. El identificador de aplicación se conserva cuando se renueva o vuelve a contratar. En 7C.2 se podrá asociar el `sub_` confirmado con ese identificador mediante el contrato de tracking de RevenueCat, una sola vez por suscripción y ambiente. Antes de activar tracking automático, reconciliar su catálogo y deduplicar por proveedor, ambiente y suscripción. Para las tiendas, incorporar sus compras como fuentes de evidencia dentro del mismo cálculo de permisos de Supabase. Ninguna integración adicional debe otorgar o revocar acceso en paralelo para la misma compra. [Integración oficial Paddle y RevenueCat](https://www.revenuecat.com/docs/web/integrations/paddle/#manual-purchase-tracking-optional-advanced)

## Estado del ensayo

Las pruebas del candidato utilizan notificaciones firmadas para el laboratorio y respuestas controladas que reproducen la API documentada de Paddle. No hay credenciales autorizadas configuradas ni un destino público aprobado para el ensayo. Los flujos de tarjeta y portal con Paddle Sandbox real quedan pendientes de estos dos requisitos. El checklist económico, la política de prorrateo y la activación comercial se conservan pendientes. [Propuestas SQL](../supabase/proposals/commercial-v7-a) · [Modelo económico](monetizacion-7a.md)
