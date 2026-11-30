# Coach 3A · Comprobaciones en navegador

La referencia es el merge `ecc27b5fac49c6f8bbbcba118eef200b0bef28c0`. Se usa un perfil ficticio, fecha local congelada y transporte local controlado. Los scripts bloquean solicitudes a otros orígenes. El nombre de cada archivo de resultados identifica el motor y los JSON registran su versión.

## Qué se mide

| Recorrido | Verificación |
| --- | --- |
| Bienvenida y conversación de 18 turnos | Siete anchos (320, 375, 390, 430, 768, 1024 y 1440 px), Claro y Oscuro, texto a 100 y 200 %. Las medidas incluyen altura disponible, separación con la navegación, ancho de desborde, recortes horizontales de los textos, solapamientos del título y controles táctiles de 44 × 44 px. Tab mueve el foco a los botones con sus nombres accesibles, incluso si se muestran sólo los iconos. Las sugerencias deben poder recibir un toque en su centro después de desplazarse hasta ellas. |
| Preferencias y contraste | Movimiento reducido y contraste elevado en los dos motores. A 375 y 1440 se toma el color computado del texto y se compara con su fondo **pintado** en la misma posición, incluyendo gradientes y transparencias. Se distinguen los mínimos de texto, iconos y elementos deshabilitados. En Chrome se activa `prefers-reduced-transparency: reduce` mediante la emulación de medios y se comprueba que el navegador acepte la señal. |
| Lectura e historial | Recuperación del historial mientras cargan los objetivos. Error y reintento del contexto, estado de sólo lectura, regreso a hoy y cambio de pestaña. Una respuesta con 100 repeticiones llega mientras se lee más arriba. Se comprueban integridad del contenido, posición de desplazamiento y seguimiento del final cuando corresponde. |
| Estado vacío y compositor | La espera inicial de objetivos precede a la bienvenida. Se pulsa una sugerencia visible y se coteja el mensaje que recibe el transporte. Se conserva el mismo nodo al pasar a dos mensajes. Con una imagen sintética adjunta se verifican borrador, selección, foco y foto al cambiar el tamaño y el tema. |
| Teclado y propuestas | Se modela el viewport visual, una reserva segura inferior de 24 px y la rotación con teclado abierto, incluidos los pasos por 767/768 px. Se edita una propuesta, se cambian pestañas y se confirma una sola escritura. La sustitución por el recibo mide su posición respecto del lector o del mensaje que se estaba leyendo. |

A 320 × 568 px con texto al 200 %, Chrome midió en la base un encabezado de 219 px y un lector activo de 48 px. La base respetaba las áreas táctiles y no mostraba desborde horizontal en la matriz. [Medidas previas de Chrome](matriz-chrome-base.json) · [Medidas previas de WebKit](matriz-webkit-base.json)

## Resultados de la matriz

| Motor | Estados del candidato | Muestras de contraste | Cabecera / lector a 320 px y texto 200 % | Cabecera a 768 px y texto 100 % |
| --- | ---: | ---: | --- | --- |
| Chrome 158.0.8127.37 | 56 | 266 | 139 / 128 px | 73 px |
| WebKit 26.0 | 56 | 228 | 139 / 128 px | 72 px |

La conversación activa recuperó **80 px de lectura** en el caso más estrecho y con mayor tamaño de texto. En los 112 estados, la cabecera y sus acciones mantuvieron sus nombres y no se superpusieron. El desborde horizontal máximo fue 0 px. El contraste mínimo medido en texto habilitado e iconos fue **6,44:1** en ambos motores. No se detectaron recortes horizontales en los controles y textos medidos ni objetivos principales inferiores a 44 × 44 px. Abrir y recorrer la matriz produjo cero consultas al transporte de IA y cero escrituras de registro u objetivo. [Chrome](matriz-chrome.json) · [WebKit](matriz-webkit.json)

Ambos motores activaron y midieron el modo de contraste elevado. Chrome también activó la señal de transparencia reducida y el fondo del grupo de acciones pasó a sólido. En esta compilación de WebKit las consultas de reducción de transparencia no reconocieron `reduce` ni `no-preference`; la validación de esa preferencia del sistema queda para Safari.

## Resultados funcionales

| Caso | Chrome | WebKit |
| --- | --- | --- |
| Respuesta retenida mientras se lee más arriba | 150 → 150 px, 100 repeticiones íntegras | 150 → 150 px, 100 repeticiones íntegras |
| Respuesta seguida desde el final | Distancia al final de 0 px antes, durante la espera y al recibir | 0 px en los tres pasos |
| Historial, cambio de pestaña, foco y tema | Posición recuperada a 120 px | Posición recuperada a 120 px |
| Bienvenida, nueva conversación y sugerencia | Mismo editor al recibir el primer turno, foco en la observación tras empezar de nuevo y una consulta por toque | Mismo resultado |
| Adjunto, borrador y selección | Foto, texto, foco y selección 4–9 persisten al ampliar de 375 a 1024 px y cambiar de tema | Mismo resultado |
| Teclado, rotación, envío y propuesta | Reserva de navegación 0 al abrir el teclado, 2 px entre compositor y cápsula al cerrar, una escritura al confirmar y recibo a 0,25 px de lo esperado | Mismas reservas y única escritura, recibo a 0,125 px de lo esperado |

La pregunta que se lee en las sugerencias coincide con el nombre del botón y con el texto del envío simulado. La descripción accesible y el atributo `title` ya no repiten ese nombre. En el recorrido de lectura hubo cuatro consultas explícitas al transporte de prueba por motor. El escenario independiente de bienvenida agregó una consulta por motor. Recorrer observaciones, volver a hoy y abrir una nueva conversación generó cero consultas adicionales. La prueba de error usa una respuesta 503 sintética y el reintento recupera la respuesta. [Lectura Chrome](lectura-chrome.json) · [Lectura WebKit](lectura-webkit.json) · [Teclado y propuestas Chrome](coach-chromium-funcional.json) · [Teclado y propuestas WebKit](coach-webkit-funcional.json)

El caso de error y recuperación instantáneos después de haber subido a leer también se ejecutó sobre el merge integrado. Chrome acabó al final en ambas versiones. En WebKit el lector quedó lejos del final en ambas versiones, a 6395 px en la base y a 7050 px en la candidata al completar la recuperación. Ese caso se midió por separado del seguimiento empezado al final y de la respuesta tardía recibida durante la lectura. [Referencia Chrome](lectura-chrome-base.json) · [Referencia WebKit](lectura-webkit-base.json)

## Reproducción

Con Playwright, Chrome y el paquete WebKit disponibles en la instalación de QA, iniciar las fixtures de base y candidata en dos terminales.

```sh
node scripts/home-mobile/serve-qa.mjs --global --glass-coach-3a=before --port=5193
node scripts/home-mobile/serve-qa.mjs --global --glass-coach-3a=after --port=5194
```

Los siguientes comandos ejecutan un motor a la vez. Para WebKit, añadir `--webkit` explícitamente en cada invocación.

```sh
node scripts/fitness-global/coach-3a-layout.mjs --before
node scripts/fitness-global/coach-3a-layout.mjs
node scripts/fitness-global/coach-stage3.mjs --coach-3a
node scripts/fitness-global/liquid-glass-coach.mjs --coach-3a
```

Las pruebas de geometría se ejecutan en Windows con motores de escritorio. La superficie de teclado, la reserva segura y el toque son simulados. Quedan para dispositivos físicos el teclado real de iOS, las barras dinámicas, la cámara y una revisión con lector de pantalla. Las respuestas de la prueba son sintéticas; una conversación real con Gemini pertenece a otra validación.
