# 7C.3D.1 · Cotización de cambios de suscripción

Mi suscripción conserva el comparador, el selector mensual/anual, la oferta vigente del catálogo y el resumen de uso. En el laboratorio de cotizaciones, **Comparar planes y cotizar** abre la revisión monetaria. La confirmación aparece deshabilitada en español e inglés.

El modo de [ejecución simulada 7C.3D.2](paddle-upgrade-settlement-7c3d2.md) habilita la confirmación explícita para un upgrade Pro → Ultra en el mismo intervalo.

La [propuesta 015 de 7C.3D.3](paddle-billing-cycle-7c3d3.md) agrega al contrato el ciclo de facturación, la cobertura efectiva y el precio histórico. La revisión muestra ambos períodos cuando difieren después de un upgrade.

La Fase 2B documenta las diferencias del preview mensual observado en Sandbox y las regresiones locales para validar su identidad e importes. [Compatibilidad, evidencia y próximas autorizaciones](paddle-preview-compat-7c3-fase2b.md)

## Política que aplica la cotización

| Transición | Momento previsto | Tratamiento del importe |
| --- | --- | --- |
| Gratis → Pro o Ultra | Después de la liquidación confirmada | Se muestra el precio de catálogo seleccionado. El importe final de compra se verifica en el flujo de contratación. |
| Pro mensual → Ultra mensual o Pro anual → Ultra anual | Inmediato tras la liquidación confirmada | El preview toma el crédito restante del período original, el cargo proporcional del nuevo plan, los impuestos y el saldo a pagar. Conserva el vencimiento original. |
| Ultra → Pro en el mismo período | Al renovar | Proyección de Calori. Precio de catálogo visible; cargo final y fecha sujetos a verificación. |
| Mensual ↔ anual en el mismo plan | Al renovar | Proyección de Calori, conservando la cobertura pagada. |
| Cambio simultáneo de plan y período | Al renovar | Proyección de Calori. No se trata como upgrade inmediato. |
| Pro o Ultra → Gratis | Al finalizar el período pagado | Proyección de baja al vencimiento, sin un nuevo cobro previsto. |

