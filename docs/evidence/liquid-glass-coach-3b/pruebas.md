# Compositor 3B · Navegadores y accesibilidad

Las fixtures sirven la aplicación en localhost con una cuenta y registros sintéticos. El compositor, la codificación del adjunto, el cliente HTTP y el procesamiento del resultado son código de la aplicación. El servidor sustituye la sesión y las respuestas en memoria. Los informes guardan tipos de operación, medidas y contadores. [Diagnóstico del audio](audio.md)

## Cómo se mide

- El árbol de referencia es `e3d51bc374cc1a13b878ec3ae0bd1a065f4aa882`. La matriz utiliza 320, 375, 390, 430, 768, 1024 y 1440 px. Incluye una conversación vacía, una corta con dos turnos y otra de 18 con un borrador de 24 líneas. Se comprueban Claro y Oscuro con texto al 100 % y al 200 %. La ampliación duplica el tamaño efectivo de la fuente de cada elemento, incluidas las declaraciones fijas en px, manteniendo el ancho de la ventana.
- La geometría mide altura de lectura, dimensiones del editor, espacio hasta la cápsula inferior, desborde horizontal, intersecciones y áreas táctiles. El texto extenso puede seguir desplazándose dentro del editor. La inspección de las sugerencias toma en cuenta su propio contenedor desplazable.
- El contraste se mide con los colores computados de texto e iconos sobre píxeles del fondo renderizado en los mismos puntos. Se incluyen los estados de foco, controles activos y deshabilitados, contraste elevado y transparencia reducida en el motor que reconoce esa consulta.
- Los recorridos de teclado crean un contexto táctil con `VisualViewport` sintético, una reserva inferior de 24 px y cambios de orientación que cruzan los 767/768 px. Se comprueban el foco, el punto visible de la conversación, la accesibilidad de Enviar, la desaparición y recuperación de la navegación y el reemplazo de una propuesta por su recibo.
- Los fallos controlados de voz utilizan `MediaRecorder` y pistas sintéticas con eventos, y una respuesta de transcripción configurable. Las fotos proceden de un lienzo local. Se distinguen las solicitudes explícitas de transcripción de una consulta de chat y de una escritura de registro.

## Referencia de 3A

A 320 px con texto al 200 %, la referencia dejaba 153 px de ancho para escribir. «Mi consulta» requería 40 px de desplazamiento interno en Chrome. Al abrir la vista y salir a Datos antes de enviar, se perdían la foto, el borrador y la selección. Al volver de Historial, el día anterior ya era de solo lectura. [Geometría Chrome](matriz-chrome-base.json) · [Geometría WebKit](matriz-webkit-base.json)

Se reprodujeron dos fallos locales de grabación en ambos motores. Cuando la pista emitía `ended` con bytes parciales, el estado visual seguía grabando. Cuando un grabador ya inactivo emitía `error` sin otro `stop`, el dictado tampoco se recuperaba. En esos casos el transporte recibió cero solicitudes. La desconexión de red y un 502 devolvieron el mensaje genérico del asistente. Los casos de 401 y 429 produjeron los mensajes específicos de sesión y cuota. [Voz y adjuntos, referencia Chrome](multimodal-chrome-base.json) · [Referencia WebKit](multimodal-webkit-base.json)

## Recorridos del candidato

| Motor | Matriz general | Estados adicionales a 320 px | Muestras de contraste | Mínimo de texto / de iconos habilitados |
| --- | ---: | ---: | ---: | --- |
| Chrome 158.0.8127.37 | 84/84 | 6/6 | 112 | 6,44:1 / 5,81:1 |
| WebKit 26.0 | 84/84 | 6/6 | 102 | 6,44:1 / 5,81:1 |

El desborde horizontal máximo fue 0 px. En las 168 combinaciones de la matriz las áreas de los controles principales alcanzaron al menos 44 × 44 px. El borrador corto y el placeholder caben sin scroll interno en las 112 combinaciones de texto corto o vacío. Ambos motores verificaron la preferencia de movimiento reducido y los controles sólidos con contraste elevado. Chrome verificó la superficie sólida con transparencia reducida. La compilación de WebKit para Windows no reconoció la consulta de transparencia reducida. [Matriz Chrome](matriz-chrome.json) · [Matriz WebKit](matriz-webkit.json)

### Controles y lector con texto ampliado

A 320 × 568 px y texto al 200 %, el placeholder y la consulta corta caben en un editor de 292 × 66 px. Las herramientas se sitúan debajo y el borrador extenso tiene desplazamiento propio. Esta composición ensancha el campo y reduce la altura del lector en el caso extremo. Las pruebas independientes de herramientas arrojaron los mismos valores en Claro y Oscuro, en ambos motores.

| Estado a 320 px y 200 % | Lector visible | Separación entre pie y cápsula |
| --- | ---: | ---: |
| Sugerencias desplegadas | 20 px | 2 px |
| Foto adjunta y borrador de 15 líneas | 24 px | 2 px |
| Grabando | 86 px | 2 px |

La primera versión del desplegable ocupaba 39 px de la cápsula con texto al 200 %. Limitar la altura de su lista en las pantallas bajas permitió recuperar los controles. En el escenario más estrecho conviene plegar las sugerencias para volver a leer un párrafo entero. El recorrido alcanza cada pregunta desplazando la lista y comprueba el control en el punto de contacto. [Controles Chrome](controles-chrome.json) · [Controles WebKit](controles-webkit.json)

