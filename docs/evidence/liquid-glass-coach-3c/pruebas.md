# Coach 3C · Navegadores y accesibilidad

La referencia es el merge de Coach 3B, `250c6d0d2a569e3f4e05b387f5cc2f5079cd6a08`. La aplicación se ejecuta con una sesión de prueba, un escritor local en memoria y respuestas sintéticas. Las mediciones utilizan el componente real de Coach, sus controles, el cliente HTTP, la identidad de los registros y el estado de la conversación. La fixture bloquea orígenes externos.

## Cómo se midió

- La propuesta incluye dos entradas para la misma fecha. Una comida de nombre largo contiene calorías, categoría y detalles. El entrenamiento incluye duración, kcal, distancia y ritmo. Se miden lectura, edición y recibo con la misma fixture. En el candidato se mide también el detalle de una entrada abierto desde el recibo.
- Cada estado se mide a 320, 375, 390, 430, 768, 1024 y 1440 px, en Claro y Oscuro y con texto al 100 % y al 200 %. La ampliación duplica el tamaño computado de cada elemento y conserva el ancho de la ventana. Los informes incluyen los controles menores de 44 × 44 px, recortes de texto, intersecciones, desborde horizontal, altura del lector y separación de la cápsula.
- El contraste se calcula a partir del color de cada texto o icono y de píxeles capturados en su posición con los glifos ocultos. Se comprueban propuestas, campos, acciones y recibos. También se aplican movimiento reducido, contraste elevado y, en el motor que reconoce la preferencia, transparencia reducida.
- En los recorridos táctiles se simula el `VisualViewport`, con teclado abierto y una reserva de zona segura de 24 px. La prueba atraviesa el umbral 767/768 px mientras el usuario escribe y estima el error de posición del mensaje o recibo anclado. Los eventos de toque y los elementos enfocados se ejecutan en el navegador.

## Referencia de 3B

Pasaron 84 combinaciones por motor. A 320 × 568 px con texto al 200 %, la propuesta múltiple, la edición y el recibo tenían un lector de 78 px. En Chrome la propuesta medía 1735 px, la edición 2275 px y el recibo de texto 519 px. Se accedía a toda la propuesta con el desplazamiento del historial. El recibo anterior tenía cero acciones para consultar las entradas. [Matriz Chrome](matriz-chrome-base.json) · [Matriz WebKit](matriz-webkit-base.json)

En los cuatro recorridos de referencia (dos temas por motor), la propuesta demorada y la confirmación demorada respetaron la posición elegida de 180 px. Un primer intento fallido preservó el nombre y las calorías al visitar Datos. Dos clics consecutivos al reintentar invocaron una sola vez el escritor. El cambio de cuenta descartó el contexto anterior. [Flujo Chrome](flujo-chrome-base.json) · [Flujo WebKit](flujo-webkit-base.json)

## Candidato

| Motor | Propuesta, edición, recibo y detalle | Texto mínimo | Iconos de controles activos |
| --- | ---: | ---: | ---: |
| Chrome 158.0.8127.37 | 112/112 | 6,32:1 | 14,87:1 |
| WebKit 26.0 | 112/112 | 6,32:1 | 14,87:1 |

El lector de la conversación conserva sus 78 px con el lote pendiente o confirmado en 320 × 568 px al 200 %. El borde de la zona de escritura queda 2 px sobre la navegación, incluso con el detalle abierto. El muestreo de contraste desplaza sólo el historial. El radio exterior calculado de la propuesta fue de 28 px en todas las mediciones de lectura y edición. Los dos motores sumaron 1050 muestras de contraste y cero infracciones en los estados inspeccionados. Las 224 combinaciones tuvieron cero eventos nativos de error, cero desbordamientos horizontales y cero solapamientos de controles. Los objetivos medidos alcanzaron al menos 44 × 44 px. [Matriz Chrome](matriz-chrome.json) · [Matriz WebKit](matriz-webkit.json)

A 375 px y 100 % en Chrome, la propuesta múltiple pasó de 637 a 538 px de alto, y la edición de 1252 a 1135 px. El recibo con sus dos acciones mide 212 px, frente a los 136 px del antiguo recibo de sólo texto. Una primera versión ocupaba 290 px: los dos botones repetían los nombres completos. Pasar a «Ver registro 1» y «Ver registro 2», manteniendo el nombre y la posición accesibles, redujo esa altura. A 320 px y texto al 200 %, el mismo ajuste redujo el recibo de 1076 a 794 px en Chrome. En ese extremo el usuario necesita desplazarse para leer un lote completo.

### Confirmación, recuperación e identidad

El recorrido de prueba mantiene abierta la escritura sintética hasta que el usuario vuelve de Perfil. Mientras está pendiente, «Confirmar» queda inhabilitado y hay cero recibos. Se fuerza un primer fallo, se vuelven a leer el nombre y las calorías editadas después de navegar por Datos y se hacen dos clics síncronos en el reintento. Ocurre una sola escritura exitosa.

