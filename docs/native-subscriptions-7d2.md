# 7D.2 · Suscripciones nativas y derechos multiplataforma

Base de #158 en `5b8f779407fdf2eb9c59e1efad7fbdaa746ab832`. El candidato de la Mac sigue en #157, `409305af854040c952bc0fa6849890287cf45a5d`, con SQL hasta 016. Mantener esa copia separada. No aplicar 017 ni 018 al laboratorio retenido para Paddle.

## Alcance de la evidencia

El [contrato de servidor](../server/nativeSubscriptions.ts) y la [propuesta 018](../supabase/proposals/commercial-v7-a/018_native_subscriptions.sql) sólo se ensayan en bases descartables. No hay SDK, endpoint de altas nativas, claves de proveedor ni productos registrados. El procesador es privado y el rol de servicio tampoco tiene permiso de ejecución. Requiere Sandbox, una identidad 017 de un titular sintético y el esquema comercial habilitado en la copia. Production sólo existe como dimensión separada del modelo. Ningún mensaje del cliente concede acceso.

Las pruebas llaman al endpoint existente de estado con sesiones simuladas y el mismo PostgreSQL para web, iOS y Android. Comprueban la respuesta del servidor. La aplicación física, la interfaz de compra y los servicios de Apple, Google y RevenueCat siguen sin certificar.

## Datos que se reutilizan

- 001 aporta planes, precios históricos, bloqueo por titular, períodos inmutables, historial de estados, índice de cobertura única y resolución de beneficios. 002 conserva las reservas y consumos por titular. 003 publica el estado. El cliente ya entiende los orígenes web, Apple, Google y manual.
- 004–012 mantienen checkout, pagos, renovaciones, crédito, bandeja, recuperación, conciliación, disputas e integración Paddle con RevenueCat. 013–016 conservan cotizaciones y liquidación. Ninguna de estas propuestas cambia.
- [017](commercial-identity-7d1.md) vincula el UUID comercial al titular y ambiente. Resolver la cuenta desde Auth en el servidor. Una compra nativa puede ser la primera operación, sin crear una cuenta Paddle. El UUID es una clave de asociación y nunca una prueba de autenticación.

## Extensión 018

| Relación privada | Función |
|---|---|
| `native_products` | Asocia ambiente, tienda, aplicación, producto, plan base, oferta y comienzo de vigencia con `prices.id`. La asociación histórica es inmutable. |
| `native_chains` | Fija titular y UUID comercial a una cadena en su ámbito de tienda. Conserva versión canónica, estado, transacción corriente y referencia al período efectivo. |
| `native_payments` | Preserva cada transacción aceptada, versión de producto, período pagado, moneda e importe normalizado en millonésimas de unidad monetaria. Conserva huellas de tokens de Google. |
| `native_events` | Registra hechos normalizados, hora de recepción, decisión y motivo. Un cobro incompatible queda en revisión con referencia, importe, moneda y fechas aunque no se asiente como pago aplicado. |

Cada tienda cubre Pro mensual y anual y Ultra mensual y anual. Los identificadores ficticios viven únicamente en pruebas. La asociación se elige por el comienzo del período facturado y la última vigencia aplicable. Al importar historial, verificar la vigencia contra el producto realmente adquirido, incluidos precios conservados por cliente. Si varias versiones son posibles, detener la importación. Los precios internos de 009 siguen intactos. El importe de la tienda se conserva aparte. Las pruebas usan EUR para comprobar esa separación.

## Contratos de tienda

