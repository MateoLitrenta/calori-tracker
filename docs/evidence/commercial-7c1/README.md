# Evidencia de la etapa 7C.1 en Paddle Sandbox

## Ensayo del 4 de diciembre en macOS

El candidato `5fd44233ee31c580ff7d1ad8f332f163f9d9f02e` se ensayó con cinco cuentas sintéticas, Supabase local y un destino HTTPS limitado al webhook. Se comprobaron las cuatro compras, el rechazo, la activación por captura, el aislamiento de la cuenta Free, la cancelación programada y la cancelación inmediata. El destino quedó inactivo y el túnel cerrado.

| Momento en Buenos Aires | Paddle Sandbox | Calori en el candidato original |
| --- | --- | --- |
| Pago original de Pro mensual, 4 dic 2026 20:40:50 | Inicio 4 dic 20:40:50, vencimiento 4 ene 2027 20:40:50 | Mismo período, Pro activo |
| Cambio de fecha | Vencimiento adelantado al 4 dic 2026 21:20:00 | Conservó el período pagado con vencimiento el 4 ene 2027 20:40:50 |
| Captura de la renovación | Nuevo período desde 4 dic 2026 21:20:00 hasta 4 ene 2027 21:20:00 | `transaction.paid` y `transaction.completed` quedaron `ignored`, sin fila del nuevo pago |
| Devolución de Ultra mensual | La API confirmó un ajuste `approved` de USD 6,52 por toda la compra, reportado como `partial` | `adjustment.updated` quedó `ignored` y conservó Ultra |

El laboratorio aceptó la firma real con un ajuste temporal al filtro de configuración. El nuevo filtro preserva los caracteres del secreto y el ensayo de regresión verifica el HMAC con una clave inventada. Un fallo previo del ejecutor imprimió un enlace de sesión de prueba. La regresión del ejecutor usa una URL ficticia y comprueba que la salida sólo contiene el mensaje fijo.

## Regresiones automatizadas del candidato corregido

| Caso | Resultado esperado cubierto |
| --- | --- |
| Renovación normal y adelantada | Reconoce la captura, conserva los pagos históricos y mantiene una sola cobertura vigente |
| Cambio de fecha sin captura, cobro fallido y eventos atrasados | Guarda el calendario y conserva las cuotas. Una captura tardía todavía vigente activa su cobertura si el ciclo siguiente está impago |
| Ajuste aprobado `full` o ajuste `partial` por toda la compra | Revoca la cobertura del pago correspondiente en ambas rutas de reconciliación |
| Varios ajustes parciales que suman el total | Suma una vez cada ajuste y revoca el pago al llegar al total de la línea, incluidos los impuestos |
| Ajuste parcial real, pendiente o rechazado | Conserva el acceso |
| Ajustes y eventos repetidos o fuera de orden | Converge a la misma decisión a partir de la API y deduplica. El evento de pago completado puede conciliar una devolución aun cuando Paddle ya cerró el calendario |
| Devolución de un período anterior a otro pagado | Marca la cobertura anterior como devuelta y conserva la posterior |
| Recuperación de dos eventos ignorados | El reenvío ordinario permanece deduplicado. La recuperación relee el proveedor y guarda una fila de auditoría por evento recuperado. Al repetir, devuelve `duplicate` y conserva los pagos y la cobertura resultantes |

