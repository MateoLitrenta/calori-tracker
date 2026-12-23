# CALORI V1.0 · IA.1 · Fiabilidad de registros y confirmaciones

## Alcance y continuidad

La rama `codex/v1-ia1-record-reliability` nace en el [Draft #187](https://github.com/MateoLitrenta/calori-tracker/pull/187), `606c932a2dec050f1bc703449893fc3fd3fe35b2`. Es la base UX.4B.3A instalada en la Preview de evaluación. El encabezado anterior de ESTADO_ACTUAL aún identificaba la instalación UX.4B.2. Esta fase es de laboratorio. Se conserva el despliegue de UX.4B.3A y no se ejecuta SQL remoto.

Este programa V1.0 tiene numeración propia. Siguen disponibles la [primera etapa histórica de fiabilidad](ia1-reliability.md), los [cálculos](ia2b-metrics.md), el [historial](ia2c-history.md), la [memoria](ia2d-memory.md), la [interpretación](ia2e1-conversation.md), la [validación de respuestas](ia2e1c-processing.md), las [correcciones locales](ia2e1d-reliability.md) y la [arquitectura semántica](ia2e3-semantic.md). No se usó la reserva de IA.2E.4.

Se mantuvieron el aislamiento de [INT.1](int1.md) e [INT.2](int2.md), las reglas responsive de [UX.1](ux1.md), los contratos de [energía](ux2a.md), [comidas](ux2b.md), [ejercicios](ux2c.md), [hábitos](ux2d.md), [Datos](ux3d.md), [Perfil](ux4a.md) y [Mis preferencias](ux4b.md). De UX.4B.1A se reutiliza la separación entre verificar y enviar. De UX.4B.3 se toma el criterio de que una lectura antigua no debe resolver trabajo posterior. Los registros tienen un contrato diferente porque una escritura reemplaza el día completo.

## Hallazgo y reproducción

La tarjeta anterior borraba la propuesta de la conversación, mientras que el controlador de cuenta retenía su intención. Al pedir B, incluso en otra fecha, se ejecutaba la operación A. El reinicio también podía reenviar un guardado ajeno. El control de idempotencia evitaba duplicar A, pero no impedía su primera ejecución después de cancelar.

Se ejecutó primero la regresión del controlador React y el bucle real de transporte sobre la base aislada. Cada repetición tiene fechas e identidades independientes. Se distingue el contenido del día completo del registro nuevo por sus identificadores y nombres. La medición no depende del orden de los arrays. En la base fallaron 100 de 100 con la secuencia A, A, A. En el candidato pasaron 100 de 100 con A, A, B. En 50 se verificó A ya aplicada y en las otras 50 se bloqueó su llegada tardía. B se confirmó exactamente una vez. La prueba alterna comida y entrenamiento, mismo día y otra fecha, latencias y pérdida del primer o segundo acuse. Una segunda serie de 100 sobre PostgreSQL y PostgREST locales controla cuatro órdenes de entrega, 25 por orden. Véase la [propuesta SQL y sus garantías](v1-ia1-sql.md).

## Recorrido y autoridad

1. El compositor conserva el texto revisado, incluidos adjuntos y dictado según el contrato existente. La ruta de IA evalúa seguridad, intención, contexto autorizado, objetivos y acciones. La confirmación de escrituras nunca procede del modelo.
2. Servidor y cliente comprueban la forma y la coherencia del lote. Para pasos se requiere un total, para peso una medición y para agua cantidades compatibles con incrementos independientes. Ante ambigüedad se solicita precisión. Dos entradas idénticas necesitan evidencia explícita de repetición. El perfil basal, la memoria y las fórmulas no cambian.
3. ChatView conserva la propuesta por titular y fecha, incluso si la vista se desmonta. Las acciones compatibles comparten tarjeta. Se vuelve a validar el lote editado antes de confirmar. Cancelar una propuesta sin envío elimina la tarjeta sin tocar el escritor. Un turno de ayer no se reinterpreta hoy. Sigue siendo posible resolver un envío ya realizado desde su conversación.
4. Confirmar captura el día con su generación y versión, UUIDs de entradas y subconjunto revisado. El escritor serializa por titular y época de sesión. Un nuevo intento requiere el mismo cuerpo, revisión, generación e identidad de propuesta. Un borrador distinto permanece en su formulario y exige otra decisión después de resolver el anterior.
5. El escritor de V9.2 confirma la transacción y su recibo. El cliente refresca el estado canónico. Una respuesta perdida durante el envío admite como máximo una repetición automática idéntica. Un fallo al releer después de un acuse conserva la incertidumbre. No se infiere la ausencia de una operación a partir de una fila que falta.
6. En incertidumbre se inmoviliza la propuesta. Verificar consulta el recibo y la versión del diario en la misma instantánea, sin llamar al escritor. Reintentar usa el UUID y la carga originales. Descartar pide una barrera bajo el bloqueo de la cuenta. Si ya existe un acuse se informa el guardado, incluso si hubo cambios posteriores. Si gana el descarte se impide la ejecución tardía por ese UUID. Nunca se compensa borrando una fila. Si se pierde la respuesta de descarte sólo se admite consultar o repetir ese descarte.
7. Una lectura que confirma que otra generación invalidó un envío sin recibo conserva el borrador para revisión. Únicamente un descarte explícito lo cancela. Los errores de formato requieren corrección. Los conflictos no se aplican automáticamente. Cerrar sesión invalida las respuestas tardías aunque vuelva a entrar la misma cuenta.
8. Los objetivos usan su propia ruta y política comercial. La confirmación comprueba identidad, actividad, métrica, período, estado y revisión aplicable en servidor y cliente. Ante objetivos ambiguos se pide aclaración. Cancelar una propuesta de alta no equivale a cancelar un objetivo persistido.

## Consumidores y límites

- El mismo controlador atiende altas, ediciones, repeticiones y eliminaciones de comidas y ejercicios en DailyPanel, peso en Inicio y Perfil, acumuladores y Deshacer de HabitDraftController, guardado de Coach y reinicio de Perfil. Las plantillas, objetivos, preferencias y memorias tienen contratos separados. No se introducen escrituras sobre sus tablas para resolver el diario.
- Las consultas de Datos, metas, hábitos y balance siguen utilizando el perfil canónico y las marcas de fechas pendientes. El diálogo de recuperación manual sólo aparece tras un resultado incierto. Cerrar el diálogo no cancela la intención. El siguiente intento incompatible vuelve a ofrecer la revisión. Las pulsaciones posteriores de hábitos requieren revisión si no pertenecen al recibo verificado.
- Las propuestas pendientes, sus fotos y el cuerpo diario quedan en memoria de la sesión. El navegador recibe una advertencia de salida mientras haya trabajo pendiente. No todos los sistemas operativos la ofrecen. Tras un cierre forzado se recuperan el diario del servidor y los mensajes del almacenamiento existente, sin restaurar automáticamente el borrador ni reenviar nada. Antes de crear una nueva intención hay que revisar el diario desde una sesión autenticada. No se promete recuperación entre dispositivos del borrador de chat.
- La redacción de las tarjetas se deriva del estado. Para texto libre sin propuestas y mensajes antiguos del proveedor se añade detección bilingüe con normalización Unicode. Es defensa complementaria y conserva los recibos locales. No prueba la calidad semántica de un modelo real.
- Los contratos nuevos requieren [SQL independiente](v1-ia1-sql.md) antes de instalar el cliente en Preview. Si faltan las funciones, falla una verificación o el esquema difiere, se conserva la incertidumbre. Retirar primero el cliente y conservar los recibos al revertir. Nunca eliminar la tabla de operaciones para recuperar el servicio.

## Coste de operaciones

El camino normal conserva una RPC de guardado y una lectura del diario, con comprobación de sesión en cada una. Confirmar un hábito ya no depende de una ventana nativa montada. Rechazar antes de enviar cuesta cero escrituras. Una verificación añade una RPC autenticada de lectura y devuelve el diario sólo al resolverse. Un descarte explícito añade una RPC que puede registrar una marca técnica privada. No rota la generación ni consume solicitudes de IA. Tras un cambio de esquema se valida la huella del agregador antes de publicar una instantánea. El coste de serialización de una respuesta terminal depende del tamaño del diario. No se midió latencia de servicios externos.

## Reproducción en macOS y Windows

Con Node 24 y npm 11 en una copia aislada, verificar el árbol y ejecutar `git fetch origin`. Comparar la referencia de GitHub y usar `git switch --track origin/codex/v1-ia1-record-reliability` si la rama no existe localmente. No reemplazar cambios de otro worktree. Instalar con `npm ci`. Seguir la [guía SQL](v1-ia1-sql.md) para los binarios descartables. La suite completa requiere PostgreSQL y PostgREST locales, con las variables de la guía. En Windows se puede usar un entorno Linux aislado para los ensayos nativos de servidor.

Ejecutar `node --test "tests/*.test.mjs"`, `npm run lint`, `npm run build`, TypeScript de cada `api/*/tsconfig.json` con `--noEmit` y `node scripts/int2/verify.mjs`. Para móvil usar la [guía Lab](mobile-foundation-8a.md) y [distribución](mobile-distribution-8b1.md) con datos sintéticos. Los únicos cambios de CI amplían la lista de bases a #187. Los cinco trabajos conservan sus condiciones de ejecución restantes, pasos y límites. La rama está excluida del despliegue automático.

Para comparación personal, descomprimir el paquete privado, ejecutar `node iniciar.cjs` desde su carpeta y abrir la dirección de bucle local indicada. El comparador compila las dos versiones con transporte sintético. Para reiniciar se recarga el laboratorio. La galería puede abrirse sin servidor. Ninguna credencial ni evidencia privada se publica en el PR.

## Matriz de aceptación

Los identificadores apuntan a los archivos de pruebas. Son escenarios, no 50 mediciones de un proveedor. Los recorridos de interfaz usan React y transporte simulado. SQL utiliza PostgreSQL y PostgREST reales descartables.

| Caso | Prueba | Evidencia comprobada | Suite |
| --- | --- | --- | --- |
| 1 | Guardar comida | Una entrada con identidad estable tras confirmación | [UI](../tests/coach-store-sync.test.mjs) |
| 2 | Guardar entrenamiento | Un entrenamiento y su fecha en Inicio y Datos | [UI](../tests/coach-store-sync.test.mjs) |
| 3 | Guardar agua | Una suma confirmada explícitamente | [UI](../tests/coach-store-sync.test.mjs) |
| 4 | Guardar pasos | Un total final comprobado | [UI](../tests/coach-store-sync.test.mjs) |
| 5 | Guardar peso | Medición diaria, con coma o punto, independiente del peso base | [UI](../tests/coach-store-sync.test.mjs) · [VAL](../tests/v1-ia1-actions.test.mjs) |
| 6 | Cancelar antes de confirmar | La tarjeta desaparece sin invocar al escritor | [UI](../tests/coach-store-sync.test.mjs) |
| 7 | Cancelar con respuesta incierta | Se ofrece verificar o descartar. No se anuncia una cancelación sin evidencia | [UI](../tests/coach-store-sync.test.mjs) · [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
| 8 | Respuesta perdida antes de guardar | Se conserva el borrador. El descarte bloquea el UUID tardío | [AB](../tests/v1-ia1-cancellation.test.mjs) · [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
| 9 | Respuesta perdida después de guardar | Se recupera el recibo existente sin compensación | [AB](../tests/v1-ia1-cancellation.test.mjs) · [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
| 10 | Verificar sin escribir | Una RPC de solo lectura. Se comparan datos y versiones de filas | [DB](../tests/atomic-record-client.test.mjs) · [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
| 11 | Reintentar operación confirmada | Recibo original, una sola mutación | [DB](../tests/atomic-record-client.test.mjs) · [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
| 12 | Reintentar operación sin confirmar | Se reutiliza UUID y carga. Límite de dos envíos por intento activo | [DB](../tests/atomic-record-client.test.mjs) · [APP](../tests/product-readiness.test.mjs) |
| 13 | Doble clic | Un solo escritor y una sola confirmación | [UI](../tests/coach-store-sync.test.mjs) |
| 14 | Pulsaciones consecutivas | Bloqueo por operación y agrupación de cambios de hábitos | [UI](../tests/coach-store-sync.test.mjs) · [HAB](../tests/habit-draft.test.mjs) |
| 15 | A cancelada seguida de B | Si A no ocurrió, solo queda la comida B | [AB](../tests/v1-ia1-cancellation.test.mjs) · [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
| 16 | A cancelada seguida de entrenamiento | El identificador y el contenido de B corresponden al ejercicio | [AB](../tests/v1-ia1-cancellation.test.mjs) |
| 17 | A y B en fechas distintas | Se conserva el destino de cada día | [AB](../tests/v1-ia1-cancellation.test.mjs) |
| 18 | Hábitos consecutivos diferentes | Se preservan ediciones posteriores sin reenviarlas al verificar | [HAB](../tests/habit-draft.test.mjs) |
| 19 | Guardar desde otra pestaña | El segundo escritor debe respetar las versiones del primero | [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) · [APP](../tests/product-readiness.test.mjs) |
| 20 | Dos dispositivos simulados | Rechazo de versión obsoleta y lectura del estado vigente | [APP](../tests/product-readiness.test.mjs) · [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
| 21 | Edición concurrente | No reemplazar el valor posterior con la propuesta original | [AB](../tests/v1-ia1-cancellation.test.mjs) · [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
| 22 | Eliminación posterior | El recibo no restaura una entrada eliminada | [AB](../tests/v1-ia1-cancellation.test.mjs) · [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
| 23 | Reinicio con operación pendiente | Se bloquean los reenvíos cruzados en ambos sentidos | [AB](../tests/v1-ia1-cancellation.test.mjs) |
| 24 | Cambio de usuario | Descartar estado en memoria al rotar la identidad | [APP](../tests/product-readiness.test.mjs) · [UI](../tests/coach-store-sync.test.mjs) |
| 25 | Cerrar sesión durante una operación | El resultado tardío no se publica en otra sesión | [APP](../tests/product-readiness.test.mjs) · [AB](../tests/v1-ia1-cancellation.test.mjs) |
| 26 | Expiración de sesión | Un rechazo de autenticación no resuelve un envío anterior incierto | [DB](../tests/atomic-record-client.test.mjs) · [APP](../tests/product-readiness.test.mjs) |
| 27 | Corte y reconexión | La propuesta permanece pendiente. Verificar requiere una decisión | [UI](../tests/coach-store-sync.test.mjs) · [AB](../tests/v1-ia1-cancellation.test.mjs) |
| 28 | Respuestas fuera de orden | La lectura tardía no pisa otro titular ni publica A sobre B | [AB](../tests/v1-ia1-cancellation.test.mjs) · [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
| 29 | Medianoche | El día original permanece de solo lectura. No se mueve la propuesta a hoy | [UI](../tests/coach-store-sync.test.mjs) |
| 30 | Salir durante la respuesta | La conversación de origen recibe la propuesta sin ejecutar acciones | [UI](../tests/coach-store-sync.test.mjs) |
| 31 | Volver al Coach | Se recuperan propuesta y controles de revisión | [UI](../tests/coach-store-sync.test.mjs) |
| 32 | Pasos contradictorios | Rechazo del lote completo y aclaración del total | [VAL](../tests/v1-ia1-actions.test.mjs) |
| 33 | Peso contradictorio | Una única medición sustentada por el mensaje | [VAL](../tests/v1-ia1-actions.test.mjs) |
| 34 | Incrementos de agua | Se exige evidencia de cantidades independientes | [VAL](../tests/v1-ia1-actions.test.mjs) |
| 35 | Dos comidas iguales legítimas | Repetición explícita y control de entradas ya guardadas | [VAL](../tests/v1-ia1-actions.test.mjs) · [UI](../tests/coach-store-sync.test.mjs) |
| 36 | Acción parcialmente inválida | No se aplica ningún subconjunto del lote inválido | [VAL](../tests/v1-ia1-actions.test.mjs) |
| 37 | Confirmación inventada | Leyenda de propuesta generada por el cliente. Redacción probada en ambos idiomas | [VAL](../tests/v1-ia1-actions.test.mjs) · [UI](../tests/coach-store-sync.test.mjs) |
| 38 | Escenario hipotético | No se habilita el registro de un supuesto | [VAL](../tests/v1-ia1-actions.test.mjs) |
| 39 | Negación expresa | No se habilita ninguna propuesta de registro | [VAL](../tests/v1-ia1-actions.test.mjs) |
| 40 | Confirmación verbal ambigua | Una respuesta breve no sustituye el botón de confirmación | [VAL](../tests/v1-ia1-actions.test.mjs) |
| 41 | Crear objetivo | Alta explícita y verificación del acuse | [UI](../tests/coach-store-sync.test.mjs) · [OBJ](../tests/coach-goals-lifecycle-postgres.test.mjs) |
| 42 | Cancelar objetivo | Descartar una propuesta no modifica un objetivo activo. La baja requiere acuse | [UI](../tests/coach-store-sync.test.mjs) · [OBJ](../tests/coach-goals-lifecycle-postgres.test.mjs) |
| 43 | Conflicto de objetivo | Se comprueban identidad y revisión. No se declara éxito ante una diferencia | [OBJ](../tests/coach-goals-lifecycle-postgres.test.mjs) · [VAL](../tests/v1-ia1-actions.test.mjs) |
| 44 | Borradores con error | El contenido editado permanece disponible en la sesión | [UI](../tests/coach-store-sync.test.mjs) · [APP](../tests/product-readiness.test.mjs) |
| 45 | Recarga y cierre | Advertencia ante salida, historial y diario confirmado recuperables. El borrador en RAM no sobrevive al cierre forzado | [UI](../tests/coach-store-sync.test.mjs) · [AB](../tests/v1-ia1-cancellation.test.mjs) |
| 46 | Energía y macros | Se mantienen las fórmulas, las cantidades y los campos del registro | [NUT](../tests/nut2-macros.test.mjs) · [APP](../tests/product-readiness.test.mjs) |
| 47 | IA al verificar | El contador del transporte simulado queda en una solicitud original, sin llamadas de recuperación | [UI](../tests/coach-store-sync.test.mjs) · [DB](../tests/atomic-record-client.test.mjs) |
| 48 | Cuotas | Verificar y descartar no invocan la ruta de IA ni reservan solicitudes | [UI](../tests/coach-store-sync.test.mjs) · [CUO](../tests/commercial-quota-postgres.test.mjs) |
| 49 | Titulares | Autenticación por propietario, aislamiento y RLS con tokens sintéticos | [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) · [DB](../tests/atomic-record-client.test.mjs) · [UI](../tests/coach-store-sync.test.mjs) |
| 50 | Clientes anteriores | Los escritores históricos se conservan y rechazan el UUID descartado | [SQL](../tests/v1-ia1-record-receipts-postgres.test.mjs) |
