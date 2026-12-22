# UX.4B.1 · Mis preferencias

El [Draft #187](https://github.com/MateoLitrenta/calori-tracker/pull/187) continúa en la misma rama. El punto de comparación visual es UX.4B en `3d1fe34ec49a62df473ef5df6017772644271854`. Mantener separadas las instalaciones locales de la propuesta original y de la propuesta revisada.

Rama `codex/ux4b-preferences` sobre [Draft #186](https://github.com/MateoLitrenta/calori-tracker/pull/186), commit `b9979b7ce0f41999309fc6e0a4b263b5ea71c707`. Entrega para revisión en laboratorio. La Preview de UX.4A.2 continúa en su versión anterior. Hace falta autorización separada para instalar la [propuesta SQL](../supabase/proposals/ux4b/001_preferences.sql) o publicar.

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

[Detalle de base de datos, permisos, pruebas, instalación futura y recuperación](ux4b-sql.md). El SQL se distribuye como propuesta independiente. No se incluye en el instalador INT.2 existente. Si hay que retirar la funcionalidad, restaurar primero el cliente anterior y conservar la tabla privada. El cliente anterior solo conoce las respuestas de alta. No borrar filas ni volver a completar el onboarding.

## Verificación específica de UX.4B.1

- Probar dos sesiones del mismo titular. Editar Alimentación mientras se guarda Recordatorios en la otra, con y sin refresco intermedio. Comprobar que ambos cambios persistan. Repetir con dos ediciones de Alimentación y comprobar que la segunda requiere una decisión explícita. Repetir tras perder la respuesta al reintento.
- Usar deportes confirmados, guardar una pausa, recargar y retomar en otra sesión. Comprobar que la recuperación solo prepare un borrador editable. Probar Cancelar, Guardar, y Limpiar selección seguido de Guardar. Verificar que la limpieza impida restaurar las opciones iniciales.
- El laboratorio compara UX.4B y UX.4B.1. En Dos sesiones, usar el mismo perfil y la misma copia. La cuenta con Recordatorios activos permite pasar a «Por ahora no» mientras se cambia Alimentación. En el escenario de Fútbol y Gimnasio, guardar la pausa y después elegir otra frecuencia en una segunda sesión. «Recuperar mis deportes» prepara la selección sin guardarla. Elegir una frecuencia y guardar sin recuperar descarta la lista inactiva. El botón Limpiar selección seguido de Guardar deja la categoría sin configurar.
- El paquete simula transporte, autenticación y persistencia solo dentro del navegador. Las dos sesiones no sincronizan entre equipos físicos. Las opciones de cambio simultáneo y pérdida de respuesta pueden combinarse para perder el acuse del reintento. Para probar la base compartida usar dos clientes de PostgREST según la guía SQL. Se cubrieron la vuelta explícita al valor anterior y el reintento tras otra escritura.

## Validación y continuidad Mac / Windows

- Usar Node 24 y npm 11. Consultar la referencia remota y comparar el SHA del Draft. Para un directorio nuevo ejecutar `git worktree add --detach ../calori-ux4b-review origin/codex/ux4b-preferences`. Ejecutar `npm ci` allí. No compartir sesiones, claves o archivos de entorno. La rama está excluida de despliegues automáticos y los workflows incluyen la base UX.4A.
- Ejecutar `node --test tests/ux4b-personal-preferences.test.mjs tests/public-entry.test.mjs tests/chat-view.test.mjs` y la [validación descartable](ux4b-sql.md). Para el conjunto completo usar el entorno descartable de [INT.1](int1.md), con PostgreSQL y PostgREST en loopback. En macOS usar `TZ=UTC node --test tests/*.test.mjs`. En PowerShell usar `$env:TZ='UTC'` y `node --test (Get-ChildItem tests/*.test.mjs).FullName`. Verificar los contadores de pruebas omitidas.
- Ejecutar `npm run lint`, `npm run build`, `npx --no-install tsc -p <ruta> --noEmit` por cada `api/*/tsconfig.json` y `node scripts/int2/verify.mjs`. Seguir las guías de [Lab](mobile-foundation-8a.md) y [contratos de distribución](mobile-distribution-8b1.md). Revisar las cinco comprobaciones de GitHub en el SHA exacto.
- Extraer el ZIP privado completo. En macOS ejecutar `python3 server.py` y en Windows `py -3 server.py` desde la carpeta extraída. Abrir `http://127.0.0.1:48977/` en Chrome o Edge con almacenamiento habilitado. Detener con Ctrl+C. Las copias de prueba permanecen en el navegador de ese equipo. Comparar el SHA de Candidato.txt con el PR y no reutilizar bases de datos de ensayos anteriores.
- La comprobación de configuración y consumo no requiere Gemini, compras ni notificaciones. Las escrituras del laboratorio usan datos sintéticos. La prueba de PostgreSQL compara 14 tablas antes y después. No se ha validado esta versión en Staging, dispositivos físicos o servicios comerciales.