Las regresiones usan fixtures y PostgreSQL desechable. La ejecución del SHA `e82606ced91accb0f2b7de3769edcca5d06659a4` pasó con 1.053 pruebas de regresión, 14 comprobaciones focalizadas y 7 pruebas con Auth y PostgREST. También pasaron compilación, TypeScript y lint. [CI del candidato corregido](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47491425014) · [Checks del PR #120](https://github.com/MateoLitrenta/calori-tracker/pull/120/checks)

## Retoma del respaldo en macOS

El 5 de diciembre se retomó el laboratorio del ensayo anterior para el candidato `e82606ced91accb0f2b7de3769edcca5d06659a4`. La base partió de 7 usuarios sintéticos, 4 pagos capturados y 26 eventos. Las propuestas `006` y `007` ya estaban aplicadas. Se verificó la versión de la función de conciliación antes de ejecutar la recuperación.

| Caso | Paddle Sandbox consultado el 5 de diciembre | Calori antes | Calori después |
| --- | --- | --- | --- |
| Renovación adelantada original de A | Transacción recurrente `completed`, cobro `captured`, suscripción `active`. Período del 4 dic 2026 a las 21:20:00 hasta el 4 ene 2027 a las 21:20:00. Próximo cobro el 4 ene a las 21:20:00. | Pro activo del 4 dic 2026 a las 20:40:50 hasta el 4 ene 2027 a las 20:40:50. | `applied`. Una sola cobertura Pro efectiva con las fechas confirmadas por Paddle. El pago previo conservó sus fechas registradas y quedó sustituido desde el 4 dic a las 21:20:00. El vínculo de propietario, cliente, suscripción y precio coincidió en ambas filas. |
| Devolución original de C | Transacción `completed` y capturada. Un ajuste `approved` de tipo `partial` por USD 6,52, compuesto por USD 5,99 de subtotal y USD 0,53 de impuesto. El ajuste cubrió la única línea pagada. | Ultra mensual activo del 4 dic 2026 a las 20:43:33 hasta el 4 ene 2027 a las 20:43:33. | `applied`. La cobertura de ese pago quedó `refunded`, y la cuenta volvió a Free. Las demás coberturas conservaron su estado. |
| Cuenta de control E | Cuenta sintética Free. | Free, sin portal y con cuotas consumidas en cero. | La sesión autenticada conservó Free, el mismo consumo y acceso únicamente a su propio perfil. El portal y el RPC consultado para otra cuenta siguieron denegados. |

Las fechas están expresadas en hora de Buenos Aires. Las dos recuperaciones devolvieron `applied` en ese orden y `duplicate` al repetirlas. La base pasó de 4 a 5 pagos al recuperar la renovación y mantuvo los 5 después del ajuste y la repetición. Las filas originales `transaction.completed` y `adjustment.updated` conservaron `ignored` y su fecha de procesamiento. Cada evento pasó de 0 a 1 filas de auditoría `applied` y mantuvo esa única fila después de repetir. El conteo de cuotas consumidas y de operaciones siguió en cero. La segunda instantánea de estado coincidió con la tomada antes de repetir las recuperaciones.

El gateway de `127.0.0.1:4231` se verificó localmente y mediante HTTPS público. El frontend, Auth, PostgREST y el portal devolvieron `404`. `GET` del webhook devolvió `405`, y `POST` sin firma o con firma ficticia devolvió `401`. Con el secreto nuevo cargado, una petición firmada con un cuerpo de prueba incompleto devolvió `400` en la validación del evento. Al cambiar un byte sin actualizar la firma, devolvió `401`. El destino anterior permaneció inactivo durante el ensayo. [PR #120](https://github.com/MateoLitrenta/calori-tracker/pull/120) · [Guía y scripts reproducibles](../../paddle-sandbox-7c1.md#3-ensayo-y-recuperación)

## Nuevas entregas de Paddle Sandbox

El destino nuevo recibió `transaction.completed` para las compras sintéticas de G (Pro mensual, USD 4,34 con impuestos) y F (Ultra mensual, USD 6,52 con impuestos). Ambos eventos quedaron `applied` por webhook y tienen cero filas de recuperación. La captura y la activación se verificaron por la API de Paddle y por el webhook, sin repetir el pago. [Limitación de la confirmación visual en Playwright](#limitación-de-la-confirmación-visual-en-playwright)

| Momento del 5 dic 2026, hora de Buenos Aires | Paddle Sandbox | Calori local |
| --- | --- | --- |
| G · Compra inicial a las 15:08:12 | Cobro inicial capturado. Período hasta el 5 ene 2027 a las 15:08:12. | Pro activo con un pago registrado. Se consumió una unidad sintética de texto para comprobar que se conserva. |
| G · Cambio de fecha a las 15:12:07 | Próximo cobro el 5 dic a las 15:47, sin crédito ni cargo de prorrateo. | `subscription.updated` aplicado. La fecha del proveedor cambió y la cobertura ya pagada conservó su vencimiento original. Seguía habiendo un pago, una cobertura efectiva y una unidad consumida. |
| F · Compra inicial a las 15:09:38 | Pago `completed` y capturado por USD 6,52, sin ajustes previos. | Ultra mensual activo con una cobertura efectiva. |
| F · Ajuste por API a las 15:13:40 | Ajuste `full` por USD 6,52, `pending_approval`. USD 5,99 de base más USD 0,53 de impuesto en la línea pagada. | `adjustment.created` quedó `ignored` mientras el ajuste estaba pendiente. F conservó Ultra. |
| F · Aprobación a las 15:20:02 | El mismo ajuste pasó a `approved` por el total de USD 6,52. La API confirmó que cubrió la línea pagada y sus impuestos. | `adjustment.updated` recibido a las 15:20:03 y aplicado con cero recuperaciones. La cobertura del pago quedó `refunded`, F volvió a Free y G conservó su cobertura y su unidad consumida. |
| G · Captura a las 15:47 | Cobro recurrente `completed` y capturado por USD 4,34, compuesto por USD 3,99 de base y USD 0,35 de impuesto. Período del 5 dic 2026 a las 15:47 hasta el 5 ene 2027 a las 15:47. | `transaction.completed` recibido a las 15:47:11 y aplicado con cero recuperaciones. Dos pagos históricos con el mismo propietario, cliente, suscripción y precio. Sólo el nuevo período dio cobertura Pro. El anterior conservó sus fechas originales y quedó sustituido desde las 15:47. Se conservó una unidad consumida en ambos contadores, diario y mensual. |

La API de Sandbox confirmó que la clave temporal correspondía a la misma cuenta que la habitual y sólo tenía escritura de ajustes y la lectura que Paddle agrega con ese permiso. La clave habitual conservó lectura de ajustes. [Permisos de Paddle](https://developer.paddle.com/api-reference/about/permissions/)

La cuenta E siguió en Free, con cuotas consumidas en cero y acceso únicamente a su propio perfil. La verificación final autenticada comprobó la denegación del portal y de la consulta de otra cuenta. Los dos eventos originales conservaron `ignored` y una recuperación `applied` por evento.

Paddle mostraba ambos destinos inactivos y la clave temporal revocada al cerrar el ensayo. La API rechazó la clave temporal con HTTP `403` y siguió aceptando la habitual. Se cerraron el túnel y el gateway. La URL temporal dejó de llegar al gateway y devolvió HTTP `530`. Se verificó el respaldo privado de Supabase local y se conservó su volumen al detener el proyecto.

Las 45 regresiones focalizadas del candidato volvieron a pasar durante esta sesión. [Comandos reproducibles](../../paddle-sandbox-7c1.md#comandos-de-ensayo-reproducibles)

### Limitación de la confirmación visual en Playwright

Para F y G, el ejecutor local `browser/checkout.mjs` hacía clic en **Suscríbase ahora** y buscaba durante 30 segundos «Su transacción se ha completado con éxito» o `your transaction was successful` en el iframe de Paddle capturado antes del envío. El ejecutor cerraba Chromium en el bloque `finally`, después de esa fase. En Calori, `checkout.completed` actualiza el estado comercial y `checkout.closed` se maneja como un evento independiente.

La salida conservada de ambas ejecuciones indica que se interrumpieron en la fase «esperando confirmación del pago de prueba». El clic y la espera comparten ese mensaje. El ejecutor no guardó el error exacto, una captura ni los eventos del iframe. Por eso el orden entre la aparición del texto y un posible cierre de Paddle queda sin confirmar. La evidencia es insuficiente para atribuir los dos casos a una espera incorrecta o a un defecto reproducible de interfaz. La confirmación visual de esas dos compras queda sin verificar.

## Revisión visual automatizada

Las capturas se hicieron en Chrome con cuentas sintéticas. El laboratorio sirve la compilación local de Calori, genera el catálogo comercial en PostgreSQL en memoria e intercepta la autenticación, las respuestas de checkout y el portal. La prueba de navegador no procesa pagos ni envía solicitudes a Paddle.

- [Planes anuales en español, 1440 px y tema oscuro](01-planes-anuales-es.jpg)
- [Pago simulado pendiente de verificación, con Free todavía vigente](02-pago-pendiente-verificacion.jpg)
- [Coach Free sin conversaciones anteriores, en inglés a 320 px y tema claro](03-coach-free-en.jpg)
- [Acceso al portal desde Perfil en español, a 390 px y tema oscuro](04-gestion-perfil-es.jpg)

## Repetir en Chrome y WebKit

Desde la raíz del checkout, ejecutá en PowerShell la compilación y la Preview local.

```powershell
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1 --port 4230 --strictPort
```

En otra terminal, apuntá a tu instalación de Playwright y ejecutá el ensayo. Si usás un puerto distinto, definí `CALORI_COMMERCIAL_QA_ORIGIN` con esa URL de loopback. El comando no guarda nuevas capturas salvo que definas `CALORI_PADDLE_UI_EVIDENCE` con un directorio de salida.

```powershell
$env:PLAYWRIGHT_MODULE = 'C:/Users/matel/AppData/Local/ms-playwright-go/1.57.0/package/index.mjs'
$env:PLAYWRIGHT_BROWSERS_PATH = 'C:/Users/matel/Documents/ChatGPT/CALORI/.stage4-evidence/.browsers'
node scripts/staging/check-paddle-ui.mjs
```
