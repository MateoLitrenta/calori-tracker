# 7C.3 · Fase 2B · Compatibilidad con el preview de Paddle Sandbox

La Fase 2A capturó un preview real de Pro mensual v1 → Ultra mensual v2 para una cuenta sintética. La Fase 2B utiliza una fixture saneada con esa forma de respuesta y verifica el contrato de Calori en local. La API comercial desplegada conserva la simulación. Esta rama queda excluida de despliegues en Vercel y GitHub Actions debe ejecutar las pruebas con fixtures locales, sin credenciales, configuración nueva de ejecución ni llamadas a Paddle.

## Evidencia de Paddle Sandbox

El 14 de diciembre de 2026, el operador ejecutó dos `GET /subscriptions/{id}` sobre la misma suscripción y un `PATCH /subscriptions/{id}/preview` entre ellos. Las tres respuestas devolvieron HTTP 200. Los dos GET canónicos devolvieron objetos idénticos y las huellas de cobertura, pagos, eventos, precios y consumo local conservaron su valor. El candidato `e7283b7f354b2702fe90c9531f9abb7d96389bfb` rechazó la respuesta con `review_required` al pasarla a `buildPaddleQuote` en memoria. El ensayo usó una unidad Ultra mensual v2, `prorated_immediately` y `prevent_change`. El contexto tenía un único ítem recurrente, cobro automático en USD, sin descuento ni cambio programado, con ciclo del 5 de diciembre de 2026 al 5 de enero de 2027 a las 18:47 UTC. [Consulta canónica](https://developer.paddle.com/api-reference/subscriptions/get-subscription/) · [Vista previa](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/)

1. El preview observado omitió `data.id`. El GET canónico exige el ID exacto y coteja, con el contexto del titular, el cliente Paddle, la suscripción, el precio y producto históricos, el ciclo y la renovación. La omisión sólo se admite para una respuesta vinculada a la petición `PATCH` de Sandbox construida para esa misma suscripción y con el ítem de destino esperado. Un ID explícito ajeno, un GET sin ID o un contexto que no coincide deja la cotización indisponible.
2. `immediate_transaction` incluyó una unidad Ultra v2 con cantidad `1` y el crédito del precio Pro v1 con cantidad `-1`. El contrato exige la línea positiva del destino y admite una sola línea negativa del ítem histórico en la transacción inmediata. La línea histórica puede faltar cuando `update_summary` indica crédito cero. La validación concilia los importes de las líneas en centavos con signo, verifica la moneda, los totales y el período de cada transacción, coteja `update_summary` y toma la renovación de `next_transaction`. Los datos discordantes, las líneas ajenas o duplicadas y una línea negativa fuera de la transacción inmediata quedan en revisión.

Las dos líneas inmediatas indican la tasa de prorrateo `0.70305` y terminan al cerrar el ciclo. Sus comienzos difieren en milisegundos. `recurring_transaction_details` coincide con el próximo cargo. La fixture conserva esos campos para documentar la forma de la respuesta. El validador decide sobre identidad, importes y fechas a nivel de transacción y rechaza previews con una versión anterior a la del GET canónico. La tasa y las fechas por línea y el detalle recurrente quedan como evidencia observada.

## Importes observados en la Fase 2A

| Concepto | Preview real | Simulador a la misma hora |
| --- | ---: | ---: |
| Cargo Ultra con impuestos | USD 7,65 | USD 7,72 |
| Crédito del tramo Pro con impuestos | −USD 3,05 | −USD 3,09 |
| Impuesto neto incluido | USD 0,39 | USD 0,40 |
| Crédito de cuenta aplicado | USD 0,00 | USD 0,25 ficticios |
| Importe a pagar en el preview | **USD 4,60** | **USD 4,38** |
| Próxima renovación con impuestos | **USD 10,88** | **USD 10,99** |

El cargo Ultra tiene USD 7,02 de base y USD 0,63 de impuesto. El crédito Pro resta USD 2,81 de base y USD 0,24 de impuesto. La base neta de USD 4,21 más USD 0,39 de impuesto da USD 4,60. La renovación del 5 de enero al 5 de febrero de 2027 a las 18:47 UTC suma USD 9,99 de base y USD 0,89 de impuesto. El crédito de cuenta aplicado se registra por separado del crédito por tiempo. Estos importes sirven para comparar la fixture y deben recalcularse en cada preview nuevo. [Prorrateo de Paddle](https://developer.paddle.com/concepts/subscriptions/proration/)

## Alcance de la cotización

La entrada del proveedor autenticado que pasa la validación usa `paddle_preview`. El simulador conserva `paddle_simulated` y los cambios diferidos conservan `projection / policy`. Un preview ofrece importes y fechas calculados para presentar la cotización. La liquidación, los webhooks, la cobertura efectiva y RevenueCat requieren evidencia posterior y autorización propia. La copia conserva los mapeos históricos v1. La referencia a Ultra mensual v2 verificada para 2A se utilizó en memoria y no se instaló en la copia. [Contrato y política de cambios](paddle-subscription-quotes-7c3d1.md) · [Liquidación simulada](paddle-upgrade-settlement-7c3d2.md)

## Decisión para la muestra anual

La copia conserva una Pro anual v1 sintética con pago y cobertura vigente hasta el 4 de diciembre de 2027 a las 23:42:51 UTC, con cancelación programada para esa fecha. Falta el fin de ciclo de Paddle en el registro local. Preservar la cuenta y la cancelación. Un GET canónico autorizado sobre esa suscripción podría documentar la semántica de la cancelación. Para certificar el upgrade anual, buscar una candidata sintética elegible sin cambio programado, con titular y ciclo verificados, un único ítem activo, cobro automático en USD y más de 30 minutos hasta el próximo cobro. Si no existe, solicitar autorización separada para preparar una suscripción en Sandbox o dejar el anual pendiente.

La oferta Ultra anual v2 de USD 71,93 debe verificarse por separado antes de un único preview anual autorizado. Usar `subscription.read` para el GET y preview de la candidata aprobada. La consulta exacta del precio con `price.read` requiere su propio alcance. La copia tampoco contiene cobertura Ultra pagada vigente para ensayar un downgrade y ese recorrido queda como proyección. [Permisos de Paddle](https://developer.paddle.com/api-reference/about/permissions/)

## Próxima autorización para el primer upgrade mensual

1. Aprobar el candidato de Calori con las regresiones locales. En el laboratorio aislado, verificar la asociación vigente de Ultra mensual v2 y el contexto exacto del titular y suscripción de la Fase 2A, mantener el precio v1 histórico y tomar un snapshot de cobertura, pagos y cuotas. Con autorización `subscription.read`, obtener un GET canónico y un preview nuevos. Revisar los términos y decidir si el resultado sigue siendo apto para ejecutar.
2. Aprobar por separado un único `PATCH /subscriptions/{id}` en Sandbox con `subscription.write`. Registrar una intención local idempotente antes de enviarlo. Usar una unidad destino, `prorated_immediately` y `prevent_change`. Si la respuesta queda indeterminada, conciliar la suscripción y la transacción antes de considerar otro intento. [Actualización de suscripción](https://developer.paddle.com/api-reference/subscriptions/update-subscription/)
3. Autorizar `transaction.read` para comprobar la transacción exacta y autorizar por separado cualquier lectura de notificaciones o webhook Sandbox firmado y aislado. Correlacionar el hecho de liquidación con la intención y la suscripción, el origen `subscription_update`, los fondos confirmados, los créditos, los impuestos y el ciclo. Aplicar una sola cobertura Ultra desde la liquidación hasta el vencimiento previo, conservando pago histórico, titular, identidad comercial y consumo. Con liquidación pendiente, fallida o ambigua, mantener la cobertura previa y remitir a revisión. RevenueCat y la renovación efectiva quedan sujetos a comprobaciones propias. [Evento de liquidación](https://developer.paddle.com/webhooks/transactions/transaction-completed/)
