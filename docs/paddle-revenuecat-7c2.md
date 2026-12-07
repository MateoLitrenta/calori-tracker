# Paddle y RevenueCat en Sandbox · Etapa 7C.2

Calori asocia una suscripción Paddle Sandbox con RevenueCat mediante el UUID comercial de `commercial_private.paddle_accounts.app_user_id`. La cuenta y el `pri_…` salen del vínculo guardado al confirmar el pago. Calori sigue calculando permisos y cuotas desde su propio historial de coberturas. Las ventas permanecen desactivadas. La creación de las aplicaciones móviles y las compras de Apple y Google quedan para las siguientes entregas.

Las cifras y referencias v1 de esta guía describen el ensayo original. Para instalar los cuatro precios nuevos del laboratorio y conservar los vínculos históricos, consultá la versión aprobada. [Catálogo Sandbox de la etapa 3](suscripciones-landing.md#precios-y-asociaciones-de-paddle-sandbox)

## Configuración de RevenueCat

1. En un proyecto RevenueCat dedicado al ensayo, agregá **Web → Paddle**. En la misma cuenta **Paddle Sandbox** que emitió la suscripción, creá una clave dedicada a RevenueCat en **My account → Settings → Authentication**. En RevenueCat, pegala en **Set secret** y elegí **Connect to Paddle**. RevenueCat documenta configurar esta clave sin vencimiento. Conservá la clave habitual de Calori en su entorno privado. [Conexión y permisos de Paddle](https://www.revenuecat.com/docs/web/integrations/paddle#add-a-new-api-key-and-define-permissions)

   | Acceso de la clave dedicada | Permisos |
   | --- | --- |
   | Lectura | Addresses, Adjustments, Businesses, Customers, Discounts, Notifications, Payment methods, Prices, Products y Subscriptions |
   | Lectura y escritura | Client-side tokens, Notification settings y Transactions |
   | Escritura | Customer portal sessions |

2. En **Web → Paddle → Purchase tracking**, elegí **Manual** para que el registro inicial use la identidad que envía Calori. En **Project settings → General**, activá **Use a different behavior for sandbox** y configurá **Keep with original App User ID** para Sandbox. Los cambios posteriores que RevenueCat reciba de Paddle sólo actualizan sus propios registros. [Notificaciones de Paddle](https://www.revenuecat.com/docs/platform-resources/server-notifications/paddle-server-notifications) · [Política de restauración](https://www.revenuecat.com/docs/projects/restore-behavior)
3. Importá los cuatro precios Sandbox vinculados en `commercial_private.paddle_prices`. RevenueCat importa cada `pri_…` como un producto. Calori sigue usando sus identificadores internos y sus propias cuotas.

   | Precio interno | Base en USD |
   | --- | ---: |
   | `pro-month-usd-v1` | 3,99 |
   | `pro-year-usd-v1` | 16,99 |
   | `ultra-month-usd-v1` | 5,99 |
   | `ultra-year-usd-v1` | 22,99 |

   [Importación de precios Paddle](https://www.revenuecat.com/docs/web/integrations/paddle#import-paddle-products-to-revenuecat)

4. En **Project Settings → API keys → App-specific keys**, copiá la clave pública SDK de la app Paddle **de RevenueCat**. Guardala en un archivo privado o ingresala en la Terminal sin eco. La clave SDK identifica el proveedor de prueba por su configuración en RevenueCat. El prefijo `pdl_` por sí solo no distingue el ambiente. El ejecutor rechaza las claves privadas de Paddle y las firmas de webhook `pdl_ntfset_` antes de reclamar un trabajo. [Ubicación de la clave SDK](https://www.revenuecat.com/docs/projects/authentication#finding-api-keys) · [API de asociación manual](https://www.revenuecat.com/docs/web/integrations/paddle#manual-purchase-tracking-optional-advanced)

## Ejecutar en la copia local del laboratorio

Prepará el checkout aislado y apuntalo al Supabase local tal como indica la [guía 7C.1](paddle-sandbox-7c1.md#2-encender-el-laboratorio-aislado). En una copia del respaldo con las propuestas `001` a `007`, aplicá `008_revenuecat_paddle.sql` una vez. Conservá el historial original. La propuesta prepara los pendientes existentes y cada consulta del ejecutor descubre nuevas suscripciones confirmadas.

```bash
psql -X -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -f supabase/proposals/commercial-v7-a/008_revenuecat_paddle.sql
```

El archivo privado pasado a Node usa estas variables. Cargá `SUPABASE_AI_SECRET_KEY` con la clave de servicio **local** y `CALORI_REVENUECAT_PADDLE_SDK_KEY` con la clave pública SDK de la configuración Paddle de RevenueCat dedicada a Sandbox.

```dotenv
CALORI_COMMERCIAL_REQUIRE_SCHEMA=true
CALORI_PADDLE_ENVIRONMENT=sandbox
CALORI_PADDLE_LAB_ACK=synthetic-only
CALORI_PADDLE_SANDBOX_SALES=false
CALORI_REVENUECAT_PADDLE_SANDBOX_ACK=synthetic-only
CALORI_REVENUECAT_PADDLE_SDK_KEY=
SUPABASE_AI_SECRET_KEY=
```

Para verificar una suscripción ya registrada, indicá su `sub_…`. El ejecutor resuelve el propietario y el precio en la base local. Si omitís el identificador, procesa hasta 20 trabajos disponibles. `--watch` consulta cada 30 segundos, procesa los nuevos pendientes y retoma los trabajos cuando vence su espera.

```bash
node --env-file=/ruta/privada/lab.env scripts/staging/sync-revenuecat-paddle.mjs --ack-local-sandbox sub_…
node --env-file=/ruta/privada/lab.env scripts/staging/sync-revenuecat-paddle.mjs --ack-local-sandbox --watch
```

El ejecutor envía el par `app_user_id` y `fetch_token` a `POST /v1/receipts` y valida la identidad, el precio, la tienda Paddle y la marca Sandbox del Customer Info. La propuesta mantiene una sola fila por proveedor, ambiente y suscripción. Una reserva vence a los 60 segundos. Una respuesta perdida se reintenta con el mismo par. La espera entre fallos empieza en un minuto y crece hasta una hora. Los errores se guardan por categoría. El proceso lee la respuesta en memoria y sólo registra el resultado saneado. [Contrato de `/receipts`](https://www.revenuecat.com/docs/api-v1/transactions) · [Modelo Customer Info](https://www.revenuecat.com/docs/api-v1/customer-info-model)

Para la comprobación externa, consultá el UUID comercial en una sesión privada de `psql` local. Abrí ese cliente en el Dashboard del proyecto de ensayo y verificá la compra Paddle Sandbox, su precio y su vínculo con la cuenta. Repetí el comando local y comprobá que el contador de intentos y la fecha de sincronización se conserven. Usá el Dashboard para comprobar la cuenta de control. El GET de Customer Info v1 puede crear el cliente consultado. [API de clientes](https://www.revenuecat.com/docs/api-v1/customers)

```sql
select app_user_id, attempt_count, synced_at, last_error
from commercial_private.revenuecat_paddle_sync
where provider = 'paddle' and environment = 'sandbox' and subscription_id = '<suscripción confirmada>';
```

## Evidencia de 7C.2

La asociación real se ejecutó el 5 de diciembre de 2026 sobre el código de `3715a5d029391f66bd32b441b71bd5373b142aa2`, con una copia local de las filas comerciales y de las cuentas sintéticas del respaldo 7C.1. La copia ejecutó la propuesta `008`, sus RPC y el mismo worker del ejecutor de staging. La petición salió al proyecto de ensayo de RevenueCat. Se reutilizó la suscripción existente de G.

| Comprobación | Resultado |
| --- | --- |
| Paddle Sandbox real | La compra original de G está `completed` y su pago está capturado. El período activo vence el 5 de enero de 2027 a las 15:47, hora de Buenos Aires. |
| Configuración real en RevenueCat | **Calori Paddle Sandbox** en modo **Manual**. Se importaron los cuatro precios activos y sus identificadores coinciden con los del respaldo comercial de Calori. La restauración de Sandbox quedó en **Keep with original App User ID**. |
| RevenueCat Sandbox real | `POST /v1/receipts` devolvió HTTP 200 y el worker registró `synced`. El `original_app_user_id`, el precio Pro mensual, la tienda `paddle` y `is_sandbox: true` coincidieron con el trabajo. El perfil de G en el panel **Sandbox data** mostró el mismo UUID comercial y los dos pagos históricos del mismo producto, de USD 4,34 cada uno con impuestos. El alta figura el 5 de diciembre a las 15:08 y la renovación a las 15:47, hora de Buenos Aires. RevenueCat aceptó el alias existente. |
| Repetición tras la asociación real | La cola devolvió `empty` con cero peticiones adicionales. Conservó una fila, un intento y el `synced_at` del primer intento. El panel mostró la suscripción original y su renovación histórica. |
| Acceso y cuotas en la copia local antes y después | G conservó Pro activo, la misma vigencia, sus dos pagos históricos y el consumo diario y mensual `1 → 1`. F conservó Free y su compra reembolsada quedó sin trabajo elegible. La cuenta de control E conservó Free, sin pagos, y sus consumos diarios y mensuales se mantuvieron en `0 → 0`. |
| PostgreSQL local y HTTP simulado | Se comprobó el reintento sobre el mismo vínculo después de un fallo temporal, el registro de éxito y la deduplicación posterior. |
| Pruebas automatizadas con datos sintéticos | Cubren otra cuenta, producción frente a Sandbox, acceso exclusivo del servicio, leases vencidos, backfill, cuotas y cobertura, respuestas de proveedor inválidas y reintentos del mismo vínculo. |
| Rechazo de secretos de webhook | Con un valor `pdl_ntfset_` ficticio, el validador rechazó la configuración y el ejecutor registró cero llamadas RPC y cero peticiones HTTP inyectadas. |
