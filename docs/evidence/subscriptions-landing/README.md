# Evidencia · Suscripciones y landing

El PR #125 se integró mediante `fc83a93ec22c2726f85eac808a108f6260d68c0b`. La landing y el comparador presentan los precios aprobados y sus dos frecuencias. El servidor autoriza el acceso y la facturación. [Catálogo, Sandbox y asociaciones](../../suscripciones-landing.md)

| Pantalla | Capturas y recorrido |
| --- | --- |
| Mi suscripción | [Perfil y comparador en escritorio y móvil](perfil.md) |
| Landing | [Mensual claro y anual oscuro](landing.md) |

## Catálogo real en Sandbox

Paddle confirmó por API los cuatro importes nuevos y los cuatro históricos activos en los productos originales. RevenueCat confirmó que los cuatro precios nuevos están publicados y asociados a sus entitlements de prueba. [Identificadores y correspondencias](../../suscripciones-landing.md#precios-y-asociaciones-de-paddle-sandbox)

## Pruebas automatizadas

- El build web y el linter completaron correctamente. Se revisaron 24 casos de landing en Chromium y Playwright WebKit.
- Pasaron 153 pruebas enfocadas. El caso que requiere los binarios nativos de PostgreSQL se verifica en la CI de esquema. Las pruebas de laboratorio cubren las altas con los cuatro precios versionados, deduplicación de eventos, renovaciones históricas, cancelación, vigencia, aislamiento, cuotas y rechazo del checkout si faltan asociaciones o el importe no coincide.
- El navegador ejercitó checkout, cierre y rechazo con respuestas interceptadas. En el escenario de ventas desactivadas no apareció la acción de compra.
- Apple y Google aparecen como proveedores en vistas con datos sintéticos. Su integración, compras y restauración reales son pendientes.

## Investigación de iOS

Sobre el candidato anterior del PR #125, los dos primeros jobs hospedados compilaron y agotaron el tiempo esperando la migración de Core Location durante el arranque del simulador, antes de instalar Calori. El tercero completó el arranque e instaló la app. Luego la orden de lanzamiento agotó su timeout de 120 segundos, sin devolver PID ni documentar un cierre de Calori. El mismo candidato abrió Inicio en Calori Lab local y el PR #124 pasó en la misma imagen de runner con Xcode 26.6. [Primeras ejecuciones y reintentos de #125](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47890964764) · [Control anterior de #124](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47887450730/job/146868274687)

En el SHA de referencia del ensayo anterior, la CI compiló e instaló el binario, pero `simctl launch` se agotó y recibió `SIGTERM`. Su reintento se canceló antes de iniciar pasos. En un iPhone 17 Pro descartable con iOS 26.5 y Xcode 26.6 se abrió la pantalla de acceso tanto con una recompilación exacta como con el mismo binario descargado de GitHub. El workflow usa ahora un dispositivo descartable propio, reporta por separado arranque, instalación y lanzamiento, comprueba que el proceso siga vivo y conserva diagnósticos en caso de fallo. [Ejecución de referencia y artefacto](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47906907171/job/146933756645) · [Ejecutor de simulador](../../../scripts/mobile/smoke-ios.mjs)

Para repetir la ruta de CI localmente en macOS, usá la configuración sintética del workflow, ejecutá `npm run mobile:ios` y luego `CALORI_IOS_DISPOSABLE_SIMULATOR=true node scripts/mobile/smoke-ios.mjs`. El resultado y la captura quedan en `mobile-artifacts`.

## Conciliación de Paddle

[Incidente, recuperación real y criterios del laboratorio](paddle-reconciliation.md)

## Modelo económico

Los escenarios bajo, medio y alto dejan contribución positiva por cada plan pago. Al agotar el cupo con la carga máxima modelada, los dos anuales pierden dinero por suscriptor en los tres canales. El modelo conserva las cuotas actuales. [Cálculos, tarifas y mitigaciones](../../monetizacion-7a.md)
