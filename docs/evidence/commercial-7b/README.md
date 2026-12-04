# Experiencia comercial Liquid Glass · Etapa 7B

## Revisión local

El recorrido abre una ventana con una cuenta sintética en Perfil. La aplicación se sirve desde la compilación local de Vite. El navegador intercepta autenticación, registros y rutas comerciales y bloquea las solicitudes de la aplicación fuera de loopback. Un PostgreSQL en memoria ejecuta las propuestas 7A y el RPC de lectura de 7B para generar el catálogo y el consumo. El transporte HTTP de la revisión, los guardados y las respuestas de IA se simulan dentro del navegador. Las pruebas de la API y las migraciones se ejecutan por separado.

Desde la raíz del checkout, preparar la compilación y servirla en una terminal de PowerShell:

```powershell
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1 --port 4230 --strictPort
```

En otra terminal, indicar la instalación local de Playwright y abrir el recorrido:

```powershell
$env:PLAYWRIGHT_MODULE = 'C:/Users/matel/AppData/Local/ms-playwright-go/1.57.0/package/index.mjs'
$env:PLAYWRIGHT_BROWSERS_PATH = 'C:/Users/matel/Documents/ChatGPT/CALORI/.stage4-evidence/.browsers'
node scripts/staging/review-commercial-ui.mjs --account=pro --language=es --theme=dark --width=1440 --engine=chrome --plans
```

Si Playwright está instalado en otra ubicación, usar las rutas de esa instalación. Chrome usa el canal local instalado. WebKit usa su motor de Playwright. El lanzador acepta `--engine=chrome|webkit`, `--language=es|en`, `--theme=light|dark` y `--width` entre 320 y 1920 px. Sin `--plans`, abre Perfil en la sección de suscripción. Cerrar la ventana finaliza esa sesión.

- `--account=free` abre Free con la cuota diaria agotada. Desde Coach se puede abrir la comparación y consultar el hilo sintético anterior.
- `--account=pro` abre Pro mensual con uso parcial.
- `--account=ultra` abre Ultra anual con cancelación al final del período.
- `--account=expired` abre Free con una suscripción Pro vencida.
- `--account=downgrade` abre Pro con consumo diario y de fotos por encima del nuevo cupo.
- `--account=monthly`, `--account=photo` y `--account=audio` muestran el agotamiento de esos cupos.
- `--account=legacy` usa monetización apagada y conserva el Perfil anterior.

La revisión se realiza en la URL local. Preview puede usar servicios compartidos. Los controles de contratación, cambios de plan y pagos muestran que la integración queda pendiente, y la gestión de la suscripción presenta el mismo estado de disponibilidad. [Modelo económico y pendientes](../../monetizacion-7a.md)

## Validación en navegador

La compilación de referencia del registro visual corresponde al núcleo `26661f75bbf4db62e932fe5edc305c73df8468d8`. Las 24 combinaciones de Chrome y WebKit con español e inglés, temas claro y oscuro y anchos de 320, 390 y 1440 px pasaron la revisión de desborde, legibilidad y navegación con teclado. A 320 px se duplicó el tamaño base de texto. Se verificaron la indicación del plan activo, la moneda y frecuencia de cobro, el equivalente mensual, el ahorro anual, los controles de pago deshabilitados, Escape para salir y el retorno del foco.

Los recorridos sintéticos cubren la carga y el reintento en Perfil, Free/Pro/Ultra, la cancelación programada, la expiración y el downgrade con consumo previo. También cubren avisos de disponibilidad y cupo en Inicio y Coach, guardado manual con cuota agotada, conservación del hilo, actualización del consumo luego de una respuesta y cambio de cuenta. La prueba de dictado usa una entrada de audio simulada. El transporte del laboratorio entrega los estados HTTP controlados que disparan los avisos.

## Capturas y recorrido

- [01 · Planes en español, escritorio oscuro](01-planes-es-escritorio-oscuro.jpg)
- [02 · Planes anuales en inglés, móvil claro](02-planes-en-movil-claro.jpg)
- [03 · Ultra con cancelación programada, escritorio claro](03-perfil-ultra-en-escritorio-claro.jpg)
- [04 · Pro con consumo superior al cupo tras downgrade, móvil oscuro](04-perfil-excedido-es-movil-oscuro.jpg)
- [05 · Capacidad de Coach restringida en Free, móvil claro](05-coach-free-es-movil-claro.jpg)
- [06 · Cupo de fotos agotado en inglés, móvil claro](06-limite-foto-en-movil-claro.jpg)

El video de 23 segundos recorre Perfil, la comparación mensual y anual, el aviso contextual de Coach y el cambio de español a inglés. [Recorrido comercial en WebM](recorrido-comercial.webm)
