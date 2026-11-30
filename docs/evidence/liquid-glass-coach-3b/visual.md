# Compositor 3B · Estudio y evidencia visual

La referencia es el merge de Coach 3A, `e3d51bc374cc1a13b878ec3ae0bd1a065f4aa882`. Se capturaron ambos lados en la aplicación con datos de prueba, el mismo historial, el mismo borrador y controles reales del compositor. Los encuadres completos miden 375 × 812 y 1440 × 900 píxeles CSS. El selector de tema está en Sistema, con preferencia del navegador Claro u Oscuro.

## Comparación previa a la implementación

Las tres exploraciones son recortes del compositor en la aplicación integrada. Se aplicó una hoja de estilos temporal por alternativa con el mismo texto, imagen y estado real de la interfaz. La imagen sale de una fixture PNG y el navegador recibe eventos simulados de micrófono. Elegir A, B o C no envió consultas ni escribió registros.

| Estado | 375 claro | 375 oscuro | 1440 claro | 1440 oscuro |
| --- | --- | --- | --- | --- |
| Escritura | [A](estudio/375-light-escribir-a.png) · [B](estudio/375-light-escribir-b.png) · [C](estudio/375-light-escribir-c.png) | [A](estudio/375-dark-escribir-a.png) · [B](estudio/375-dark-escribir-b.png) · [C](estudio/375-dark-escribir-c.png) | [A](estudio/1440-light-escribir-a.png) · [B](estudio/1440-light-escribir-b.png) · [C](estudio/1440-light-escribir-c.png) | [A](estudio/1440-dark-escribir-a.png) · [B](estudio/1440-dark-escribir-b.png) · [C](estudio/1440-dark-escribir-c.png) |
| Foto junto al texto | [A](estudio/375-light-foto-a.png) · [B](estudio/375-light-foto-b.png) · [C](estudio/375-light-foto-c.png) | [A](estudio/375-dark-foto-a.png) · [B](estudio/375-dark-foto-b.png) · [C](estudio/375-dark-foto-c.png) | [A](estudio/1440-light-foto-a.png) · [B](estudio/1440-light-foto-b.png) · [C](estudio/1440-light-foto-c.png) | [A](estudio/1440-dark-foto-a.png) · [B](estudio/1440-dark-foto-b.png) · [C](estudio/1440-dark-foto-c.png) |
| Grabación | [A](estudio/375-light-dictar-a.png) · [B](estudio/375-light-dictar-b.png) · [C](estudio/375-light-dictar-c.png) | [A](estudio/375-dark-dictar-a.png) · [B](estudio/375-dark-dictar-b.png) · [C](estudio/375-dark-dictar-c.png) | [A](estudio/1440-light-dictar-a.png) · [B](estudio/1440-light-dictar-b.png) · [C](estudio/1440-light-dictar-c.png) | [A](estudio/1440-dark-dictar-a.png) · [B](estudio/1440-dark-dictar-b.png) · [C](estudio/1440-dark-dictar-c.png) |

En A, el contorno mínimo da aire al texto. El foco rectangular del campo interior sigue siendo visible dentro de la cápsula y Enviar tiene poco peso al lado del micrófono. En B, el realce del botón facilita reconocer cuándo se puede enviar. Sin embargo, el adjunto se presenta en una segunda superficie con su propio reflejo y todos los controles reciben sombras. En C, el adjunto comparte la superficie de la consulta. Durante el dictado desaparece la fila de escritura inactiva, que en las otras alternativas sigue ocupando espacio en escritorio.

La selección combina la integración multimodal de C con el realce del envío de B. Para leer una consulta extensa importa que el borde y la sombra hagan reconocible el contenedor, mientras el texto permanece sobre una base estable en ambos temas.

En el primer candidato, el foco dibujaba dos líneas paralelas y una frase de prueba hacía pasar los controles a una segunda fila. A 375 px, la versión final indica el foco del campo con un solo contorno. «Quiero revisar mi almuerzo» cabe en dos líneas y comparte la fila con los controles. Un texto largo gana una fila separada. En Claro y Oscuro, la foto añade una banda dentro de la consulta, y el dictado reúne tiempo, Cancelar y Finalizar en una sola fila. La toma con teclado permite ver el foco en Finalizar y el reloj tras el primer segundo.