### Redimensionamiento durante la edición

En el desarrollo se reprodujo el aviso nativo `ResizeObserver loop completed with undelivered notifications.` al pasar de 768 a 1024 px en WebKit con un borrador de dos líneas seleccionado. El texto y la posición de lectura sobrevivieron. El observador ahora agrupa los cambios de ancho o tipografía y mide el editor en el siguiente fotograma. Las pulsaciones siguen actualizando el tamaño inmediatamente.

La prueba focalizada escucha eventos de error de `window` y comprueba el contador en escritura, cuatro cambios de ancho, texto al 200 % y vuelta al 100 %, desenfoque, reenfoque y regreso desde Datos. Después simula el rechazo de una petición de chat y un reintento explícito. En el candidato corregido, Chrome y dos ejecuciones consecutivas de WebKit completaron los 12 pasos con cero avisos. El lector volvió a 160 px y la selección permaneció en 6–12. Hubo dos intentos de transporte, una respuesta completada y cero escrituras. El borrador sobrevivió al rechazo y quedó vacío tras el éxito. [Recorrido Chrome](reflow-chrome.json) · [Recorrido WebKit](reflow-webkit.json)

### Teclado y modalidades

Con la zona segura simulada en 24 px, el teclado eliminó la reserva de navegación y conservó el lector en 240 px al rotar por 667, 768 y 767 px y volver a 375. El cursor y el texto permanecieron en su lugar. Al cerrar el teclado quedó una separación de 2 px entre compositor y cápsula, y 8 px hasta el aviso. La confirmación deliberada produjo una escritura sintética por tema. El recibo quedó a 0,25 px de la posición esperada en Chrome y 0,125 px en WebKit. [Chrome táctil](coach-chromium-funcional.json) · [WebKit táctil](coach-webkit-funcional.json)

| Caso | Resultado observado en Chrome y WebKit |
| --- | --- |
| Adjuntar y quitar una foto mientras se lee más arriba | El punto de lectura se mantuvo en 160 px al adjuntar, quitar y recibir una respuesta tardía. El menú de cámara/galería admitió flechas, Fin y Escape. La denegación de cámara devolvió el control y la selección de un HEIC conservó la foto válida anterior. |
| Borrador con foto | Cambiar de tema y pasar de móvil a escritorio conservó el nodo, texto, selección y adjunto. Tras Datos → Coach se recuperaron el texto, la foto y el rango de caracteres 3–8, sin abrir el teclado. La fecha histórica quedó en modo de solo lectura. Volver a hoy recuperó el borrador. |
| Error con consulta de imagen | El 503 dejó disponibles texto y foto. Hubo un envío con fallo, un segundo al pulsar Enviar y un tercero al elegir explícitamente una sugerencia. La sugerencia envió su pregunta completa y mantuvo el borrador independiente. |
| Permiso y captura | La denegación conservó el borrador. Cancelar liberó la pista y no realizó una transcripción. Tanto la desconexión del dispositivo con bytes parciales como el error de un grabador inactivo permitieron volver a dictar. Se abrieron ocho grabadores sintéticos por motor en este recorrido. Quedaron cero pistas vivas. |
| Transporte y recuperación | La prueba desconectó el transporte y simuló 401, 429 y 502 por separado. Después de cada error, el texto escrito siguió disponible. Una transcripción controlada correcta agregó el texto al borrador y dejó el envío a cargo del usuario. |
| Respuesta de voz tardía | Al salir a Perfil y volver al Coach antes de recibir la transcripción, su llegada conservó el foco y el texto de la vista recuperada. Cambiar de cuenta empezó con el editor vacío. Nueva conversación también borró el borrador del día. |

Estos recorridos de texto, imagen y audio tuvieron cero escrituras de registro, objetivo o perfil y cero accesos externos. Las confirmaciones explícitas que sí escriben una vez se prueban por separado en el recorrido de teclado y propuestas. [Multimodal Chrome](multimodal-chrome.json) · [Multimodal WebKit](multimodal-webkit.json)

## Reproducción

Con los motores Playwright, Chrome y FFmpeg de la instalación de QA, iniciar las dos fixtures en terminales independientes.

```sh
node scripts/home-mobile/serve-qa.mjs --global --glass-coach-3b=before --port=5193
node scripts/home-mobile/serve-qa.mjs --global --glass-coach-3b=after --port=5194
```

Ejecutar un motor a la vez. Agregar `--webkit` para usar WebKit. La matriz y los errores de captura también permiten `--before` para medir el merge anterior.

```sh
node scripts/fitness-global/coach-3b-layout.mjs
node scripts/fitness-global/coach-3b-layout.mjs --tools
node scripts/fitness-global/coach-3b-layout.mjs --reflow
node scripts/fitness-global/coach-3b-media.mjs
node scripts/fitness-global/liquid-glass-coach.mjs --coach-3b
```

Los recorridos verifican la aplicación con entradas y servicios simulados. Quedan para un iPhone físico el enrutamiento real de AirPods u otro micrófono, los permisos del sistema, las interrupciones del SO, VoiceOver, las barras y el teclado nativos y la preferencia de transparencia reducida en Safari. La calidad de transcripción del proveedor y la causa del incidente personal requieren una prueba autorizada independiente.
