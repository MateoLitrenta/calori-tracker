# Evidencia · Suscripciones y landing

El PR #125 conserva el merge visual de #124 como base y continúa en Draft. La landing y el comparador presentan los precios aprobados y sus dos frecuencias. El servidor autoriza el acceso y la facturación. [Catálogo, Sandbox y asociaciones](../../suscripciones-landing.md)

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

## Modelo económico

Los escenarios bajo, medio y alto dejan contribución positiva por cada plan pago. Al agotar el cupo con la carga máxima modelada, los dos anuales pierden dinero por suscriptor en los tres canales. El modelo conserva las cuotas actuales. [Cálculos, tarifas y mitigaciones](../../monetizacion-7a.md)