## Comparativas

| Estado | 375 claro | 375 oscuro | 1440 claro | 1440 oscuro |
| --- | --- | --- | --- | --- |
| Vacío en conversación | [Antes](antes/375-light-vacio.jpg) · [Después](despues/375-light-vacio.jpg) | [Antes](antes/375-dark-vacio.jpg) · [Después](despues/375-dark-vacio.jpg) | [Antes](antes/1440-light-vacio.jpg) · [Después](despues/1440-light-vacio.jpg) | [Antes](antes/1440-dark-vacio.jpg) · [Después](despues/1440-dark-vacio.jpg) |
| Foco en escritura | [Antes](antes/375-light-foco.jpg) · [Después](despues/375-light-foco.jpg) | [Antes](antes/375-dark-foco.jpg) · [Después](despues/375-dark-foco.jpg) | [Antes](antes/1440-light-foco.jpg) · [Después](despues/1440-light-foco.jpg) | [Antes](antes/1440-dark-foco.jpg) · [Después](despues/1440-dark-foco.jpg) |
| Consulta corta | [Antes](antes/375-light-escribir.jpg) · [Después](despues/375-light-escribir.jpg) | [Antes](antes/375-dark-escribir.jpg) · [Después](despues/375-dark-escribir.jpg) | [Antes](antes/1440-light-escribir.jpg) · [Después](despues/1440-light-escribir.jpg) | [Antes](antes/1440-dark-escribir.jpg) · [Después](despues/1440-dark-escribir.jpg) |
| Consulta extensa con scroll interior | [Antes](antes/375-light-extenso.jpg) · [Después](despues/375-light-extenso.jpg) | [Antes](antes/375-dark-extenso.jpg) · [Después](despues/375-dark-extenso.jpg) | [Antes](antes/1440-light-extenso.jpg) · [Después](despues/1440-light-extenso.jpg) | [Antes](antes/1440-dark-extenso.jpg) · [Después](despues/1440-dark-extenso.jpg) |
| Sugerencias desplegadas | [Antes](antes/375-light-sugerencias.jpg) · [Después](despues/375-light-sugerencias.jpg) | [Antes](antes/375-dark-sugerencias.jpg) · [Después](despues/375-dark-sugerencias.jpg) | [Antes](antes/1440-light-sugerencias.jpg) · [Después](despues/1440-light-sugerencias.jpg) | [Antes](antes/1440-dark-sugerencias.jpg) · [Después](despues/1440-dark-sugerencias.jpg) |
| Cámara y galería | [Antes](antes/375-light-camara-galeria.jpg) · [Después](despues/375-light-camara-galeria.jpg) | [Antes](antes/375-dark-camara-galeria.jpg) · [Después](despues/375-dark-camara-galeria.jpg) | [Antes](antes/1440-light-camara-galeria.jpg) · [Después](despues/1440-light-camara-galeria.jpg) | [Antes](antes/1440-dark-camara-galeria.jpg) · [Después](despues/1440-dark-camara-galeria.jpg) |
| Cámara esperando permiso | [Antes](antes/375-light-camara-abriendo.jpg) · [Después](despues/375-light-camara-abriendo.jpg) | [Antes](antes/375-dark-camara-abriendo.jpg) · [Después](despues/375-dark-camara-abriendo.jpg) | [Antes](antes/1440-light-camara-abriendo.jpg) · [Después](despues/1440-light-camara-abriendo.jpg) | [Antes](antes/1440-dark-camara-abriendo.jpg) · [Después](despues/1440-dark-camara-abriendo.jpg) |
| Cámara lista, fuente de video sintética | [Antes](antes/375-light-camara-lista.jpg) · [Después](despues/375-light-camara-lista.jpg) | [Antes](antes/375-dark-camara-lista.jpg) · [Después](despues/375-dark-camara-lista.jpg) | [Antes](antes/1440-light-camara-lista.jpg) · [Después](despues/1440-light-camara-lista.jpg) | [Antes](antes/1440-dark-camara-lista.jpg) · [Después](despues/1440-dark-camara-lista.jpg) |
| Captura de cámara en la consulta | [Antes](antes/375-light-captura.jpg) · [Después](despues/375-light-captura.jpg) | [Antes](antes/375-dark-captura.jpg) · [Después](despues/375-dark-captura.jpg) | [Antes](antes/1440-light-captura.jpg) · [Después](despues/1440-light-captura.jpg) | [Antes](antes/1440-dark-captura.jpg) · [Después](despues/1440-dark-captura.jpg) |
| Adjunto de galería | [Antes](antes/375-light-foto.jpg) · [Después](despues/375-light-foto.jpg) | [Antes](antes/375-dark-foto.jpg) · [Después](despues/375-dark-foto.jpg) | [Antes](antes/1440-light-foto.jpg) · [Después](despues/1440-light-foto.jpg) | [Antes](antes/1440-dark-foto.jpg) · [Después](despues/1440-dark-foto.jpg) |
| Texto y foto | [Antes](antes/375-light-texto-foto.jpg) · [Después](despues/375-light-texto-foto.jpg) | [Antes](antes/375-dark-texto-foto.jpg) · [Después](despues/375-dark-texto-foto.jpg) | [Antes](antes/1440-light-texto-foto.jpg) · [Después](despues/1440-light-texto-foto.jpg) | [Antes](antes/1440-dark-texto-foto.jpg) · [Después](despues/1440-dark-texto-foto.jpg) |
| Esperando permiso de micrófono | [Antes](antes/375-light-permiso.jpg) · [Después](despues/375-light-permiso.jpg) | [Antes](antes/375-dark-permiso.jpg) · [Después](despues/375-dark-permiso.jpg) | [Antes](antes/1440-light-permiso.jpg) · [Después](despues/1440-light-permiso.jpg) | [Antes](antes/1440-dark-permiso.jpg) · [Después](despues/1440-dark-permiso.jpg) |
| Grabación activa | [Antes](antes/375-light-dictar.jpg) · [Después](despues/375-light-dictar.jpg) | [Antes](antes/375-dark-dictar.jpg) · [Después](despues/375-dark-dictar.jpg) | [Antes](antes/1440-light-dictar.jpg) · [Después](despues/1440-light-dictar.jpg) | [Antes](antes/1440-dark-dictar.jpg) · [Después](despues/1440-dark-dictar.jpg) |
| Transcripción pendiente | [Antes](antes/375-light-transcribiendo.jpg) · [Después](despues/375-light-transcribiendo.jpg) | [Antes](antes/375-dark-transcribiendo.jpg) · [Después](despues/375-dark-transcribiendo.jpg) | [Antes](antes/1440-light-transcribiendo.jpg) · [Después](despues/1440-light-transcribiendo.jpg) | [Antes](antes/1440-dark-transcribiendo.jpg) · [Después](despues/1440-dark-transcribiendo.jpg) |
| Texto transcrito disponible | [Antes](antes/375-light-transcripcion.jpg) · [Después](despues/375-light-transcripcion.jpg) | [Antes](antes/375-dark-transcripcion.jpg) · [Después](despues/375-dark-transcripcion.jpg) | [Antes](antes/1440-light-transcripcion.jpg) · [Después](despues/1440-light-transcripcion.jpg) | [Antes](antes/1440-dark-transcripcion.jpg) · [Después](despues/1440-dark-transcripcion.jpg) |
| Permiso de micrófono denegado | [Antes](antes/375-light-denegado.jpg) · [Después](despues/375-light-denegado.jpg) | [Antes](antes/375-dark-denegado.jpg) · [Después](despues/375-dark-denegado.jpg) | [Antes](antes/1440-light-denegado.jpg) · [Después](despues/1440-light-denegado.jpg) | [Antes](antes/1440-dark-denegado.jpg) · [Después](despues/1440-dark-denegado.jpg) |
| Cuota de dictado agotada | [Antes](antes/375-light-cuota.jpg) · [Después](despues/375-light-cuota.jpg) | [Antes](antes/375-dark-cuota.jpg) · [Después](despues/375-dark-cuota.jpg) | [Antes](antes/1440-light-cuota.jpg) · [Después](despues/1440-light-cuota.jpg) | [Antes](antes/1440-dark-cuota.jpg) · [Después](despues/1440-dark-cuota.jpg) |
| Conexión interrumpida en el dictado | [Antes](antes/375-light-sin-conexion.jpg) · [Después](despues/375-light-sin-conexion.jpg) | [Antes](antes/375-dark-sin-conexion.jpg) · [Después](despues/375-dark-sin-conexion.jpg) | [Antes](antes/1440-light-sin-conexion.jpg) · [Después](despues/1440-light-sin-conexion.jpg) | [Antes](antes/1440-dark-sin-conexion.jpg) · [Después](despues/1440-dark-sin-conexion.jpg) |
| Consulta enviada y respuesta en espera | [Antes](antes/375-light-esperando.jpg) · [Después](despues/375-light-esperando.jpg) | [Antes](antes/375-dark-esperando.jpg) · [Después](despues/375-dark-esperando.jpg) | [Antes](antes/1440-light-esperando.jpg) · [Después](despues/1440-light-esperando.jpg) | [Antes](antes/1440-dark-esperando.jpg) · [Después](despues/1440-dark-esperando.jpg) |
| Propuesta pendiente | [Antes](antes/375-light-propuesta.jpg) · [Después](despues/375-light-propuesta.jpg) | [Antes](antes/375-dark-propuesta.jpg) · [Después](despues/375-dark-propuesta.jpg) | [Antes](antes/1440-light-propuesta.jpg) · [Después](despues/1440-light-propuesta.jpg) | [Antes](antes/1440-dark-propuesta.jpg) · [Después](despues/1440-dark-propuesta.jpg) |
| Conversación histórica | [Antes](antes/375-light-historica.jpg) · [Después](despues/375-light-historica.jpg) | [Antes](antes/375-dark-historica.jpg) · [Después](despues/375-dark-historica.jpg) | [Antes](antes/1440-light-historica.jpg) · [Después](despues/1440-light-historica.jpg) | [Antes](antes/1440-dark-historica.jpg) · [Después](despues/1440-dark-historica.jpg) |
| Bienvenida de hoy | [Antes](antes/375-light-bienvenida.jpg) · [Después](despues/375-light-bienvenida.jpg) | [Antes](antes/375-dark-bienvenida.jpg) · [Después](despues/375-dark-bienvenida.jpg) | [Antes](antes/1440-light-bienvenida.jpg) · [Después](despues/1440-light-bienvenida.jpg) | [Antes](antes/1440-dark-bienvenida.jpg) · [Después](despues/1440-dark-bienvenida.jpg) |
| 18 mensajes a mitad de lectura, con foto y texto | [Antes](antes/375-light-conversacion-extensa.jpg) · [Después](despues/375-light-conversacion-extensa.jpg) | [Antes](antes/375-dark-conversacion-extensa.jpg) · [Después](despues/375-dark-conversacion-extensa.jpg) | [Antes](antes/1440-light-conversacion-extensa.jpg) · [Después](despues/1440-light-conversacion-extensa.jpg) | [Antes](antes/1440-dark-conversacion-extensa.jpg) · [Después](despues/1440-dark-conversacion-extensa.jpg) |
| Detalle de escritura en foco | [Antes](antes/375-light-escribir-detalle.png) · [Después](despues/375-light-escribir-detalle.png) | [Antes](antes/375-dark-escribir-detalle.png) · [Después](despues/375-dark-escribir-detalle.png) | [Antes](antes/1440-light-escribir-detalle.png) · [Después](despues/1440-light-escribir-detalle.png) | [Antes](antes/1440-dark-escribir-detalle.png) · [Después](despues/1440-dark-escribir-detalle.png) |
| Detalle de foto y comentario | [Antes](antes/375-light-texto-foto-detalle.png) · [Después](despues/375-light-texto-foto-detalle.png) | [Antes](antes/375-dark-texto-foto-detalle.png) · [Después](despues/375-dark-texto-foto-detalle.png) | [Antes](antes/1440-light-texto-foto-detalle.png) · [Después](despues/1440-light-texto-foto-detalle.png) | [Antes](antes/1440-dark-texto-foto-detalle.png) · [Después](despues/1440-dark-texto-foto-detalle.png) |
| Detalle de dictado | [Antes](antes/375-light-dictar-detalle.png) · [Después](despues/375-light-dictar-detalle.png) | [Antes](antes/375-dark-dictar-detalle.png) · [Después](despues/375-dark-dictar-detalle.png) | [Antes](antes/1440-light-dictar-detalle.png) · [Después](despues/1440-light-dictar-detalle.png) | [Antes](antes/1440-dark-dictar-detalle.png) · [Después](despues/1440-dark-dictar-detalle.png) |
| Dictado abierto con teclado | [Antes](antes/375-light-dictado-teclado.jpg) · [Después](despues/375-light-dictado-teclado.jpg) | [Antes](antes/375-dark-dictado-teclado.jpg) · [Después](despues/375-dark-dictado-teclado.jpg) | [Antes](antes/1440-light-dictado-teclado.jpg) · [Después](despues/1440-light-dictado-teclado.jpg) | [Antes](antes/1440-dark-dictado-teclado.jpg) · [Después](despues/1440-dark-dictado-teclado.jpg) |
| Envío de foto y texto rechazado por el transporte | [Antes](antes/375-light-envio-fallido.jpg) · [Después](despues/375-light-envio-fallido.jpg) | [Antes](antes/375-dark-envio-fallido.jpg) · [Después](despues/375-dark-envio-fallido.jpg) | [Antes](antes/1440-light-envio-fallido.jpg) · [Después](despues/1440-light-envio-fallido.jpg) | [Antes](antes/1440-dark-envio-fallido.jpg) · [Después](despues/1440-dark-envio-fallido.jpg) |

