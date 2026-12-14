# 7C.3D.2 · Confirmación y liquidación de upgrades simulados

El laboratorio ejecuta Pro mensual → Ultra mensual y Pro anual → Ultra anual. Mi suscripción reutiliza la revisión monetaria de 7C.3D.1. La confirmación exige una acción explícita y Ultra se muestra como activo cuando el servidor publica la cobertura nueva tras verificar el evento firmado.

## Confirmación y recuperación

- `POST /api/commercial/upgrade?lang=es|en` recibe `{plan:'ultra', interval:'month'|'year', quoteToken}` y un UUID en `Idempotency-Key`. La sesión determina el titular. El servidor rehace la cotización y compara la firma, vigencia, precio histórico, precio de destino, moneda, período y términos monetarios.
- `GET /api/commercial/upgrade?intentId=<uuid>&lang=es|en` consulta sólo la intención del titular. El navegador guarda en `sessionStorage` el UUID y el intervalo, con alcance por cuenta. Los importes y el token quedan fuera de ese almacenamiento.
- `POST /api/commercial/upgrade/reconcile?lang=es|en` recibe `{intentId}` y vuelve a entregar únicamente el evento asociado a un recibo ya persistido. Ante un timeout, consultá primero el estado. Una intención solicitada con la cotización original aún en memoria se puede reanudar explícitamente con el mismo UUID y token. Si la cotización de una solicitud sin recibo venció, una nueva aceptación puede abrir otra intención. Una respuesta ambigua con recibo permanece para revisión.

| Estado | Qué significa |
| --- | --- |
| `requested` | Cotización aceptada y guardada. Aún no hay recibo. |
| `processing` | El simulador obtuvo el bloqueo de la intención. El registro del envío y el recibo se confirman juntos en la base local. |
| `pending` | Existe un recibo simulado. Falta verificar la liquidación por webhook. Si el único resultado disponible sigue pendiente, se conserva Pro. |
| `settled` | El webhook autenticado cotejó el recibo y activó la única cobertura Ultra. |
| `failed` | Se comprobó el rechazo o la solicitud dejó de estar vigente antes del envío. Pro conserva su período pagado. |
| `review_required` | La evidencia es ambigua o dejó de coincidir. La intención bloquea un segundo envío incompatible. |

La [propuesta 014](../supabase/proposals/commercial-v7-a/014_paddle_upgrade_intents.sql) reutiliza el bloqueo por titular y el registro de eventos de Paddle. Identifica una sola intención activa por titular y una sola aceptación para la huella de la cotización. Los IDs de transacción y evento se asignan una vez. Repetir una confirmación devuelve el estado guardado y una redelivery del recibo reutiliza el ID del evento. El endpoint de consulta nunca despacha y la conciliación explícita sólo reentrega evidencia ya guardada.

La liquidación coteja identidad, captura, línea histórica de crédito por tiempo restante, línea del destino, crédito aplicado y moneda contra los importes aceptados. Un `transaction.paid` temprano no concede Ultra. Un `transaction.completed` verificado sustituye la cobertura efectiva por una que termina exactamente en el vencimiento original. El pago, precio y fechas históricos y el UUID comercial se conservan. El consumo de cuotas continúa en sus ventanas existentes. El recibo de upgrade simulado queda excluido de la selección de trabajos para RevenueCat.

## Ejecutar y revertir el laboratorio

