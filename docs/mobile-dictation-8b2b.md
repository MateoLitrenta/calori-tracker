# Micrófono y dictado nativo · Etapa 8B.2B

El Coach conserva el botón, las ondas del grabador y el campo de texto existentes. La app solicita el micrófono al tocar el botón. Al finalizar, añade la transcripción al borrador y mantiene el envío como una acción independiente.

## Implementación

- Calori Lab usa `getUserMedia`, `MediaRecorder` y el analizador Web Audio de la web en las WebViews de Capacitor 8. Android declara `RECORD_AUDIO` y `MODIFY_AUDIO_SETTINGS`, que requiere el delegado de audio de Capacitor. iOS declara `NSMicrophoneUsageDescription`.
- La grabación termina a los 60 segundos y limita el envío a 3 MB. El grabador selecciona un formato que el dispositivo y el servidor admiten. En el diagnóstico de los simuladores, Android produjo WebM/Opus e iOS produjo MP4/AAC.
- Cancelar o salir durante la grabación libera el micrófono y descarta la toma. La web detecta cuándo se oculta o abandona la página. Calori Lab también atiende la notificación nativa de segundo plano. Un permiso que llega tarde libera las pistas sin iniciar una grabación.
- El audio se mantiene en memoria y el bridge conserva el log de Capacitor desactivado. Una transcripción se despacha con la sesión de quien inició la toma. Si la cuenta cambia antes del envío, se rechaza. Si el envío ya llegó al servidor, la app descarta el resultado al salir y el servidor puede haber registrado el consumo. Cancelar **antes** de finalizar no invoca el endpoint.
- Se reutilizan las cuotas por plan, la autorización de audio y la idempotencia del endpoint de IA. El flujo de fotos conserva la misma captura, adjunto y revisión de 8B.2A.

## Laboratorio y verificación

Usá el paquete y el gateway de la [guía de Calori Lab](mobile-foundation-8a.md). Las cuentas deben provenir del Supabase local. El gateway emite una transcripción fija para una solicitud de audio del handler real. El texto de prueba sirve para verificar el contrato, la edición y el envío explícito. La verificación comercial por plan se ejecuta por separado con PostgreSQL descartable y con las pruebas HTTP del handler.

En un teléfono iOS y uno Android quedan por probar voz capturada por el micrófono físico, permiso denegado y recuperado desde Ajustes, interrupciones por llamadas o audio Bluetooth y el uso de fotos inmediatamente antes y después de dictar. El laboratorio conserva los canales de distribución desactivados.

## Dependencia del PR de fotografías

El PR de 8B.2B parte del SHA `0b9fab44f11a6d267e406e660e3d24752c867080` y apunta a `codex/mobile-media-8b2a` mientras [#130](https://github.com/MateoLitrenta/calori-tracker/pull/130) siga abierto. Después de integrar #130, apuntá el Draft de dictado a `main`, comprobá que el diff contenga sólo 8B.2B y repetí los controles sobre esa base. Los workflows automáticos de esquema y builds móviles escuchan PRs hacia `main`. La comprobación nativa y web de esta rama queda en la evidencia del Draft.

## Auditoría de la unidad adicional

El 9 de diciembre, WebDriverAgent tocó «Iniciar dictado por voz» cerca de las 19:37:59 ART mientras verificaba una denegación de permiso en iOS. La WebView mostró una grabación activa y el diagnóstico salió sin tocar Finalizar ni Cancelar. Kong local registró una reserva técnica HTTP 200 a las 19:38:59, aproximadamente 60 segundos después. Las otras dos reservas HTTP 200 llegaron a las 19:39:12 y 19:40:17, durante las dos corridas instrumentadas con envíos intencionales. El contador técnico histórico conservó 3 usos y sólo la última hora de actualización. Los registros no conservan el UUID de esas tres solicitudes.

En el candidato `69ac8ef0` se reprodujo el vencimiento con la toma activa. Al disparar el temporizador de 60 segundos, el grabador finalizó una vez y la transcripción usó un UUID nuevo. La coincidencia temporal con la primera reserva identifica el vencimiento de la prueba anterior como explicación del uso extra, con la limitación de que el UUID histórico no se puede comprobar.

El ensayo usó el componente del Coach con captura y segundo plano simulados, cuentas sintéticas nuevas, el handler real, Auth y PostgreSQL locales y un proveedor sintético. En modo comercial, la cuenta Pro y la cuenta de control partieron de cero.

| Acción | HTTP / operación | Cuota de audio de Pro |
| --- | --- | --- |
| Iniciar, cancelar y pasar a segundo plano en una toma nueva | Sin solicitud ni operación | 0 → 0 |
| Finalizar con dos invocaciones seguidas del botón | 200 · `622c5257-cc76-4c56-b327-225827d6d660`, consumida una vez | 0 → 1 |
| Reenviar el cuerpo con el mismo UUID | 409 `commercial_duplicate`, sin llamada al proveedor | 1 → 1 |
| Dejar vencer otra toma activa | 200 · `aa84dc9b-bbe2-4ce6-ad3b-c0d4d5b755bf`, consumida una vez | 1 → 2 |
| Cuenta de control | Sin operaciones | 0 → 0 |

El modo técnico anterior, medido con una tercera cuenta, cobró dos veces al reenviar intencionalmente `c1be906f-adfe-42ba-9eec-5f3339571e2a`. Ese modo cuenta llamadas y no aplica deduplicación. Calori Lab admite `CALORI_MOBILE_LAB_QUOTA_MODE=commercial` para comparar cuotas con el esquema comercial local activado. Si la consulta de permisos indica que está desactivado, el modo comercial bloquea el acceso al proveedor. Antes del ensayo, comprobá que `/api/commercial/status` autenticado muestre `enabled: true`, plan Pro y cuota de audio en cero. El modo `technical` conserva los ensayos locales previos. Ningún modo habilita ventas ni usa Gemini real.

La regresión enfocada de `tests/mobile-lab-gateway.test.mjs` comprueba el reenvío con el mismo UUID y el bloqueo cuando los permisos comerciales están desactivados. No se cambió la finalización a los 60 segundos.
