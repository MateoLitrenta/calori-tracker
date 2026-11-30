# Diagnóstico del dictado de Coach

El texto «No pudimos conectar con el asistente. Intentá nuevamente» procede del transporte de IA. Un fallo de red, un tiempo de espera agotado, un error del servicio de autenticación, una indisponibilidad de la cuota, una respuesta HTTP 5xx o una respuesta inválida pueden coincidir en ese mensaje. La notificación de desconexión del dispositivo también admite varias causas. La revisión personal carecía de una traza por etapa que permitiera relacionar ambos eventos. La causa de ese incidente permanece abierta.

## Recorrido

1. El botón de dictado solicita una pista de audio. El navegador y el sistema operativo controlan el permiso y el dispositivo de entrada.
2. MediaRecorder produce fragmentos con el tipo declarado por el navegador. Finalizar o el límite de 60 segundos cierran la toma. El micrófono puede terminar por una causa externa y entregar bytes parciales antes de emitir `stop`. [W3C, MediaStream Recording](https://www.w3.org/TR/mediastream-recording/#dom-mediarecorder-start)
3. El cliente valida el tipo y los bytes de la toma completada, con un límite de 3 MiB. FileReader codifica el archivo. Se envía una petición a `/api/ai/chat` con `mode: transcribe`, la sesión vigente y el audio de esa toma.
4. El servidor comprueba autenticación, formato y cuota de audio. El proveedor recibe sólo el contenido necesario para transcribir. La respuesta debe contener texto. El cliente incorpora la transcripción al borrador.
5. Enviar el borrador requiere otra acción explícita y sigue el recorrido de conversación. La transcripción por sí sola no crea registros ni propuestas y no envía el texto al chat.

## Fallos reproducidos en la base

Los eventos siguientes se introdujeron en el controlador real de Coach del merge `e3d51bc374cc1a13b878ec3ae0bd1a065f4aa882`, con dispositivos y respuestas simulados.

| Secuencia | Observación |
| --- | --- |
| Un grabador con datos parciales comunica `stop` sin que la persona finalice | El cliente hace una petición de transcripción con la toma incompleta. La prueba esperaba cero y contó una. |
| El grabador inactivo comunica `error` y nunca entrega el `stop` posterior | Los tracks terminan, pero el botón del micrófono sigue deshabilitado. El compositor espera indefinidamente el evento posterior. |

El primer caso reproduce una terminación permitida por la especificación cuando acaban las pistas. El segundo simula una entrega incompleta de eventos para comprobar que un error terminal libera el control incluso si el navegador omite el evento siguiente.

## Corrección de captura y recuperación

Cada toma tiene un único cierre en `src/lib/coachDictation.ts`. Una finalización solicitada o el límite de tiempo dan paso a la validación de bytes. Cancelar, desconectar el track, recibir un error del grabador u ocultar la página liberan el dispositivo y descartan la toma. La interfaz ofrece volver a dictar. Si el documento está oculto, el aviso se presenta cuando vuelve a estar visible. Mientras la página siga visible, cambiar el foco a otro control permite continuar grabando.

El permiso solicitado por el navegador puede resolverse después de que el usuario salga. El compositor identifica la solicitud abandonada y detiene las pistas que lleguen tarde. La aplicación también libera una captura activa durante el desmontaje. La respuesta de una transcripción que ya estaba en vuelo pertenece a esa instancia del compositor y se ignora al cambiar de cuenta o desmontarla.

El cliente considera los contenedores que pueden producir el navegador y aceptar la API existente, incluido audio MP4 cuando el grabador lo admite expresamente. Para leer el formato de la toma usa el tipo de los bytes entregados y, como alternativa, el tipo declarado por el grabador. Un contenedor inesperado conserva su identidad y la grabación se rechaza localmente. El contador visible mide desde que `MediaRecorder.start()` tiene éxito. La entrada conserva el texto anterior, incluso su espacio final, al anexar la transcripción.

## Cómo interpretar un error

| Etapa | Qué permite distinguirla |
| --- | --- |
| Acceso al micrófono | Un permiso denegado, la ausencia de dispositivo y un micrófono ocupado ocurren antes de abrir la grabación. La interfaz permite corregir la condición y volver a intentar. |
| Captura | El fin inesperado de la pista o un error del grabador interrumpen la toma. La actividad del navegador durante un cambio de ventana o un permiso del sistema depende del dispositivo. |
| Preparación | Una grabación vacía, sobredimensionada, ilegible o con un tipo incompatible puede rechazarse antes de enviar una petición. |
| Autenticación y límites | Un 401 comunica que la sesión expiró. Un 429 de la API comunica el agotamiento de la cuota de esta modalidad. |
| Red y proveedor | El cliente distingue los estados HTTP del cuerpo externo. Los errores 502/503, la red caída y una respuesta de éxito no interpretable pueden compartir el mensaje de conexión. Un proveedor que devuelve 429 se presenta como indisponibilidad temporal del servicio. |
| Resultado sin texto | Una respuesta 200 con una transcripción ausente o vacía no produce texto en el compositor. El servidor también valida el resultado del proveedor antes de responder. |

El informe utiliza controles sintéticos. Ninguna evidencia contiene audio personal, credenciales o contenido de una cuenta real. Para revisar una recurrencia en dispositivo, bastan el código de Perfil, navegador y versión de sistema, la etapa visible, el permiso concedido, si se cambió de aplicación o dispositivo y el estado HTTP cuando exista. El teclado, permisos físicos, avisos del sistema y la calidad de la transcripción requieren comprobación en un entorno de prueba autorizado.

## Reproducción

Pasaron las **19 pruebas** de captura, selección y aislamiento de cuenta, las **4 pruebas** del transporte de IA y **5 pruebas** de ruta y proveedor. El caso específico de transcripción recorrió una respuesta vacía (502), JSON incompleto (502), servicio indisponible (503) y recuperación (200). En cada intento explícito hubo exactamente una petición al proveedor simulado. La toma rechazada localmente por interrupción, formato, tamaño o lectura fallida generó cero peticiones.

Desde el repositorio, la primera línea ejecuta los controladores de Coach y los cambios de cuenta de App con resultados de voz controlados. La segunda comprueba la clasificación de respuestas HTTP en el cliente de IA. La tercera ejercita la ruta del servidor y las respuestas del proveedor en servicios simulados.

```sh
node --test --test-concurrency=1 --test-name-pattern="dictation" tests/chat-view.test.mjs tests/coach-store-sync.test.mjs
node --test tests/ai-transport.test.mjs
node --test --test-name-pattern="audio transcription rejects|Gemini 3.5 requests|provider 429/5xx|quota outage|transcribe never forwards" tests/ai-security.test.mjs tests/coach.test.mjs
```
