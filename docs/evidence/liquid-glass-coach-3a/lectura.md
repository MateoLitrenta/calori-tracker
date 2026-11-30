# Lectura e historial del Coach

## Qué se encontró en la referencia

Se revisó el árbol integrado `ecc27b5fac49c6f8bbbcba118eef200b0bef28c0`. El marco del lector, la observación plegada y el compositor comparten un máximo de 54 rem (864 px con la fuente base). Dentro de ese marco, la burbuja de escritorio admitía hasta 640 px que incluían dos bordes y 30 px de relleno. El texto normal usaba 15 px en escritorio y 14 px en móvil. El encabezado y los párrafos de una misma respuesta se distinguían principalmente por el peso.

En móvil, el avatar de ambos autores desaparecía y se conservaban las superficies y la alineación a izquierda o derecha. En escritorio, cada respuesta del asistente repetía el símbolo de Calori. El historial nativo ocupaba una franja en el ancho exterior del Coach. Abrir el selector desde una fecha pasada añadía una segunda franja con el modo de lectura y el regreso a hoy. [Capturas y medidas de la experiencia anterior](../coach-noviembre/README.md)

En la referencia, el marco de 864 px contenía un párrafo útil de 608 px a 1440. A 768 el marco medía 454 px, pero el espacio restante para el párrafo era de 332,5 px por los márgenes, el avatar y el relleno. A 375, el párrafo ocupaba 321 px. Las tres mediciones se repitieron en Claro y Oscuro. Sobre la misma frase sintética, la primera línea contenía respectivamente 93, 42 y 42 caracteres. Un ancho en píxeles no determina por sí solo la longitud percibida de una línea. [Tipografía en Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/typography)

## Elementos que mantienen la posición

El lector es el único contenedor de mensajes desplazable. Un `ResizeObserver` observa la caja del lector y su contenido. La suscripción de la conversación captura la distancia al final antes de insertar una respuesta. El mapa por cuenta y fecha conserva la posición al volver desde otra pestaña. La reserva temporal al reemplazar la propuesta por un recibo pertenece a `createCoachConfirmationViewport`. Las propuestas mantienen sus identificadores y el ajuste de la zona de edición continúa usando los controles originales. El selector de historial queda fuera del registro anunciado por el lector de pantalla.

## Composición elegida

Los mensajes normales del Coach se leen sobre el fondo de la página. Una firma breve identifica al autor en los dos tamaños de pantalla. Los títulos utilizan la familia condensada de Calori. Párrafos, números, listas y enlaces usan la familia de texto de la aplicación. El cuerpo es de 1 rem con interlineado de 1,62. Cada turno tiene un nombre accesible, «Coach» o «Vos». La persona que usa un lector de pantalla puede distinguir a los autores incluso cuando el avatar está oculto.

El mensaje del usuario se alinea a la derecha. Su fondo incorpora un 8 % del naranja en la superficie secundaria. Tres esquinas comparten el radio de tarjeta y la esquina superior derecha utiliza el radio pequeño. Las respuestas estructuradas y los recibos conservan su composición. El estado de espera muestra «Coach está respondiendo» únicamente durante la operación existente. Los errores de envío continúan mostrando su mensaje completo en el historial. Las tres marcas de espera respetan la preferencia de movimiento reducido.

La voz del usuario y la firma permiten distinguir los turnos sin una hilera de logos. A 1440, la prosa ocupa hasta 64 ch dentro del marco de 54 rem. A 768 el texto gana espacio lateral al aprovechar el ancho previamente ocupado por el avatar y el relleno de la burbuja.

| Ancho de pantalla | Ancho del marco | Párrafo anterior / 3A | Caracteres en la primera línea anterior / 3A | Interlineado anterior / 3A |
| --- | --- | --- | --- | --- |
| 375 px | 375 px | 321 / 347 px | 42 / 42 | 22,68 / 25,92 px |
| 768 px | 454 px | 332,5 / 444 px | 42 / 62 | 24,75 / 25,92 px |
| 1440 px | 864 px | 608 / 552 px | 93 / 79 | 24,75 / 25,92 px |

La medida de caracteres corresponde a la primera línea de la misma frase en español, sobre la misma fuente instalada. Cambia con las palabras y la fuente del dispositivo. Las medidas en Chrome 158.0.8127.37 coincidieron entre Claro y Oscuro. La prueba incluyó un identificador de 120 cifras, enlaces, varios párrafos, una lista, énfasis y un mensaje largo del usuario. El desborde horizontal del lector y el del párrafo fueron de 0 px en los seis casos.

## Historial y foco

La fecha, la indicación «Solo lectura» y el regreso a hoy comparten una superficie en el flujo de la página. Cuando se abre Historial, el selector nativo recibe el foco. El contenedor tiene radio 20 px, trazo de 1 px y relleno de 5 px. Su control interior deriva un radio de 14 px de esas medidas. El selector utiliza el acabado de los controles de cabecera, con su alternativa sólida. Escape cierra el selector y devuelve el foco al disparador. Al elegir otro día, la vista nueva recibe el foco en Historial o en Volver a hoy cuando una propuesta pendiente inhabilita el primero.

El recorrido usado en cada ancho y tema verificó fecha anterior, modo de lectura, regreso a hoy, nombre del autor, jerarquía semántica y contenido Markdown. Los contadores de consultas de IA, escrituras y solicitudes externas quedaron en cero. Las medidas proceden del navegador con servicios sintéticos. La lectura con VoiceOver y el comportamiento del selector nativo en Safari de un iPhone físico quedan pendientes.

Con las dos fixtures del informe principal ejecutándose en 5193 y 5194, repetir:

```sh
node scripts/fitness-global/coach-3a-reading.mjs --before --results=../coach-3a-reading-base.json
node scripts/fitness-global/coach-3a-reading.mjs --results=../coach-3a-reading-final.json
```
