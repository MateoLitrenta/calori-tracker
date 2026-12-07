# Mi suscripción

Perfil toma el plan, la vigencia y el consumo de la respuesta autenticada de Calori. Presenta el período de facturación junto al proveedor y muestra renovación o fin de cobertura según los datos disponibles. El comparador usa el catálogo devuelto por el servidor cuando hay una cuenta comercial habilitada. Si el servidor desactiva ese contexto, Perfil indica que la cuenta carece de asignación comercial en ese entorno. Desde ahí se puede abrir un catálogo de referencia de solo lectura.

La previsión de un cambio muestra cómo variarían los límites y si el nuevo plan incluye Coach. Abrirla conserva las cuotas de la cuenta. La acción de gestión web abre el portal existente cuando el servidor confirma el acceso a Paddle Sandbox para esa suscripción. Las suscripciones de App Store y Google Play muestran dónde corresponde gestionar o cancelar el plan y explican que la restauración en Calori queda pendiente. Para una asignación manual se muestra la fecha de cobertura disponible.

## Capturas sintéticas

| Captura | Estado revisado |
| --- | --- |
| [Perfil Pro en escritorio](perfil-pro-oscuro-es.png) | ES, oscuro, 1440 px, proveedor Web, renovación y consumo |
| [Identidad y beneficios de Perfil Ultra](perfil-ultra-claro-en.png) | EN, claro, 390 px, App Store, fin de cobertura |
| [Cuotas y gestión de Perfil Ultra](perfil-ultra-cuotas-claro-en.png) | Misma sesión que la captura anterior, al desplazar el panel |
| [Comparador anual de Perfil](comparador-anual-oscuro-es.png) | ES, oscuro, 1440 px, Pro y previsión de mejora a Ultra. Los importes se identifican como referencia |

## Validación

- Las 15 pruebas enfocadas de `commercial-profile` y `commercial-plans` cubren catálogo, vigencia, límites consumidos, excesos, expiración, separación de cuentas y gestión habilitada por proveedor.
- En Chromium y Playwright WebKit, el ensayo verificó cuatro combinaciones de compra sintética, rechazo/abandono, ausencia de acceso concedido por la interfaz, gestión del titular Web, e ingreso y cierre del comparador mediante Enter y Escape con retorno del foco. Las respuestas de Paddle y Auth se interceptaron en el navegador.
- En Chromium, la vista de App Store a 390 px usa dos columnas para los datos principales y reserva la fila completa para la vigencia. A 320 px y con el tamaño base del texto aumentado al 125 % a 390 px, los datos se apilan sin desbordar. En el caso de Google Play a 320 px también se verificó la vigencia y la ausencia de acciones con Paddle.
- Durante la captura se verificó que abrir Perfil y comparar planes conserve el consumo y que la navegación de esas pantallas carezca de llamadas a checkout o al portal. La asociación y restauración reales de Apple y Google quedan para una etapa posterior.

El laboratorio de revisión existente admite `--account=pro --plans` y `--account=legacy --plans`. Con Vite local, `VITE_CALORI_COMMERCIAL_REFERENCE=true` muestra los importes del catálogo de referencia. Usá `PLAYWRIGHT_MODULE` apuntando a tu instalación local de Playwright y `CALORI_COMMERCIAL_QA_ORIGIN` con la URL de bucle local.

```sh
node scripts/staging/review-commercial-ui.mjs --account=pro --plans --language=es --theme=dark --width=1440
node scripts/staging/check-paddle-ui.mjs
```
