# UX.4B.3 · Mis preferencias

El [Draft #187](https://github.com/MateoLitrenta/calori-tracker/pull/187) continúa en `codex/ux4b-preferences`, sobre [#186](https://github.com/MateoLitrenta/calori-tracker/pull/186). La referencia instalada de UX.4B.2 es `3484338d643b6cacd333f3ed730142feaf441dbf`. El nuevo cliente solo se validó en laboratorio. No volver a aplicar el [SQL ya instalado en Staging](ux4b-sql.md).

## Actualizaciones entre sesiones

Antes, una señal recibida después de enviar una lectura compartía su promesa y se perdía. Al guardar o verificar se ignoraba por completo. Por eso un resultado tomado antes del cambio de otro cliente podía quedar visible indefinidamente.

- `usePreferences` escucha foco, visibilidad y conexión cuando el documento está visible. `App` solicita la misma lectura al entrar a Perfil o Coach. Sin una de estas señales no se promete actualización continua de una pestaña inactiva.
- `preferenceSession` marca la necesidad de leer y consume esa marca al despachar la consulta. Las señales anteriores comparten una sola consulta. Si llega otra ráfaga mientras la respuesta está en vuelo, una sola lectura posterior toma una instantánea nueva. Al salir de Guardar o Verificar también se atiende la marca, incluso si se perdió la confirmación. No se agregan temporizadores, sondeo ni suscripciones remotas.
- Ante un error de transporte, HTTP 408 o 5xx hay como máximo un reintento de lectura por ciclo. La RPC conserva el estado HTTP para distinguir los errores. Las respuestas inválidas, una sesión no confirmada, HTTP 403 o 429 no provocan ese reintento. Un fallo persistente conserva los últimos datos válidos y requiere una nueva señal. Sin datos iniciales queda disponible el control de recuperación existente.
- Una escritura o verificación invalida las respuestas más antiguas. Se controlan titular, generación de la operación y revisión. Al desconectar el cliente se descartan también las señales pendientes. La recarga no consume el recibo de un guardado incierto, no cambia la base de edición ni guarda el borrador. Verificar conserva su consulta independiente y la comprobación por categoría.

## Reproducción de UX.4B.3 en Mac y Windows

1. Comparar el SHA de la rama con el Draft. Para repetir las pruebas desde un directorio aislado, usar Node 24 y npm 11. Instalar con `npm ci`. Ejecutar `node --test tests/ux4b-preferences-refresh.test.mjs tests/ux4b-navigation-refresh.test.mjs tests/ux4b-personal-preferences.test.mjs`. Para el ensayo con PostgreSQL y PostgREST usar la [guía de bases descartables](ux4b-sql.md).
2. Para la prueba manual extraer el paquete privado `Laboratorio-UX4B3.zip`. Abrir `Laboratorio.html` con Chrome en macOS o Windows, Safari en macOS o Edge en Windows. No se requiere servidor, sesión real ni claves. Comprobar el SHA del candidato en el laboratorio.
3. Pulsar **Reproducir todo** o seguir los pasos individuales. B congela una respuesta anterior, A guarda un cambio, B recupera el foco y luego recibe la respuesta retenida. El valor corregido coincide con A sin volver a pulsar ni recargar. Probar también visibilidad, reconexión, ráfaga y fallo temporal.
4. Con dos clientes del mismo titular, en 100 carreras controladas hubo 200 lecturas de inicialización, 100 lecturas retenidas y 100 posteriores. A escribió una vez por carrera. B nunca escribió. Antes de la corrección faltaban las 100 lecturas posteriores. La prueba de navegación ejecuta el hook y el editor con React y un DOM de laboratorio. Los transportes y datos son sintéticos.
5. El paquete de UX.4B.3 contiene ambos controladores. Las instrucciones de servidor local que siguen corresponden a paquetes anteriores.

## UX.4B.1A · Guardado incierto

El editor comparaba la selección solo con la base de apertura y el controlador podía resolver una coincidencia desde la última lectura local. Al perderse la confirmación de un envío, incluso después de revisar un conflicto, volver al valor de apertura podía desactivar Reintentar y la advertencia de cierre. En las cinco categorías se conserva ahora la última intención enviada por separado del borrador, la base usada para editar y el estado confirmado de la sesión.

- Reintentar sin cambiar la selección reutiliza la revisión enviada. Se mantiene el único reintento automático permitido ante un conflicto de otra categoría. Los fallos de transporte requieren intervención.
- «Consultar versión vigente» permite verificar sin reenviar. Tras cambiar el borrador, el botón principal ofrece «Verificar». Ambas rutas hacen una lectura autenticada independiente. El refresco por foco, visibilidad o conexión de `usePreferences` sigue conservando la caché ante fallos. Esa caché nunca confirma una verificación.
- Para actualizar la base debe coincidir la marca de la categoría y su contenido original, o la marca del envío pendiente más uno y su contenido. En este último caso se comprueba el resultado vigente, sin afirmar qué dispositivo escribió un valor idéntico. Las marcas posteriores, incluso si el contenido volvió al valor inicial, exigen revisar el conflicto. La lectura por sí sola nunca guarda el borrador.
- Un fallo al consultar conserva la edición y la incertidumbre. Una lectura válida muestra la versión comprobada. Si difiere del borrador hace falta Guardar, con la nueva revisión. Si ya coincide no se escribe. Al cerrar sin verificar se advierte que el envío pudo llegar y que se pierde el borrador. Al confirmar el cierre se solicita una nueva lectura. Sin conexión la lista puede conservar la última lectura disponible hasta la reconexión. El aviso del navegador al recargar depende de la plataforma.

## UX.4B.1A · Aviso localizado

En 320 × 568 con tema oscuro, al confirmar una pausa y reabrir de inmediato, el aviso de éxito ocupaba el centro de Limpiar selección. También podía interceptar una fila al desplazar Perfil. Se identifica únicamente el éxito de preferencias, se deja pasar el puntero y se retira con `toast.remove` antes de abrir cualquier editor de esa lista. No se cambia el Toaster compartido, los estilos, los errores ni Deshacer. Los controles de conflicto ya existentes conservan 14 px con la fuente raíz al 200 %. Se prueban foco, tamaño táctil y desplazamiento por separado.

## Reproducción privada de UX.4B.1A en Mac y Windows

Extraer el ZIP privado completo en una carpeta nueva. Usar Python 3.9 o posterior y almacenamiento del sitio con Web Locks. En macOS ejecutar `python3 server.py` y en Windows `py -3 server.py` desde esa carpeta. Abrir [el laboratorio](http://127.0.0.1:48987/) en el mismo equipo. Detener con Ctrl+C. Conservar aparte las copias de versiones anteriores.

1. [Respuesta perdida](http://127.0.0.1:48987/?caso=respuesta). En ambos paneles cambiar Omnívora por Vegetariana, guardar y volver a Omnívora. Probar Cancelar y Volver. En la revisión, Verificar muestra Vegetariana sin escritura y Guardar confirma Omnívora. Nueva copia vuelve a preparar la pérdida del primer acuse. Repetir la prueba con desconexión antes del envío y reconectar antes de verificar. El valor original debe evitar otra escritura cuando ya está vigente.
2. [Superposición](http://127.0.0.1:48987/?caso=aviso). En Fútbol y gimnasio guardar «Por ahora no entreno». Reabrir Entrenamiento de inmediato y tocar el centro de Limpiar selección. En la revisión se habilita Guardar. Se puede cancelar. Repetir abriendo otra categoría.
3. Comprobar sesiones, conflicto real, pérdida tras reintento, cambio de cuenta y pausa con los recorridos de UX.4B.1. Los datos del navegador y su transporte son sintéticos. Las pruebas SQL usan PostgreSQL y PostgREST independientes. El laboratorio privado de UX.4B.1A se probó en macOS con Chrome y WebKit. Windows y dispositivos físicos quedan pendientes.
4. Ejecutar `node --test tests/ux4b-personal-preferences.test.mjs tests/public-entry.test.mjs` y el ensayo de [PostgreSQL descartable](ux4b-sql.md). Verificar que el SHA de Candidato.txt coincida con la rama. Las comprobaciones técnicas generales se detallan al final.

## Auditoría y fuentes

- `onbDraft.ts` define las opciones y valida respuestas antes del alta. El borrador pendiente usa IndexedDB, nonce y vencimiento. `RegistrationGate.tsx` y `onboardingHandoff.ts` comprueban al titular antes y después de cada operación. La marca de Auth decide si se resuelve el alta. La identidad efectiva la determina el servidor.
- `onb1_registration.sql` guarda la respuesta confirmada en `onb1_private.registrations.preferences`. La operación de alta inicializa perfil y metas. `useAppStore` asocia el resultado de la sesión y la bienvenida al titular. Las cuentas anteriores sin respuestas conservan su perfil. UX.4B no llama a `complete`, no escribe en ese objeto y no solicita un nuevo registro.
- Antes, `ProfileView` delegaba en `RegistrationPreferences` un resumen de solo lectura. `ChatView` usaba las prioridades del alta para `orderCoachStarters`. Ahora ambos consumen el mismo estado vigente. Se ordenan exclusivamente sugerencias previamente elegibles. La observación principal, el texto del modelo y el acceso comercial no cambian.
- El sexo, edad, talla, peso base, actividad diaria y modo energético permanecen en Perfil. El peso medido, entrenamientos y hábitos siguen en los registros diarios. Las metas se resuelven con su propio historial y los objetivos deportivos con el panel de objetivos. Ninguna de esas variables se admite como preferencia editable en esta RPC.

## Comportamiento

El desplegable conserva su ubicación, cabecera e icono. Una cuenta sin respuestas ni ediciones ve un botón para configurar la primera categoría. Cada fila abre su propio editor con los identificadores y traducciones de ONB.1. Se pueden quitar opciones seleccionadas o limpiar toda la categoría y guardar. Cerrar con cambios ofrece conservar la edición o descartarla. La navegación protege también los demás cambios de Perfil.

| Grupo | Contenido | Efecto |
| --- | --- | --- |
| Alimentación | Tipo y elecciones múltiples | Declaración voluntaria sin modificar metas ni crear restricciones médicas. |
| Entrenamiento | Frecuencia y deportes | Al indicar una pausa se ocultan las actividades. Si se cambia de idea antes de guardar, reaparecen. Guardar la pausa conserva los últimos deportes confirmados aparte de las preferencias activas. Al retomar, «Recuperar mis deportes» los carga en el borrador. Se pueden editar antes de guardar. Limpiar y guardar la categoría descarta la lista recuperable. Se preservan entrenamientos y objetivos. |
| Ritmo y dificultades | Ritmo y obstáculos múltiples | Organización personal, sin ajuste de calorías ni del peso objetivo. |
| Apoyo del Coach | Prioridades múltiples | Orden de las sugerencias elegibles. La memoria y el aprendizaje mantienen su configuración. |
| Recordatorios | Sí, por ahora no o sin configurar | Interés declarado. No solicita permisos, programa avisos ni envía mensajes. |

## Flujo y recuperación

1. `db.requestPreferences` usa el transporte `ownedRpc` existente con sesión validada, token asociado y plazo de 20 segundos para la RPC. La operación de lectura devuelve los ocho campos iniciales confirmados, las categorías sustituidas, revisión y titular. Funciona incluso si la cuenta anterior carece de la marca de enrutamiento del alta.
2. `personalPreferences.ts` da prioridad a la presencia de una categoría guardada, incluso vacía, seguida por su valor inicial y finalmente ausencia. Los campos omitidos en una categoría editada quedan sin configurar. El valor booleano falso se conserva. La capa de presentación no recibe el peso meta del onboarding.
3. Se lee al entrar con perfil terminado, al volver a Perfil o Coach y al recuperar foco, visibilidad o conexión. Las lecturas simultáneas se agrupan. No hay sondeo continuo. Una segunda sesión abierta y quieta puede necesitar recobrar foco. El servidor controla la revisión aun si la pantalla no se actualizó todavía.
4. Al abrir se conserva una copia de la categoría, su última revisión y la revisión global. El borrador se asocia a una instancia de sesión. Se ignoran respuestas atrasadas. Si hay otra edición, el controlador compara la revisión de esa categoría, su valor y, para Entrenamiento, los deportes inactivos. Solo si permanece intacta puede usar una revisión global posterior. Un conflicto confirmado por el servidor permite como máximo un segundo envío automático por pulsación de Guardar. Ante otra carrera se deja el borrador abierto.
5. Si la categoría cambió, la interfaz muestra la versión actual. «Revisar mi borrador» mantiene las ediciones y toma la nueva base sin escribir. Hay que pulsar Guardar para reemplazarla. «Recuperar versión vigente» pide confirmar antes de descartar y toma el estado disponible al confirmar. Un tercer cambio también queda protegido. Una categoría que volvió a su valor anterior conserva la marca de su última modificación.
6. Ante una desconexión se ofrece Reintentar. Cada borrador conserva en memoria la revisión usada en el último envío incierto. Un reintento idéntico permite que el servidor confirme lo ya escrito aun si después cambió otra categoría. No se reintenta automáticamente por error de red. Se pierde el borrador al cerrar sesión, forzar recarga o terminar el proceso. El navegador recibe un aviso cuando hay cambios.
7. Si falta la RPC o la respuesta carece de revisiones válidas, falla la primera lectura y se ofrece reintentar. Un refresco fallido conserva la última versión confirmada sin volver al alta. Instalar la propuesta revisada antes de habilitar el cliente nuevo en cualquier futura prueba autorizada.

[Detalle de base de datos, permisos, pruebas, instalación y recuperación](ux4b-sql.md). El SQL se distribuye como propuesta independiente. No se incluye en el instalador INT.2 existente. Si hay que retirar la funcionalidad, restaurar primero el cliente anterior y conservar la tabla privada. El cliente anterior solo conoce las respuestas de alta. No borrar filas ni volver a completar el onboarding.

## Verificación específica de UX.4B.1

- Probar dos sesiones del mismo titular. Editar Alimentación mientras se guarda Recordatorios en la otra, con y sin refresco intermedio. Comprobar que ambos cambios persistan. Repetir con dos ediciones de Alimentación y comprobar que la segunda requiere una decisión explícita. Repetir tras perder la respuesta al reintento.
- Usar deportes confirmados, guardar una pausa, recargar y retomar en otra sesión. Comprobar que la recuperación solo prepare un borrador editable. Probar Cancelar, Guardar, y Limpiar selección seguido de Guardar. Verificar que la limpieza impida restaurar las opciones iniciales.
- El laboratorio anterior compara UX.4B y UX.4B.1. En Dos sesiones, usar el mismo perfil y la misma copia. La cuenta con Recordatorios activos permite pasar a «Por ahora no» mientras se cambia Alimentación. En el escenario de Fútbol y Gimnasio, guardar la pausa y después elegir otra frecuencia en una segunda sesión. «Recuperar mis deportes» prepara la selección sin guardarla. Elegir una frecuencia y guardar sin recuperar descarta la lista inactiva. El botón Limpiar selección seguido de Guardar deja la categoría sin configurar.
- El paquete simula transporte, autenticación y persistencia solo dentro del navegador. Las dos sesiones no sincronizan entre equipos físicos. Las opciones de cambio simultáneo y pérdida de respuesta pueden combinarse para perder el acuse del reintento. Para probar la base compartida usar dos clientes de PostgREST según la guía SQL. Se cubrieron la vuelta explícita al valor anterior y el reintento tras otra escritura.

## Validación y continuidad Mac / Windows

- Usar Node 24 y npm 11. Consultar la referencia remota y comparar el SHA del Draft. Para un directorio nuevo ejecutar `git worktree add --detach ../calori-ux4b-review origin/codex/ux4b-preferences`. Ejecutar `npm ci` allí. No compartir sesiones, claves o archivos de entorno. La rama está excluida de despliegues automáticos y los workflows incluyen la base UX.4A.
- Ejecutar `node --test tests/ux4b-personal-preferences.test.mjs tests/public-entry.test.mjs tests/chat-view.test.mjs` y la [validación descartable](ux4b-sql.md). Para el conjunto completo usar el entorno descartable de [INT.1](int1.md), con PostgreSQL y PostgREST en loopback. En macOS usar `TZ=UTC node --test tests/*.test.mjs`. En PowerShell usar `$env:TZ='UTC'` y `node --test (Get-ChildItem tests/*.test.mjs).FullName`. Verificar los contadores de pruebas omitidas.
- Ejecutar `npm run lint`, `npm run build`, `npx --no-install tsc -p <ruta> --noEmit` por cada `api/*/tsconfig.json` y `node scripts/int2/verify.mjs`. Seguir las guías de [Lab](mobile-foundation-8a.md) y [contratos de distribución](mobile-distribution-8b1.md). Revisar las cinco comprobaciones de GitHub en el SHA exacto.
- Extraer el ZIP privado completo. En macOS ejecutar `python3 server.py` y en Windows `py -3 server.py` desde la carpeta extraída. Abrir `http://127.0.0.1:48987/` en Chrome o Edge con almacenamiento habilitado. Detener con Ctrl+C. Las copias de prueba permanecen en el navegador de ese equipo. Comparar el SHA de Candidato.txt con el PR y no reutilizar bases de datos de ensayos anteriores.
- La comprobación de configuración y consumo no requiere Gemini, compras ni notificaciones. Las escrituras del laboratorio usan datos sintéticos. La prueba de PostgreSQL compara 14 tablas antes y después. No se ha validado esta versión en Staging, dispositivos físicos o servicios comerciales.
