# Cierre de conciliación comercial · Paddle Sandbox

## Incidente de la renovación del 7 de diciembre de 2026

La suscripción sintética Pro mensual empezó con un cobro de USD 4,99 más USD 0,44 de impuestos. Calori registró una sola captura y RevenueCat Sandbox vinculó el precio v2 al UUID comercial de la cuenta.

A las 17:46 de Buenos Aires, Paddle cerró una transacción `subscription_recurring` con estado `completed`. La línea tenía USD 4,99 de base y USD 0,44 de impuestos. Un crédito de USD 5,43 dejó el total y el saldo en USD 0,00. La lista de pagos capturados estaba vacía. El período era del 7 de diciembre a las 17:46 al 7 de enero a la misma hora. La lectura autenticada de Paddle Sandbox confirmó esos datos. [Significado de los totales de Paddle](https://developer.paddle.com/api-reference/transactions/get-transaction/)

El destino temporal entregó el calendario y Calori registró el `transaction.completed` firmado en su bandeja de entrada. El verificador anterior sólo admitía una captura suficiente para cubrir el importe base y esperaba crédito cero. Respondió HTTP 503 ante el cierre cubierto por crédito. Paddle agotó tres intentos y la fila permaneció pendiente. La cobertura siguió ligada a la captura inicial, con vencimiento el 7 de enero a las 17:05:10. No había una segunda captura, un asiento local de crédito ni una cobertura para el intervalo de la renovación. La notificación `transaction.paid` asociada quedó ignorada.

A las 17:47:57 se aplicó la cancelación inmediata en Paddle Sandbox. Calori volvió a Gratis y conservó el pago original. RevenueCat Sandbox mostró el precio y el usuario originales, la renovación a las 17:46 y el vencimiento por cancelación a las 17:47:57. La sincronización inicial permaneció en una sola fila. [Notificaciones de Paddle en RevenueCat](https://www.revenuecat.com/docs/platform-resources/server-notifications/paddle-server-notifications)

## Procesamiento de un período cubierto por crédito

La reconciliación distingue explícitamente una captura en efectivo de una renovación liquidada íntegramente con crédito. Para acreditar un período se comprueban el origen recurrente, el estado canónico, los importes de la línea y los impuestos, el saldo cero, la falta de capturas y la identidad del propietario, cliente, suscripción y precio. El historial conserva el cobro original y el asiento de crédito por separado. La cobertura se resuelve una sola vez por período. RevenueCat sigue usando el vínculo único de la suscripción y la identidad comercial original.

El operador recupera un evento firmado ya existente en la bandeja, relee la transacción en Sandbox y conserva una auditoría independiente. Para una cuenta con cancelación efectiva, el historial se puede corregir sin reactivar su acceso. Un segundo procesamiento del mismo evento debe dejar intactos el pago original, el asiento de crédito, la cobertura efectiva, las cuotas y la sincronización de RevenueCat.

## Recuperación real del evento original

Con una copia respaldada de PostgreSQL, se aplicó la propuesta 010 únicamente en el laboratorio local. El ejecutor de recuperación obtuvo el evento de la bandeja y releyó el estado canónico en Paddle Sandbox. El primer intento dio `applied` y el segundo, `duplicate`. La inspección posterior confirmó:

- Una fila histórica de captura y una fila de crédito con subtotal de 499 centavos, impuesto de 44, crédito de 543 y captura de cero.
- Una sola recuperación aplicada que conserva el resultado original pendiente. El estado cancelado y las fechas de la captura anterior se conservaron. Quedaron cero coberturas activas para la cuenta.
- Un único intento confirmado en la cola de RevenueCat Sandbox. La recuperación local no volvió a enviar una compra a RevenueCat.

La bandeja mantiene la recepción original para auditoría. Al buscar una reentrega o repetición de la recuperación, Calori consulta también el asiento aplicado. [Propuesta 010](../../../supabase/proposals/commercial-v7-a/010_paddle_credit_renewal.sql) · [Ejecutor Sandbox](../../../scripts/staging/recover-paddle-sandbox-event.mjs)

## Alcance

Las propuestas SQL se ejecutan sólo en el laboratorio aislado con datos sintéticos. Las ventas reales y los catálogos Live siguen desactivados. Los importes aprobados y las cuotas siguen en el catálogo documentado. [Catálogo](../../suscripciones-landing.md) · [Rentabilidad y mitigaciones](../../monetizacion-7a.md#reducir-el-coste-de-ia-con-las-cuotas-vigentes)
