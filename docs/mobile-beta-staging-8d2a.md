# Calori Beta · Instalación controlada de Staging 8D.2A

El 10 de diciembre de 2026 se aplicaron las 20 piezas SQL aprobadas de `c37fb39fe1ef2c656f919cae572612a57f95f8c3` en `calori-staging` (`lydxhwudfbfpcgftvrkp`, PostgreSQL 17.12, Ohio). Se verificaron los hashes y los finales LF antes de iniciar. La sesión autenticada de `psql` usó el Session pooler con `sslmode=verify-full` y la CA del proyecto. El preflight confirmó que las tablas públicas, Auth y Storage estaban vacíos. Se cerraron las altas públicas de Auth y se verificó `disable_signup=true` en el endpoint alojado.

## Resultado de las etapas

1. **Bootstrap.** Se aplicaron la base, las ocho migraciones incluidas y el preflight legacy.
2. **Seguridad y RLS.** La actualización completó su transacción.
3. **Postflight de seguridad.** Pasaron las comprobaciones versionadas.
4. **Permisos.** El operador pasó el control de catálogo tras el bootstrap.
5. **Registros atómicos.** La preparación dejó el protocolo en `prepared` y la activación lo pasó a `atomic`.
6. **Macronutrientes.** Se verificó `on | before | atomic`, se aplicó la migración y se verificó `on | after | atomic`.
7. **Postflight Beta.** El control devolvió `mobile-beta-schema-ok` y `psql_exit=0`. La sesión usó `ON_ERROR_STOP=1` y cada etapa se registró por separado.

La auditoría posterior, de solo lectura, confirmó RLS en `profiles`, `daily_logs`, `meals`, `workouts`, `coach_goals`, las tablas privadas de registros y las cuotas. `avatars` y `meal-photos` son privados y tienen sus ocho políticas de propietario. `anon` y `authenticated` no omiten RLS. Los RPC de registros y regularización de objetivos excluyen a `anon`. La reserva de cuota excluye tanto a `anon` como a `authenticated` y permite a `service_role`. Los esquemas comerciales y de eliminación están ausentes. Antes de sembrar el ensayo se comprobaron cero usuarios y cero objetos. La instalación partió de un esquema vacío y SQL versionado.

## Pruebas alojadas

El ensayo usa Auth Admin para las dos cuentas sintéticas reservadas, Auth para iniciar sesión, PostgREST para registros y objetivos, y Storage para imágenes privadas. El script valida el ref de la clave de operador antes de enviarla. Emite resultados por fase y conserva únicamente etiquetas de prueba en su salida.

Auth alojado creó las dos cuentas sintéticas y confirmó los inicios de sesión de A y B. A creó su perfil, subió y descargó las dos imágenes propias y realizó el guardado atómico mediante PostgREST. La comprobación del resultado esperaba un campo `ok` que el RPC no devuelve. El RPC había confirmado el guardado y dejó un recibo con `operation_id`, `day_id`, `version` y `generation`. Se corrigió la aserción en el script y se detuvo la ejecución alojada.

El recuento posterior confirmó dos cuentas sintéticas, ningún otro usuario, un perfil, un día, una comida, un entrenamiento, dos objetos y un recibo de guardado. Quedan pendientes los controles funcionales de objetivos y cuotas, y la lectura y modificación cruzadas entre A y B. La ejecución se puede retomar con un procedimiento revisado para las cuentas ya existentes. El script de arranque limpio rechaza automáticamente un proyecto con usuarios. Los datos sintéticos quedaron en Staging.

## Recuperación

El panel de Staging mostraba un respaldo seleccionable del 10 de diciembre de 2026 a las 12:04:52 UTC, anterior a la instalación. Se verificó la opción de restaurar sin iniciarla. Si se interrumpe una instalación futura, conservar la evidencia, detenerse y verificar el último estado confirmado antes de decidir cómo recuperar. Para una aplicación parcial, el punto previo de este mismo proyecto es la referencia de recuperación, con autorización específica. La copia de base cubre el esquema y los metadatos de Storage. La recuperación de binarios requiere un procedimiento separado si ya hubiera archivos. [Respaldo de Staging](https://supabase.com/dashboard/project/lydxhwudfbfpcgftvrkp/database/backups/scheduled) · [Alcance de los respaldos](https://supabase.com/docs/guides/platform/backups)

## Pendientes para conectar la API Beta

Validar dominio, claves exclusivas de Staging, Auth y orígenes permitidos para Beta. Revisar cuotas de IA con proveedores sintéticos, correo y retornos PKCE. Autorizar y verificar el Preview de Vercel de Beta en una etapa separada. La instalación no configuró Vercel, clientes móviles, Gemini ni pagos.
