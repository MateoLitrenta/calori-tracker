# Calori Beta · Línea base de datos 8D.1

La beta requiere un proyecto Supabase independiente. Su punto de partida se construye con SQL versionado y un proyecto vacío. Las altas de prueba se hacen después de endurecer las políticas y validar el esquema. El respaldo de Production y los datos de los laboratorios anteriores quedan fuera de la preparación. El historial de `supabase/migrations` por sí solo carece de las tablas base y de las propuestas de seguridad y registros.

## Ensayo reproducible desde cero

`scripts/staging/mobile-beta-schema-local.psql` reúne las propuestas existentes y ejecuta sus controles. Acepta sólo una sesión de loopback TCP a la base descartable `calori_beta_8d1`, con reconocimiento explícito. Aborta si Auth ya tiene identidades, Storage tiene objetos o la base trae esquemas comerciales o de eliminación. El bootstrap también rechaza tablas Calori y buckets de aplicación preexistentes. La secuencia completa conserva las transacciones individuales de cada propuesta.

```sh
COACH_TEST_POSTGRES_BIN=<directorio-de-PostgreSQL-17> \
COACH_TEST_POSTGRES_TMP=<directorio-temporal-fuera-del-repo> \
node --test tests/mobile-beta-schema.test.mjs
```

El test levanta PostgreSQL 17 local en un puerto efímero, crea la base y añade el [contrato SQL de Auth y Storage](../tests/fixtures/staging-platform-contract.sql). Ese contrato de ensayo reproduce las relaciones y roles requeridos y carece de un servicio Auth, correo, subida de binarios y URLs firmadas. El test aplica la cadena real, verifica los macronutrientes y guarda comidas y entrenamientos mediante el RPC atómico. Comprueba objetivos, aislamiento de A y B en registros y rutas privadas, rechazo de escrituras directas, y reserva de cuotas técnicas sólo con el rol servidor. También rechaza la base equivocada, la repetición de la preparación y un bucket público tras el ensayo.

En macOS con PostgreSQL 17.11 aprobaron **cinco pruebas, sin omisiones**. La prueba elimina únicamente su instancia temporal.

## Secuencia para el proyecto alojado, pendiente de autorización

1. Verificá en el panel el ref del nuevo Supabase y el proyecto al que pertenece el endpoint de conexión. Prepará un servicio local privado de `psql` con TLS verificado, sin exponer credenciales en comandos, frontend o CI. Comprobá la ausencia de tablas de Calori, usuarios y objetos antes de cualquier DDL. Revisá los roles y los permisos del operador y la versión PostgreSQL contra el ensayo. Con el nuevo proyecto aún fuera de alcance de la API de Calori, mantené deshabilitadas las altas y no conectes el paquete Beta.
2. Ejecutá [010_bootstrap.psql](../supabase/proposals/staging-v9-1/010_bootstrap.psql), que instala la base V9.1, las ocho migraciones versionadas y su preflight. Aplica una forma inicial legacy para reproducir el historial del repo. Inmediatamente aplicá [020_upgrade.sql](../supabase/proposals/security-rls-v9-1/020_upgrade.sql) y comprobá [030_postflight.sql](../supabase/proposals/security-rls-v9-1/030_postflight.sql). No emitas sesiones ni distribuyas la clave publicable mientras la forma inicial esté instalada.
3. Consultá [000_operator_readonly.sql](../supabase/proposals/transactional-records-v9-2/000_operator_readonly.sql) con la conexión que aplicará la preparación. Incluí capacidad de crear el rol de escritura, administración de `authenticated`, acceso a `auth.users` para referencias y los permisos concedibles de lectura de Storage. Si el catálogo alojado difiere, detené la preparación. Aplicá [001_prepare](../supabase/proposals/transactional-records-v9-2/001_prepare.sql) y [002_activate](../supabase/proposals/transactional-records-v9-2/002_activate.sql) para pasar a `atomic`. Esa activación revoca escrituras directas de registros diarios y sus hijos.
4. Corré [meal-macros-schema-check.sql](../scripts/staging/meal-macros-schema-check.sql) con la variable psql `macro_stage=before`. Revisá `on|before|atomic`, aplicá [005_meal_macronutrients.sql](../supabase/proposals/transactional-records-v9-2/005_meal_macronutrients.sql) y repetí con `macro_stage=after`. Debe confirmar `on|after|atomic`. Corré también el [postflight de beta de sólo lectura](../scripts/staging/mobile-beta-schema-check.sql), que verifica RLS, los buckets y la ausencia de esquemas comerciales y de eliminación. Las propuestas comerciales y 8C quedan sin aplicar en staging de beta.
5. Registrá el SHA y resultado de cada paso. Si la preparación se interrumpe, revisá el último estado confirmado antes de reintentar. El archivo compuesto es para el ensayo local, y cada propuesta alojada se revisa por separado y se ejecuta con `psql -X -v ON_ERROR_STOP=1`. Esta secuencia no certifica un historial oficial de migraciones remoto. Registrarlo y convertirlo en una ruta administrada de CI requiere reconciliar el catálogo final y las propuestas con la herramienta de migración elegida, sin rellenar el historial ni copiar un dump real. [Guía de Supabase CLI](https://supabase.com/docs/guides/local-development/overview)

## Condiciones para probar la API y los dispositivos

| Área | Comprobación pendiente en staging |
| --- | --- |
| Auth | Configurá el origen y los dos retornos HTTPS exactos aprobados, desde el proyecto de staging. Acceso con identidades nuevas y controladas, correo separado, confirmación y recuperación PKCE. Probá reinicio, cierre y cambio de cuenta, enlace usado, vencido y de otro canal. [URLs de retorno](https://supabase.com/docs/guides/auth/redirect-urls) |
| Correo | Supabase SMTP de prueba restringe los destinatarios al equipo y tiene un límite bajo. Para testers externos hace falta aprobar SMTP independiente y una identidad remitente de staging. Verificá que el proveedor conserve las URLs tal como las necesita PKCE. [SMTP de Supabase](https://supabase.com/docs/guides/auth/auth-smtp) |
| Registros y objetivos | Con cuentas A y B, probá persistencia y propiedad en comidas, macronutrientes, entrenamientos, perfil y objetivos. Validá RPC desde PostgREST del proyecto y mantené expuesto sólo el esquema API requerido. [Control de acceso a datos](https://supabase.com/docs/guides/api/securing-your-api) |
| Storage | `avatars` privado admite JPEG/WebP hasta 512 KiB. `meal-photos` privado admite JPEG hasta 1 MiB. Subí y recuperá una imagen propia, rechazá el intento ajeno y probá el vencimiento del enlace firmado evitando que se comparta con otro titular. La prueba SQL verifica políticas, el ensayo alojado debe verificar además binarios y caché. [RLS de Storage](https://supabase.com/docs/guides/storage/security/access-control) |
| IA y cuotas | Consumí el cupo técnico de staging desde la API autorizada y comprobá denegación al llegar al límite. El RPC `reserve_ai_quota` queda reservado al servidor. Con IA sintética probá texto, estimación, imagen y dictado con medios de ensayo. |
| Pagos y 8C | Certificá las rutas de pagos, portal, webhooks y eliminación deshabilitadas en el backend de beta y el estado comercial inactivo. Mantené la propuesta SQL de 8C y la activación comercial fuera de la secuencia. |

La equivalencia con el esquema hospedado, el correo remoto, binarios y los dispositivos físicos quedan como verificaciones separadas antes de invitar testers.