La prueba de envío de texto con foto recibe un 503 local. En la candidata comprueba que el mensaje y el adjunto sigan disponibles y que el transporte registre un único intento. La segunda solicitud ocurre al pulsar Enviar de nuevo. En la referencia hizo falta volver a cargar ambos antes de reintentar.

## Grabaciones

| Recorrido móvil | Referencia integrada | Candidata |
| --- | --- | --- |
| Escribir, abrir opciones de foto, adjuntar, quitar, enviar y esperar respuesta | [Antes](antes/foto-y-texto.webm) | [Después](despues/foto-y-texto.webm) |
| Solicitar permiso, grabar, finalizar dictado, esperar transcripción y revisar texto editable | [Antes](antes/dictado-y-transcripcion.webm) | [Después](despues/dictado-y-transcripcion.webm) |
| Conservar el borrador tras denegar permiso al micrófono y reintentar el dictado | [Antes](antes/permiso-y-reintento.webm) | [Después](despues/permiso-y-reintento.webm) |

La grabación de pantalla empieza con la interfaz cargada y la preferencia de movimiento normal. Cada recorrido produce una solicitud explícita al transporte simulado. Los videos no contienen sonido personal.

## Cómo reproducir la galería

Con las dependencias del repositorio y la instalación de QA de Playwright disponibles, iniciar ambas fixtures locales desde el repositorio.

