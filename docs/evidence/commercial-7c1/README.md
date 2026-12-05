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

Quedan por registrar la recuperación de los dos eventos con lecturas de Paddle en el laboratorio retenido y el ajuste `full` por API sobre una nueva compra de Sandbox.

## Retoma del respaldo en macOS

Se restauró el laboratorio del ensayo anterior para el candidato `e82606ced91accb0f2b7de3769edcca5d06659a4`. La base conservó 7 usuarios sintéticos, 4 pagos capturados y 26 eventos. Las propuestas `006` y `007` ya estaban aplicadas. Se verificó la versión de la función de conciliación antes de preparar la recuperación.

| Comprobación antes de recuperar | Resultado en la base retenida |
| --- | --- |
| Renovación de la cuenta A | Pro activo del 4 dic 2026 a las 20:40:50 hasta el 4 ene 2027 a las 20:40:50, hora de Buenos Aires. El evento original sigue `ignored` y su auditoría de recuperación está vacía |
| Ajuste de la cuenta C | Ultra mensual activo. El evento original de USD 6,52 sigue `ignored` y su auditoría de recuperación está vacía |
| Cuenta de control E | Free y cuotas en cero. Con su sesión autenticada se comprobó que sólo puede leer su propio perfil y que el endpoint del portal y el RPC de otra cuenta rechazan el acceso |

El gateway local devolvió `404` para el frontend, Auth, PostgREST y el portal, `405` para `GET` del webhook y `401` para `POST` sin firma. Cloudflare registró conexiones que no llegaron a pasar la comprobación HTTPS del gateway. Se cerraron esos túneles. El destino anterior está inactivo. La creación de un destino nuevo y de una clave temporal de ajustes sigue pendiente.

La lectura de Paddle quedó pendiente de que la Terminal segura guarde la API key habitual. Ambas filas originales permanecen `ignored`. Las comprobaciones de `duplicate` de este cierre sólo se ejecutaron con datos sintéticos automatizados. [PR #120](https://github.com/MateoLitrenta/calori-tracker/pull/120) · [Guía y scripts reproducibles](../../paddle-sandbox-7c1.md#3-ensayo-y-recuperación)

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
