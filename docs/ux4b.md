# UX.4B · Mis preferencias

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
| Entrenamiento | Frecuencia y deportes | Al indicar una pausa se ocultan las actividades. Si se cambia de idea antes de guardar, reaparecen. Guardar la pausa quita los deportes declarados, preservando entrenamientos y objetivos. |
| Ritmo y dificultades | Ritmo y obstáculos múltiples | Organización personal, sin ajuste de calorías ni del peso objetivo. |
| Apoyo del Coach | Prioridades múltiples | Orden de las sugerencias elegibles. La memoria y el aprendizaje mantienen su configuración. |
| Recordatorios | Sí, por ahora no o sin configurar | Interés declarado. No solicita permisos, programa avisos ni envía mensajes. |

## Flujo y recuperación

1. `db.requestPreferences` usa el transporte `ownedRpc` existente con sesión validada, token asociado y plazo de 20 segundos para la RPC. La operación de lectura devuelve los ocho campos iniciales confirmados, las categorías sustituidas, revisión y titular. Funciona incluso si la cuenta anterior carece de la marca de enrutamiento del alta.
2. `personalPreferences.ts` da prioridad a la presencia de una categoría guardada, incluso vacía, seguida por su valor inicial y finalmente ausencia. Los campos omitidos en una categoría editada quedan sin configurar. El valor booleano falso se conserva. La capa de presentación no recibe el peso meta del onboarding.
3. Se lee al entrar con perfil terminado, al volver a Perfil o Coach y al recuperar foco, visibilidad o conexión. Las lecturas simultáneas se agrupan. No hay sondeo continuo. Una segunda sesión abierta y quieta puede necesitar recobrar foco. El servidor controla la revisión aun si la pantalla no se actualizó todavía.
4. El editor conserva la revisión de apertura. La escritura reemplaza una sola categoría, rechaza el doble envío y requiere confirmación de titular, contenido y revisión. Se ignoran lecturas atrasadas y respuestas posteriores al cambio de sesión. Una revisión por titular puede generar un conflicto conservador aunque los dispositivos editaran categorías distintas.
5. Si falla el envío, el borrador queda en el editor y se puede reintentar manualmente. Un reintento de una respuesta perdida conserva la revisión original. Si hubo otra modificación, se ofrece recuperar la versión vigente con confirmación de descarte. No se fusionan cambios silenciosamente. Los borradores se mantienen en memoria mientras el editor esté montado. Recargar, terminar sesión o cerrar el proceso puede descartarlos. El navegador recibe un aviso de salida cuando hay cambios.
6. Si falta la RPC, una primera lectura muestra error y reintento. No se restauran las respuestas originales como si fueran preferencias vigentes. Tras una lectura correcta, un refresco fallido mantiene la última versión confirmada y las escrituras siguen sujetas a revisión.

[Detalle de base de datos, permisos, pruebas, instalación futura y recuperación](ux4b-sql.md). El SQL se distribuye como propuesta independiente. No se incluye en el instalador INT.2 existente. Si hay que retirar la funcionalidad, restaurar primero el cliente anterior y conservar la tabla privada. El cliente anterior solo conoce las respuestas de alta. No borrar filas ni volver a completar el onboarding.

## Validación y continuidad Mac / Windows

- Usar Node 24 y npm 11. Consultar la referencia remota y comparar el SHA del Draft. Para un directorio nuevo ejecutar `git worktree add --detach ../calori-ux4b-review origin/codex/ux4b-preferences`. Ejecutar `npm ci` allí. No compartir sesiones, claves o archivos de entorno. La rama está excluida de despliegues automáticos y los workflows incluyen la base UX.4A.
- Ejecutar `node --test tests/ux4b-personal-preferences.test.mjs tests/public-entry.test.mjs tests/chat-view.test.mjs` y la [validación descartable](ux4b-sql.md). Para el conjunto completo usar el entorno descartable de [INT.1](int1.md), con PostgreSQL y PostgREST en loopback. En macOS usar `TZ=UTC node --test tests/*.test.mjs`. En PowerShell usar `$env:TZ='UTC'` y `node --test (Get-ChildItem tests/*.test.mjs).FullName`. Verificar los contadores de pruebas omitidas.
- Ejecutar `npm run lint`, `npm run build`, `npx --no-install tsc -p <ruta> --noEmit` por cada `api/*/tsconfig.json` y `node scripts/int2/verify.mjs`. Seguir las guías de [Lab](mobile-foundation-8a.md) y [contratos de distribución](mobile-distribution-8b1.md). Revisar las cinco comprobaciones de GitHub en el SHA exacto.
- Para el laboratorio privado, extraer el ZIP completo, ejecutar `python3 server.py` en macOS o `py -3 server.py` en Windows y abrir la URL de loopback indicada. Usar dos vistas de la versión nueva con el mismo escenario y la misma clave para provocar conflicto. El laboratorio simula autenticación y servicios con datos sintéticos locales. Su almacenamiento de navegador no sincroniza equipos físicos. Dos clientes HTTP separados contra PostgREST local prueban la base compartida.
- La comprobación de configuración y consumo no requiere Gemini, compras ni notificaciones. Las escrituras del laboratorio usan datos sintéticos. La prueba de PostgreSQL compara 14 tablas antes y después. No se ha validado esta versión en Staging, dispositivos físicos o servicios comerciales.
