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

### Continuación con A y B

El recuento previo coincidió con la [auditoría del PR #134](https://github.com/MateoLitrenta/calori-tracker/pull/134#issuecomment-7587578888). El script requiere `--resume` y confirma que Auth contiene exactamente las dos cuentas esperadas, con correo confirmado. Auth Admin genera un enlace de un solo uso para cada cuenta existente y el cliente valida el token por Auth. Los enlaces no se envían por correo ni se registran. La clave de operador se ingresa por un prompt privado y el script verifica su ref antes de usarla.

El 10 de diciembre de 2026 el ensayo alojado terminó con `HOSTED_AB_OK 17` y código `0`.

- **Controles 1–4.** Altas públicas cerradas, dos buckets privados, rutas comerciales y de eliminación ausentes en el origen de Staging, identidades A y B verificadas y estado previo confirmado.
- **Controles 5–12.** Cada cuenta descargó sus dos imágenes directamente y por enlace firmado. A conservó intactos su registro y su generación. B completó su primer guardado atómico. Ambas cuentas leyeron macros `0`, `12.3` y `null`, crearon y leyeron sus objetivos y verificaron que la cuota sólo se puede reservar desde servidor. El límite de una solicitud bloqueó la segunda por cuenta.
- **Controles 13–16.** En ambos sentidos PostgREST ocultó el perfil, los días, comidas, entrenamientos y objetivos del otro usuario. Rechazó las modificaciones probadas a perfil, comida y objetivo, y el borrado del objetivo auxiliar ajeno. Ambos buckets rechazaron descarga, firma, modificación y borrado ajenos. Se confirmó la integridad de los archivos desde cada sesión propietaria.
- **Control 17.** Se cerraron ambas sesiones de prueba.

La verificación posterior del catálogo confirmó dos usuarios sintéticos y ningún otro, dos perfiles, dos días, dos comidas, dos entrenamientos, dos recibos atómicos, cuatro objetivos, dos filas de cuota y ocho objetos privados. Los cuatro archivos auxiliares de las comprobaciones de borrado quedaron preservados. No se reinstaló el esquema ni se borraron los datos. Pasaron 33 regresiones locales de Beta, transporte móvil y distribución.

## Recuperación

El panel de Staging mostraba un respaldo seleccionable del 10 de diciembre de 2026 a las 12:04:52 UTC, anterior a la instalación. Se verificó la opción de restaurar sin iniciarla. Si se interrumpe una instalación futura, conservar la evidencia, detenerse y verificar el último estado confirmado antes de decidir cómo recuperar. Para una aplicación parcial, el punto previo de este mismo proyecto es la referencia de recuperación, con autorización específica. La copia de base cubre el esquema y los metadatos de Storage. La recuperación de binarios requiere un procedimiento separado si ya hubiera archivos. [Respaldo de Staging](https://supabase.com/dashboard/project/lydxhwudfbfpcgftvrkp/database/backups/scheduled) · [Alcance de los respaldos](https://supabase.com/docs/guides/platform/backups)

## Pendientes para conectar la API Beta

El esquema y el aislamiento de Staging están verificados para pasar a la preparación de la conexión. Antes de conectar Vercel Beta, aprobar el origen HTTPS y sus variables exclusivas de Staging, confirmar que el Preview identifica ese proyecto y ensayar las rutas de Beta con proveedores sintéticos. El ensayo con Auth Admin no certifica correo transaccional ni retornos PKCE en dispositivos. La instalación no configuró Vercel, clientes móviles, Gemini ni pagos.