El día de prueba contiene dos comidas con el mismo nombre y las mismas 510 kcal, una a las 12:15 y otra a las 13:15. «Ver registro» abre las notas de la confirmada a las 13:15. El botón se alcanza mientras el mensaje del fallo previo sigue en el historial. Abrir el detalle por toque dejó la acción en su posición (0 px de cambio) y mantuvo el pie a 2 px de la cápsula en los cuatro recorridos. Al retirar de la fixture sólo el UUID confirmado, el recibo mantiene su texto y deja de ofrecer ese acceso. Cambiar de cuenta deja cero recibos de la anterior. [Flujo Chrome](flujo-chrome.json) · [Flujo WebKit](flujo-webkit.json)

La suite de App cubre también fecha histórica, medianoche, una respuesta de otra sesión, lote con nombres iguales y recuperación tras un acuse tardío. Las regresiones de Coach comprueban el origen de la foto, datos inválidos y el nombre manual. La auditoría del contrato documenta los datos nutricionales disponibles. [Auditoría del contrato y pruebas funcionales](contratos.md)

### Teclado, foco y compositor

Al tocar Confirmar con el teclado simulado abierto y el campo de detalles activo, la acción quedó más de 30 px por encima del teclado. El recorrido pasó por 667, 768, 767 y 375 px con el borrador de escritura enfocado; luego repitió el cruce 768/767 durante la edición numérica. Se conservó la selección de la consulta, la edición y la posición superior elegida en 240 px. La escritura del registro ocurrió una sola vez. Al cerrar el teclado volvió la navegación inferior.

En WebKit se reprodujo una pérdida de foco aunque la confirmación sí funcionaba. El campo seguía activo en `pointerdown` y `pointerup`, pero el foco ya estaba en `body` en el `click`. El compositor de la propuesta ahora recuerda el origen de ese toque. Los informes del candidato recogen la secuencia y el control enfocado al completar la operación. El recibo conserva el anclaje con un error de 0,25 px en Chrome y 0,125 px en WebKit. Cuando la persona estaba leyendo más arriba, el acuse conservó su punto de lectura en 180 px. [Teclado Chrome](coach-chromium-funcional.json) · [Teclado WebKit](coach-webkit-funcional.json)

Los seis controles adicionales por motor repiten el caso de 320 × 568 px y texto al 200 % de Coach 3B en ambos temas. Con Sugerencias abiertas quedan 20 px de lector, con foto y borrador de 15 líneas 24 px, y durante la captura sintética de voz 86 px. La cápsula conserva sus 2 px de separación y todos los controles se pueden alcanzar. [Controles Chrome](controles-chrome.json) · [Controles WebKit](controles-webkit.json)

Chrome verificó la preferencia de transparencia reducida. En este WebKit de Windows la consulta de medios no fue reconocida. Ambos motores aplicaron contraste elevado y movimiento reducido, con transición de 0 s en Confirmar.

Durante el desarrollo, los servidores Vite compartidos recibieron avisos de `ResizeObserver` en sesiones que incluían recarga de módulos, exploraciones y cambios de geometría. Se instrumentó `window.error` en el candidato estable para detectar el evento del motor además de los errores de Playwright. El contador fue cero en cada una de las dos matrices, los cuatro flujos de confirmación con error y reintento, los cuatro recorridos de teclado/rotación y los doce estados extremos del compositor. Los avisos acumulados del servidor no permiten determinar en qué operación de una revisión anterior se originaron.

## Reproducción

Con Playwright, Chrome y WebKit instalados, iniciar ambas fixtures en terminales distintas.

```sh
node scripts/home-mobile/serve-qa.mjs --global --glass-coach-3c=before --port=5193
node scripts/home-mobile/serve-qa.mjs --global --glass-coach-3c=after --port=5194
```

Ejecutar un motor por vez. Agregar `--webkit` a los comandos para repetir con ese motor. Las primeras dos pruebas aceptan `--before` para medir el commit de referencia. En instalaciones de QA con los binarios Playwright fuera de la caché por defecto, usar `PLAYWRIGHT_BROWSERS_PATH` para indicar su carpeta.

```sh
node scripts/fitness-global/coach-3c-qa.mjs
node scripts/fitness-global/coach-3c-qa-flow.mjs
node scripts/fitness-global/liquid-glass-coach.mjs --coach-3c
node scripts/fitness-global/coach-3b-layout.mjs --coach-3c --tools
```

Safari en iPhone, su teclado y barras nativos, los gestos del sistema y VoiceOver requieren comprobación física. La IA, el guardado remoto y las fotografías personales quedan fuera de estas mediciones. El entorno Preview puede utilizar los datos reales de una cuenta autorizada.
