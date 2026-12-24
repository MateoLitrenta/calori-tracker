# CALORI V1.0 · IA.1A · Validación contextual de registros

## Continuidad y alcance

Candidato de laboratorio en el [Draft #188](https://github.com/MateoLitrenta/calori-tracker/pull/188), rama `codex/v1-ia1-record-reliability`. Referencia anterior de IA.1 `45838968773a2fc701652398114ee92b2bb6c623`. Base del PR [#187](https://github.com/MateoLitrenta/calori-tracker/pull/187) en `606c932a2dec050f1bc703449893fc3fd3fe35b2`. Se mantiene la exclusión automática de despliegue de la rama. No cambia la referencia de recuperación web de UX.4B.3A.

Se conservan [el controlador de recuperación y su matriz](v1-ia1-record-reliability.md) y [el contrato SQL de recibos](v1-ia1-sql.md). No se modifica la propuesta `supabase/proposals/v1-ia1/001_record_receipts.sql`. SHA-256 `e4353b3b91dc06cf90cb5eaa1f63da13e8f5eee0e9c4772cce68362eedb6e345`. IA.1A no necesita SQL adicional. Instalar la propuesta de IA.1 en Staging y actualizar la Preview requieren autorización independiente.

## Reproducción y causas

Antes de cambiar el producto se conectaron el servicio de cliente y el manejador de la versión original con autenticación y proveedor sintéticos. Se registraron la respuesta del proveedor, la entregada por el manejador y la interpretada por el cliente. Después se contrastaron las dos versiones con la misma entrada. Las propuestas de laboratorio de la versión anterior se confirmaron únicamente contra cuentas sintéticas descartables.

| Solicitud o propuesta | Fallo anterior | Causa y control de IA.1A |
| --- | --- | --- |
| Anotá 3100 pasos · sin acciones | Se registraron tus pasos. También pasaba «Listo, se registró correctamente». No había escritura. | El texto libre se filtraba por formas verbales. En un pedido de registro sin propuesta válida CALORI elige un aviso o una aclaración. La protección bilingüe de texto libre cubre también pasivas e impersonales. |
| Anotá mis pasos de hoy, 4.100 | Se podía confirmar 4 y se rechazaba 4100. | Solo se agrupaban miles antes de la unidad. Ahora se lee el número completo, se comprueba su asociación con pasos y se valida el entero sin signo. Cero es válido. |
| Hoy hice sentadillas con 80 kg | Se podía sustituir el peso de 76,6 por 80 kg. | Se aceptaba cualquier cifra única en kg con pocas exclusiones. Se exige un vínculo con una medición corporal propia y se distinguen cargas, terceros, metas y alimentos. |
| Registrá el total de hoy, 2500 ml de agua | Se sumaban 2500 ml a 1500 ml y quedaban 4000 ml. | El detector de totales exigía cercanía entre total y unidad. El Coach solo suma consumos. El total se revisa en Inicio → Hábitos con el editor de UX.2D, sin inferir una diferencia a partir de datos viejos. |
| Tomé 250 ml o 500 ml de agua | Se admitían 750 ml y quedaban 2250 ml. | Se sumaba antes de analizar la relación entre cantidades. Se comprueban alternativas, intervalos, negaciones, correcciones, multiplicidad y correspondencia de cada consumo. |
| El lunes tomé 500 ml | En miércoles, se ofrecía sumar 500 ml a hoy y quedaban 2000 ml. | Se comprobaba la fecha del modelo con una lista incompleta de referencias. Se compara también el texto con el día civil. Los hábitos históricos se editan en Inicio seleccionando la fecha. |

## Límites de confianza

1. El proveedor propone. El manejador conserva las decisiones de seguridad, historial, autorización, memoria y objetivos en sus rutas existentes. La señal adicional de registro restringe las respuestas del proveedor. No concede permisos. `server/replyPolicy.ts` mantiene las protecciones previas.
2. `parseActionBatch` valida la forma, los campos y el día. Las acciones de hábitos aceptan la cantidad propia de su tipo. Una acción no puede especificar el titular. La identidad y los recibos siguen ligados a la sesión autenticada.
3. `batchIssue` revisa la solicitud completa. La información numérica nunca constituye consentimiento por sí sola. Ante una contradicción se rechaza el lote. Una respuesta de horario que combina comida y ejercicio involuntario exige revisar el conjunto. El servidor no conserva por filtrado una parte de esa respuesta.
4. `habitFollowupIssue` conserva las restricciones de fecha, total de agua y carga al interpretar una respuesta corta a una pregunta inmediata. Una solicitud nueva inequívoca puede empezar otra operación. No se hereda autorización por decir «sí».
5. `aiService` repite la validación incluso con un servidor anterior. `recordNotice` lo crea el servidor para conservar avisos propios al procesar una respuesta sin propuesta. Carece de autoridad de escritura. El cliente conserva la comprobación del titular y la revisión de objetivos.
6. `ChatView` revalida en la recepción y al confirmar. Al aceptar una edición manual explícita en la tarjeta se respeta el campo revisado de duración, distancia o calorías. La edición no cambia el tipo de acción ni la fecha, ni permite omitir la confirmación. Los campos revisados pertenecen al borrador local y no se reciben del modelo.
7. El día local se calcula en el dispositivo y la aritmética de fechas utiliza el calendario de CALORI. Un cambio de día invalida la aplicación de un hábito del día anterior al día nuevo. El recibo incierto conserva su identidad y fecha de origen. Las comidas y entrenamientos pueden tener fecha pasada compatible. Se distingue la fecha de origen de un plato repetido de la fecha solicitada.
8. Solo la confirmación de CALORI activa el escritor transaccional. Se mantienen idempotencia, verificación de solo lectura, descarte, protección de reenvíos y lectura posterior. La revisión contextual no agrega RPC ni invoca otro proveedor.

El reconocimiento de comidas se comparte con el procesamiento de horarios. Los valores explícitos de duración, distancia o energía de una entrada se contrastan cuando la correspondencia es inequívoca. No se modifican estimaciones nutricionales ni fórmulas. Los casos ambiguos pueden requerir una segunda formulación. Se conservan los límites del borrador en memoria descritos en IA.1.

## Evidencia y validación

- Los tres archivos `tests/v1-ia1a-*.test.mjs` se ejecutaron contra una exportación de la base y contra el candidato. Las 134 pruebas tuvieron 48 aciertos y 86 fallos de aserción en la base y 134 aciertos en el candidato. Incluyen casos agrupados y controles positivos. No representan una tasa proyectada de precisión lingüística.
- El ensayo de presentación en `tests/chat-view.test.mjs` pedía un almuerzo y esperaba una tarjeta deportiva. Se conserva esa solicitud para exigir rechazo y ausencia de escritura. Se comprueba el flujo de confirmación con una solicitud deportiva coherente. Otra prueba confirma la edición manual de duración y distancia a través de un cambio de idioma.
- Se repite la secuencia A → Cancelar → B con cien combinaciones del controlador real y transporte simulado, y otras cien sobre PostgreSQL y PostgREST locales. Las lecturas de verificación y el descarte mantienen las garantías de IA.1.
- El laboratorio privado separa proveedor simulado, respuesta HTTP, comprobación del cliente, tarjeta editable y diario. El cruce adicional en Chrome y WebKit dirige las RPC de diario a PostgreSQL/PostgREST locales. Compara fila, versión, generación, recibos y xmin antes, durante y después. Se usan dos versiones y diez escenarios por motor. Las seis incidencias se complementan con tres confirmaciones válidas y una cancelación.
- El laboratorio usa el miércoles 23 de diciembre de 2026. El dictado se ensaya como transcripción sintética. No se evaluaron modelos reales, el reconocimiento acústico, las 37 intervenciones pendientes ni la infraestructura remota.
- El informe privado registra la ejecución completa y los enlaces de CI sobre el SHA publicado. Las capturas son locales. Los datos de prueba y el paquete portátil se mantienen fuera del repositorio.

## Reproducción en Mac y Windows

Con Node 24, una rama limpia y las dependencias del repositorio, comparar el SHA con el HEAD remoto del Draft #188. Seguir las [instrucciones de IA.1](v1-ia1-record-reliability.md#reproducci%C3%B3n-en-macos-y-windows) para las suites, PostgreSQL, PostgREST e INT.2. Para la comprobación dirigida en ambos sistemas, ejecutar desde la raíz del candidato

```sh
node --test tests/v1-ia1a-context.test.mjs tests/v1-ia1a-dates.test.mjs tests/v1-ia1a-replies.test.mjs tests/v1-ia1-actions.test.mjs tests/v1-ia1-cancellation.test.mjs
```

En macOS comprobar el SQL con `shasum -a 256 supabase/proposals/v1-ia1/001_record_receipts.sql`. En PowerShell usar `Get-FileHash -Algorithm SHA256 supabase/proposals/v1-ia1/001_record_receipts.sql`. Comparar sobre el archivo original de Git, preservando terminaciones LF.

Para revisión personal descomprimir el paquete completo, abrir la carpeta que contiene `iniciar.cjs`, ejecutar `node iniciar.cjs` y abrir [el comparador local](http://127.0.0.1:47822/). Usar solo datos sintéticos. Probar las seis entradas predefinidas y luego un valor correcto. Comparar desde cero reinicia el diario. Seguir en estos chats conserva los turnos. Los navegadores usan sesiones locales simuladas. El paquete no incluye el servidor PostgreSQL del ensayo independiente.

## Recuperación y pendientes

Sin instalación remota, la recuperación consiste en abrir la columna anterior del comparador o exportar el SHA de IA.1 a otra carpeta. No se revierten datos ni se sobrescriben ramas. Mantener la Preview UX.4B.3A y el Draft #187. Si se autorizara una instalación en otra etapa, ensayar de nuevo el esquema, respaldar y comprobar compatibilidad antes de publicar un cliente. Volver al cliente anterior conservando los recibos es el primer paso de la [reversión SQL documentada](v1-ia1-sql.md).

No se garantiza resolver toda formulación natural. Las referencias temporales dudosas, las cantidades aproximadas o mezcladas, las unidades no soportadas y los seguimientos poco claros requieren precisión. El editor de totales de agua permanece en Hábitos. Las pruebas web no sustituyen la validación de distribución móvil ni una prueba física de Windows.