- **Apple.** Distinguir bundle, entorno, producto, oferta, `originalTransactionId` y `transactionId` por período. Mantener los identificadores como texto. Para la primera alta sintética coinciden el original y la primera transacción. Verificar la firma JWS, vínculo de `appAccountToken`, vigencia, renovación y revocación al integrar. [Propiedades de StoreKit](https://developer.apple.com/documentation/StoreKit/transaction-properties) · [Transacción firmada](https://developer.apple.com/documentation/appstoreserverapi/jwstransactiondecodedpayload).
- **Google.** Separar paquete, producto, `basePlanId`, `offerId`, token y orden pagada. La cadena local usa la huella del token inicial. Una sustitución requiere continuidad con el token anterior. Las renovaciones pueden conservar el token con una orden distinta. Contrastar `linkedPurchaseToken`, el ítem y `latestSuccessfulOrderId` en la [respuesta de subscriptionsv2](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2). Sin orden cobrada verificable no generar una compra ficticia. El modelo sólo guarda huellas de 64 caracteres, insuficientes para consultar Google. Definir custodia cifrada de tokens antes del transporte real.
- **RevenueCat.** El aviso es una pista para leer el estado canónico. El contrato de 7D.2 recibe una representación normalizada de ambos, nunca interpreta el cuerpo de un webhook real. Exige la aplicación esperada, tienda, Sandbox, producto, transacción y UUID resuelto. Alias desconocidos, transferencias y divergencias requieren revisión previa. [Campos y eventos](https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields) · [Identificación de clientes](https://www.revenuecat.com/docs/customers/identifying-customers).

## Cobertura y conflictos

1. Antes de iniciar una futura compra, consultar `native_purchase_allowed` bajo el bloqueo comercial. Se consideran la cobertura vigente, los acuerdos y checkout pendientes de Paddle y los conflictos abiertos. La consulta es orientativa, no reserva una tienda externa. El checkout web de 004 ya rechaza una cobertura activa de cualquier origen.
2. Revalidar al procesar la evidencia. La operación bloquea al titular y serializa también la aplicación de una tienda en este laboratorio para impedir reclamos cruzados. Si dos tiendas cobran, sólo una puede abrir cobertura. No se cancelan cargos ni se asignan derechos por el precio más alto. El índice de 001 sigue siendo la última barrera.
3. Conservar compra, renovación, recuperación o cambio como un período nuevo. Cancelar la renovación conserva el período pagado. Un problema de cobro no extiende el vencimiento. La gracia requiere fechas canónicas explícitas y crea una cobertura acotada sin otro pago. Ante recuperación, reemplazarla con el período pagado. Fuera de cobertura, el resolver existente vuelve a Gratis. [Ciclo de Google Play](https://developer.android.com/google/play/billing/lifecycle/subscriptions).
4. Reembolso total o revocación confirmada cierran la cobertura correspondiente. Un evento sobre otro período no revoca el actual. Una restauración reconoce un pago existente del mismo titular sin crear pagos ni reiniciar cuotas. Un período cerrado devuelve sólo historial. Un cambio diferido debe esperar a su fecha efectiva. Casos parciales o ambiguos requieren revisión.
5. Un evento idéntico es idempotente. Una versión canónica anterior queda como `stale`. Una misma referencia con hechos contradictorios queda en `review`. La versión de prueba representa la revisión canónica, no la hora de entrega. No extrapolar esta regla a timestamps de proveedores sin comprobar sus garantías.
6. Para conciliar, examinar en privado las filas de revisión junto con el pago original, los períodos, la identidad 017 y los hechos canónicos de ambas tiendas. Documentar el titular, el intervalo y el proveedor responsable. Solicitar autorización para cualquier corrección, reembolso o desbloqueo. No hay reparaciones automáticas ni salida administrativa de revisión en esta fase. Una discrepancia previa al normalizador, como una transferencia de RevenueCat, devuelve revisión al llamador y todavía requiere una bandeja externa duradera.

## Eliminación y verificación

Instalar 001–018 sólo en el entorno descartable. La propuesta 8C revisada y 018 conectan el control de referencias en ambos órdenes de instalación. La identidad gratuita sola mantiene el comportamiento de 017. La eliminación se bloquea ante cualquier cadena u observación nativa, incluida una compra en revisión o revocada. No borrar ni reasignar identificadores para desbloquearla.

Ejecutar `node --test tests/commercial-native.test.mjs tests/commercial-identity.test.mjs` con Node 24 y PostgreSQL 17 descartable. Verificar que las carreras con sesiones independientes no estén omitidas. La prueba usa PGlite, la propuesta real de 8C sobre tablas auxiliares de contrato, Auth simulado, respuestas de tienda sintéticas y el endpoint de estado existente.

## Próxima entrega de RevenueCat

1. Definir el proyecto y el mapeo de aplicación RevenueCat a bundle o paquete, producto, plan base y oferta. Verificar configuración de restauraciones, inicio, cambio y cierre de sesión sin transferencias implícitas.
2. Diseñar una bandeja autenticada e idempotente para notificaciones, con evidencia mínima y acceso restringido. Contemplar mensajes sin UUID, alias y los dos lados de una transferencia. No asumir que el ID de transacción de RevenueCat equivale al token de Google.
3. Implementar lectores canónicos de sólo lectura, validar por tienda el vínculo de cuenta, versión, estado de cobro, moneda, unidades monetarias, períodos y períodos de gracia. Resolver órdenes múltiples, importes parciales, ofertas gratuitas y sustituciones diferidas antes de habilitarlas.
4. Comparar en modo informe con el estado de Calori. Preparar relecturas de eventos anticipados, revisión de conflictos, retención, pruebas de restauración y control de eliminación. Autorizar por separado la conexión real y cualquier futura escritura. Mantener el flujo de Paddle 008 independiente.