```sh
node scripts/home-mobile/serve-qa.mjs --global --glass-coach-3b=before --port=5193
node scripts/home-mobile/serve-qa.mjs --global --glass-coach-3b=after --port=5194
```

Usar `PLAYWRIGHT_MODULE` y `PLAYWRIGHT_BROWSERS_PATH` para indicar la ubicación de Playwright y sus motores. Ejecutar los recorridos de forma secuencial.

```sh
node scripts/fitness-global/coach-3b-visual.mjs --before --study
node scripts/fitness-global/coach-3b-visual.mjs --before
node scripts/fitness-global/coach-3b-visual.mjs --before --extra
node scripts/fitness-global/coach-3b-visual.mjs --before --threads
node scripts/fitness-global/coach-3b-visual.mjs --before --video
node scripts/fitness-global/coach-3b-visual.mjs
node scripts/fitness-global/coach-3b-visual.mjs --extra
node scripts/fitness-global/coach-3b-visual.mjs --threads
node scripts/fitness-global/coach-3b-visual.mjs --video
```

La cámara utiliza una pista de video creada con un canvas. La fotografía se captura con el control normal de Calori y el recorrido comprueba que la pista se detuvo. La denegación de micrófono, el estado de transcripción, el HTTP 429 y la desconexión provienen de condiciones independientes en la fixture. Estas capturas no demuestran la captura de sonido de un dispositivo ni la transcripción de un proveedor real. El teclado nativo, los avisos del sistema y las interrupciones de hardware de Safari en iPhone requieren una prueba física.