Los precios de referencia GLOBAL USD provienen de 009. Pro cuesta USD 4,99 al mes o USD 35,93 al año, y Ultra USD 9,99 al mes o USD 71,93 al año. Una suscripción original Pro mensual v1 conserva USD 3,99 como precio contratado. El ejemplo sintético con 17 de 31 días pendientes devuelve USD 2,41 de crédito por tiempo, USD 6,03 de cargo proporcional, USD 0,25 de crédito previo, USD 0,31 de impuesto neto incluido y USD 3,37 a pagar hoy. El siguiente cargo sintético es USD 10,99 con impuestos. En un downgrade de Ultra anual a Pro anual, USD 35,93 es el precio de catálogo y el próximo importe queda pendiente de verificar. [Precios aprobados](suscripciones-landing.md#precios-y-asociaciones-de-paddle-sandbox)

## Contrato autenticado

`POST /api/commercial/quote?lang=es|en` recibe sólo `{plan:'pro'|'ultra', interval:'month'|'year'}` o `{plan:'free', interval:null}`. Exige el origen del laboratorio y resuelve el titular desde la sesión. La [propuesta 013](../supabase/proposals/commercial-v7-a/013_paddle_quote_context.sql) verifica el usuario sintético, la cobertura pagada, la vinculación con Paddle Sandbox, el precio histórico y la oferta de destino. El servidor reutiliza el estado comercial y el consumo existentes.

| Campo | Significado |
| --- | --- |
| `status`, `source`, `transition` | `preview / paddle_simulated`, `projection / policy` o `unavailable` con motivo. El contrato reserva `paddle_preview` para el proveedor real posterior; la ruta actual exige el simulador. |
| `current`, `target` | Plan, período, precio versionado y beneficios y límites vigentes o proyectados. |
| `money`, `currency` | USD en centavos enteros. Crédito del período, cargo proporcional, impuesto neto incluido en el total, crédito previo, saldo de hoy y próximo cargo. `null` indica un dato pendiente o inaplicable según la transición. |
| `effectiveAt`, `renewsAt`, `expiresAt` | Fechas ISO. En una proyección, se toma el vencimiento pagado como referencia de política. Caduca a los dos minutos o al vencer el período, lo que ocurra primero. |
| `quota` | Consumo existente, límite actual, límite proyectado y saldo proyectado sin reiniciar consumo. |
| `quoteToken` | Firma HMAC opaca para el preview. Permite comparar una cotización vigente con otra obtenida tras releer sus condiciones. Cubre titular, vínculo, versiones, períodos, fuente e importes. Las proyecciones no emiten token. |

La firma de simulación se genera en memoria por proceso y cambia al reiniciar. El token no transmite los identificadores externos de Paddle ni autoriza una operación. Antes de una confirmación futura se requiere regenerar la cotización, revalidar el titular y comprobar la vigencia y la equivalencia monetaria. Si los términos cambian se debe mostrar la nueva cotización.

## Ejecución y comprobación local

1. En una copia descartable del laboratorio, verificá en `psql -X` que la conexión sea local y que estén instaladas las propuestas 001–012. Aplicá 013 únicamente en esa copia mediante `psql -X -v ON_ERROR_STOP=1 -f supabase/proposals/commercial-v7-a/013_paddle_quote_context.sql`.
2. Usá el checkout del laboratorio con la API y Auth de Supabase por loopback (`54321` o `56321` según la vinculación existente). En un archivo de entorno privado fuera del repo configurá `CALORI_COMMERCIAL_REQUIRE_SCHEMA=true`, `CALORI_PADDLE_ENVIRONMENT=sandbox`, `CALORI_PADDLE_LAB_ACK=synthetic-only`, `CALORI_PADDLE_SANDBOX_SALES=false`, `CALORI_PADDLE_QUOTE_MODE=simulated` y la clave del servidor del Supabase local. Para el laboratorio separado fijá además `CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL=http://127.0.0.1:56321`.
3. Ejecutá `node --env-file=<archivo-privado> scripts/staging/run-paddle-sandbox.mjs`. En este modo el lanzador sólo publica estado y cotización en `127.0.0.1:4230`. El proveedor simulado funciona en memoria y no necesita una clave Paddle.
4. Ejecutá las regresiones de API, contexto, núcleo y UI. Los ensayos SQL comparan instantáneas antes y después de operaciones de solo lectura, incluidos pagos, coberturas, eventos, catálogo y cuotas. El [ensayo de navegador](../scripts/staging/check-paddle-quote-ui.mjs) usa una interfaz compilada en loopback, intercepta Auth y Supabase y pasa la cotización al mismo servicio simulado. Con `PLAYWRIGHT_MODULE` y `CALORI_PADDLE_QUOTE_EVIDENCE` configurados, guarda las capturas de Chrome. [Capturas de escritorio y móvil](evidence/commercial-7c3d1)

## Validación posterior en Paddle Sandbox real

La autorización de la retoma histórica 7C.3B no incluye estas cotizaciones. Definí por separado las cuentas sintéticas, el período de trabajo y el uso de una clave Sandbox de corta vigencia con `subscription.read`. Con esa autorización, verificá en privado las suscripciones y precios desde la copia retenida.

Para cada upgrade mensual y anual, compará `GET /subscriptions/{id}` antes y después de `PATCH /subscriptions/{id}/preview`, fijando `items` a la única oferta de destino, `quantity: 1`, `proration_billing_mode: prorated_immediately` y `on_payment_failure: prevent_change`. El preview debe mantener la fecha de renovación del ciclo pagado. Contrastá `update_summary`, `immediate_transaction` y `next_transaction`, incluidos créditos, impuestos y montos de cada línea. Compará versión y vigencia de la suscripción y huellas del estado local. Guardá códigos, importes y totales saneados, con los IDs de la muestra en una nota privada. [Preview oficial](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/) · [Prorrateo de Paddle](https://developer.paddle.com/concepts/subscriptions/proration/)

El modo `prorated_next_billing_period` describe cuándo se cobra un prorrateo. Por sí solo es insuficiente para verificar cuándo cambian los beneficios. Mientras falte comprobar que Paddle conserva cobertura y fecha en los cambios diferidos, el cliente muestra una proyección. Los previews de suscripciones vencidas, pausadas, en mora, con múltiples líneas o importes inconsistentes quedan fuera de la cotización automática. [Actualización y suscripciones en mora](https://developer.paddle.com/api-reference/subscriptions/update-subscription/)

## Alcance de 7C.3D.2

Después de validar Paddle Sandbox, preparar una confirmación autenticada que relea la versión, los importes y la elegibilidad. Registrar una intención idempotente, preservar los períodos y el uso, aplicar el upgrade sólo con liquidación confirmada y conciliar fallos y reintentos con los webhooks existentes. Para los cambios al renovar, comprobar primero qué operación de Paddle mantiene intacta la cobertura pagada. El envío de la actualización y la habilitación comercial requieren su propia aprobación.
