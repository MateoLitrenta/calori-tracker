# Apertura del teclado de Coach en Calori Lab

Prueba en la app instalada con Capacitor y teclado de iOS en un iPhone 17 Pro simulado con iOS 26.5. Se usó la misma cuenta sintética para la base y el candidato. Ambos paquetes compartieron el binario nativo de 8A y se reconstruyeron con su propio bundle web de laboratorio. XCTest tocó el campo y escribió el borrador con el teclado del simulador. Un observador temporal registró rectángulos de WKWebView en cada cuadro de animación y tomó muestras periódicas entre eventos. El registro incluye sólo medidas, foco y longitud del borrador. [Mediciones por apertura y cierre](ios/keyboard-measurements.json)

## Reproducción y corrección

Al abrir el teclado, iOS redujo el área visible de 874 a 498 px y desplazó el documento 376 px. En una de tres aperturas de la base del PR #123 el desplazamiento ya había ocurrido, mientras las dos variables que anclaban la aplicación y el shell de Coach seguían en 0. En esa muestra la cabecera pasó de y=62 a y=−314 y el campo de escritura apareció transitoriamente en y=65–109. El siguiente estado medido lo devolvió a y=441–485. El candidato con los ajustes visuales reprodujo el mismo salto en una de tres aperturas antes de aplicar la corrección de anclaje.

En el teléfono simulado Coach quedó a cargo de su anclaje mientras está abierto. El shell de iOS sigue el desplazamiento del documento aunque el evento de visualViewport todavía no haya llegado y actualiza el marco durante la transición. La corrección se limita a Coach dentro de la app nativa iOS. La regresión simula el orden de eventos observado y comprueba el foco y el borrador. [Prueba de viewport](../../../tests/coach-viewport.test.mjs)

| Momento | Área visible | Cabecera, y | Campo, y |
| --- | ---: | ---: | ---: |
| Antes de abrir | 874 px | 62 px | 703–747 px |
| Muestra transitoria de la base | 498 px | −314 px | 65–109 px |
| Teclado abierto, corrección instalada | 498 px | 62 px | 441–485 px |
| Después de cerrar, corrección instalada | 874 px | 62 px | 703–747 px |

En seis aperturas y seis cierres con la corrección, la cabecera se mantuvo en y=62 durante los cuadros observados. El campo quedó a 13 px del final del área visible con el teclado abierto, conservó el foco durante la edición y conservó el borrador al cerrar y reabrir. [Capturas antes, durante y después](ios/coach-keyboard.webp)

## Verificación web de Coach

En Chromium a 1440 × 900, el compositor quedó en y=649 durante carga y bienvenida en ambos temas y pasó a y=811 cuando comenzó la conversación. La prueba verificó el mismo campo enfocado al enviar desde el teclado, el borrador, la foto adjunta, la selección de texto y la restauración de lectura. A 375 × 812 quedó en y=669 al abrir la pantalla, y la distancia entre sugerencias y compositor pasó de 108 a 16 px. El resumen de escritorio pasó de 229 a 187 px de alto. Estas medidas corresponden al navegador. [Mediciones web](ios/coach-web-measurements.json) · [Guion de Coach](../../../scripts/fitness-global/coach-3e-opening.mjs)
