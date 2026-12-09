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