1. Partí de una copia desechable con 001–013. Verificá loopback en `psql -X` mediante `\conninfo`, y conservá una copia previa. Aplicá 014 con `psql -X -v ON_ERROR_STOP=1 -f supabase/proposals/commercial-v7-a/014_paddle_upgrade_intents.sql`. La propuesta se instala en una transacción.
2. Configurá el [modo de cotizaciones 7C.3D.1](paddle-subscription-quotes-7c3d1.md#ejecución-y-comprobación-local) con todos los destinos de servidor en loopback. Agregá `CALORI_PADDLE_UPGRADE_MODE=simulated`. Para ensayar otros resultados, fijá `CALORI_PADDLE_UPGRADE_OUTCOME` en `settled` (predeterminado), `pending`, `failed` o `review`. El resultado queda fijado en el recibo al primer envío. El navegador carece de un parámetro para elegirlo.
3. Abrí Mi suscripción con una cuenta Pro sintética. Cotizá Ultra en el mismo intervalo. Revisá cuota, fecha de vencimiento y monto antes de confirmar en el simulador. Si se pierde la respuesta, consultá la intención. **Consultar estado** permite volver a entregar un recibo ya guardado. En la copia descartable, verificá el efecto con el estado comercial, el historial propio y los contadores de consumo.
4. Para detener el ensayo, remové el modo de upgrades del entorno privado y reiniciá el lanzador. Para descartar efectos locales, volvé a abrir otra copia desde el respaldo previo. Conservá primero la evidencia saneada. Una liquidación ya asentada se conserva como historial de ese ensayo. La retoma del laboratorio comercial histórico debe partir de su propio respaldo.

[Pruebas de navegador y capturas](evidence/commercial-7c3d2/README.md) · [Flujo de conciliación anterior](paddle-reconciliation-continuity-7c3b.md)

## Comprobaciones pendientes en Paddle Sandbox real

- Autorizá por separado una muestra de Pro mensual y Pro anual en cuentas sintéticas conocidas, con medios de prueba y destino de webhook separado. Empezá con `subscription.read` para el preview y `transaction.read` para verificar la liquidación. Reservá `subscription.write` para el ensayo de ejecución que cuente con aprobación explícita. Conservá la versión de suscripción, el vencimiento y el estado de acceso antes del ensayo. Compará las líneas, impuestos, crédito, captura y fecha del preview con la liquidación canónica. [Vista previa oficial](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/)
- Verificá qué devuelve el cambio real de suscripción con `prorated_immediately` y `on_payment_failure: prevent_change`. El contrato devuelve una suscripción actualizada. El origen `subscription_update` y la información de prorrateo se comprueban sobre la transacción canónica. La cabecera `billing_period`, las líneas negativas y la metadata de correlación del simulador requieren validación independiente. [Actualizar una suscripción](https://developer.paddle.com/api-reference/subscriptions/update-subscription/) · [Transacción completada](https://developer.paddle.com/webhooks/transactions/transaction-completed/)
- Para un timeout, retené la intención y buscá la transacción de la suscripción por identidad, origen, intervalo, línea, moneda, importe y ventana autorizada. Contrastá la lectura con el evento firmado y la versión de la suscripción. Paddle no documenta una clave de idempotencia del cliente para operaciones arbitrarias. Si aparecen varios candidatos o falta evidencia, conservá la revisión manual y evitá repetir la actualización. [SDK y reintentos](https://developer.paddle.com/sdks/libraries/) · [Orden de webhooks](https://developer.paddle.com/webhooks/about/how-webhooks-work/)
- Usá una tarjeta de prueba rechazada para comprobar la evidencia de fallo y confirmar después con lecturas canónicas que Pro, calendario y saldo siguen legítimos. Probá captura más crédito y liquidación enteramente por crédito. Verificá por separado qué ajustes y contracargos admite una transacción de upgrade. [Simulación de webhooks](https://developer.paddle.com/webhooks/simulator/)
- En RevenueCat, cotejá primero el mismo App User ID, la misma suscripción y el mapa de precios de origen y destino. La asociación local previa permanece en su sitio. Después de comprobar una liquidación real y recibir autorización, verificá qué transición confirma un solo derecho Ultra en RevenueCat sin duplicar compras. [Integración Paddle y RevenueCat](https://www.revenuecat.com/docs/web/integrations/paddle)

La etapa de downgrades y cambios de período debe comprobar qué operación del proveedor mantiene los beneficios pagados hasta el vencimiento y qué fecha e importe aplican en la renovación. El contexto 013 puede dejar sin cotizar un cambio posterior a un upgrade simulado hasta que vuelva a coincidir el inicio efectivo con el ciclo del proveedor. Para soportar ese caso, separá explícitamente el inicio de cobertura del inicio de facturación antes de habilitar cambios diferidos.
