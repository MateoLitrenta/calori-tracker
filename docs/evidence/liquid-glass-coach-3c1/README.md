# Coach 3C.1 y Mis objetivos

El PR #114 parte del candidato revisado `8095d77faf6bdbf192f296e98b5072e4c5a48767`. Las cuentas, comidas, metas, conversaciones, respuestas y señales de estas pruebas son sintéticas.

## Recorrido de revisión

1. Comprobá el código de la Preview en Perfil. En el recorrido grabado, abrí «Mis objetivos» y buscá las 5 sesiones de una meta de 3. La cifra conserva el 167 % y la barra se llena. «Cobertura del registro» explica qué datos aportaron al avance. Al editar, «Revisar cambio» abre la confirmación.
2. Abrí el menú del icono de foto. Las dos opciones llevan a la cámara de Calori o al selector habitual de galería. En la grabación, Cancelar vuelve al borrador.
3. En el compositor del video, observá el cambio de silencio a señal presente durante el dictado. Las barras representan la intensidad del micrófono. Con movimiento reducido se muestran tres niveles estables.
4. En el escenario estrecho, abrí Sugerencias o adjuntá una foto con un borrador largo. El campo sigue desplazándose internamente y los botones conservan su área táctil. En Historial, elegí una fecha y volvé a hoy para recuperar el punto de lectura.

## Evidencia

| Superficie | Móvil | Escritorio |
| --- | --- | --- |
| Objetivo superado y confirmación | [Objetivo, Oscuro](04-objetivo-superado-375.jpg) · [Confirmación](06-confirmacion-375.jpg) | [Objetivo, Claro](05-objetivo-superado-1440.jpg) · [Confirmación](07-confirmacion-1440.jpg) |
| Adjuntar una foto | [Menú](08-menu-fotos-375.jpg) | [Cámara de Calori](09-camara-1440.jpg) |
| Señal de voz | [Oscuro](10-voz-activa-375.jpg) | [Claro](11-voz-activa-1440.jpg) |
| Historial | [Selector](12-historial-375.jpg) | |
| Compositor a 320 × 568 px y texto al 200 % | [Antes](01-antes-sugerencias-320.jpg) · [Después](02-despues-sugerencias-320.jpg) · [Foto y borrador](03-foto-y-borrador-320.jpg) | |

[Video del recorrido](recorrido.webm)

## Comprobaciones

- El navegador de referencia mostró el lector primero en 0 px y después en los 220 px guardados. La restauración ahora ocurre antes del pintado. Las pruebas esperan una respuesta sintética mientras la persona se desplaza a 260 px y comprueban que se mantiene ahí. El historial por fecha recuerda su posición y una conversación nueva empieza en 0 px.
- A 320 × 568 px y texto al 200 %, Chrome y WebKit midieron 73 px de lector con Sugerencias abiertas y 72 px con foto y borrador largo. En Chrome la referencia daba 20 y 24 px. Ambas configuraciones conservan las acciones y el acceso a todas las sugerencias mediante desplazamiento. Se midieron 9 px de separación entre el marco y la cápsula, sin desborde horizontal.
- Los ocho casos de navegador de objetivos conservan el foco y los controles de 44 px, incluido texto al 200 %. «Confirmar modificación» midió 8,05:1 de contraste. Las pruebas automatizadas recorren carga, error, ausencia de metas, edición, aceptación y cancelación. La meta de 5 sobre 3 presenta su valor real.
- Los ocho casos de galería y cámara comprueban foco, teclado emulado, Escape, permiso denegado y cancelación, incluida la llegada tardía del permiso. Chrome usó un stream de Canvas. WebKit para Windows usó una pista y un cuadro de cámara simulados.
- Chrome distinguió silencio, intensidad baja y alta mediante Web Audio con una señal sintética. Se comprobó finalización, cancelación, interrupción y liberación de contextos y pistas. WebKit 26 de Windows ejercitó el estado accesible para navegadores sin Web Audio, con grabador y dispositivo sintéticos.

Safari en iPhone y Mac con cámara y micrófono físicos, VoiceOver, sus selectores nativos y el cambio de dispositivo de audio quedan pendientes de revisión. La Preview comparte el entorno de la cuenta que inicie sesión. Las capturas y el video se generaron localmente con servicios sintéticos.
