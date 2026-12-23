# UX.4B · Persistencia de Mis preferencias

**Estado en UX.4B.3.** La versión revisada se instaló una sola vez en Staging durante UX.4B.2 como `20261223072044 ux4b_preferences_187`. Se comprobó la huella del SQL registrado y se conservaron las 31 huellas previas al terminar las pruebas. UX.4B.3 solo cambia la sincronización del cliente. No requiere SQL adicional. No repetir la instalación en Staging. Los procedimientos de instalación siguientes se conservan como referencia para bases vacías y ensayos aislados.

[Propuesta incremental](../supabase/proposals/ux4b/001_preferences.sql) y [ensayo reproducible](../tests/ux4b-preferences-postgres.test.mjs). UX.4B.1 se validó en dos instalaciones locales descartables sin una instalación previa de UX.4B. La propuesta queda fuera de `supabase/migrations` y requiere autorización independiente antes de instalarla en cualquier servicio remoto.

## UX.4B.1A · Integridad del contrato

El cliente utiliza las operaciones de lectura y guardado ya disponibles. El archivo de la propuesta conserva la huella SHA-256 `36330d68dc479cc652f0f53cf3f17d2db463360614cfd456f877e43e30748c24` de UX.4B.1. En macOS usar `shasum -a 256 supabase/proposals/ux4b/001_preferences.sql`. En PowerShell usar `Get-FileHash supabase/proposals/ux4b/001_preferences.sql -Algorithm SHA256`.

El nuevo ensayo compara la versión física de una fila mediante `xmin` en el clúster descartable. Simula un fallo antes del envío y otro después de confirmar la transacción. Verificar conserva la fila en ambos casos. Solo la restauración explícita avanza la revisión. Si otra sesión ya revirtió el cambio, la lectura informa conflicto. El conjunto específico pasa de 14 a 15 resultados, incluidos los dos grupos. Esta prueba precedió a la instalación de UX.4B.2.

## Contrato y privacidad

La RPC `public.calori_preferences_v1(p_owner uuid, p_command jsonb)` es la única entrada por PostgREST. El titular procede de `auth.uid()`. El parámetro `p_owner` sirve para rechazar un cambio de sesión, incluso cuando quedó un borrador abierto. La RPC pública usa los permisos del invocador. El acceso privilegiado se limita a `ux4b_private.exchange` con `search_path` vacío, comparación obligatoria de identidad y permisos de ejecución explícitos. Se rechazan el rol anónimo, las sesiones anónimas, la identidad ajena y los tokens de titulares ya eliminados.

La tabla privada tiene RLS habilitada y carece de políticas y permisos de acceso directo para clientes. El rol autenticado tiene uso del esquema privado y ejecución de la función de intercambio, sin permisos sobre la tabla ni el validador. El esquema privado debe permanecer fuera de los esquemas expuestos por PostgREST.

- `{"op":"read"}` devuelve una instantánea sin insertar filas. Contiene `owner`, `revision`, `categoryRevisions`, `initial`, `overrides` y `conflict`. La revisión inicial es cero con ambos mapas vacíos. Solo puede aparecer `pausedSports` en una pausa que tenga una lista recuperable.
- `initial` proyecta solo los ocho campos admitidos de la fila confirmada de ONB.1. Un alta pendiente o una cuenta anterior devuelve `{}`. No se exponen el comprobante, los datos personales, la actividad cotidiana, el objetivo energético ni el peso deseado mediante esta operación.
- `{"op":"save","revision":0,"category":"food","value":{"diet":"vegetarian"}}` reemplaza una sola categoría completa. Si se omiten los extras, dejan de estar configurados. Las demás categorías conservan su valor.
- `{"op":"save","revision":1,"category":"food","value":{}}` deja una marca explícita de borrado. Solo las categorías sin clave en `overrides` heredan las respuestas de `initial`. El cliente conserva el significado de `false` en recordatorios.

| Categoría | Campos opcionales permitidos |
| --- | --- |
| food | diet, extras |
| training | frequency, sports |
| pace | pace, barriers |
| coach | coach |
| reminders | reminders |

Los valores y las listas se validan en el servidor. Las listas presentes deben contener opciones permitidas y únicas. Al declarar que no entrena se envía únicamente `frequency: "none"` dentro de entrenamiento. La marca de ONB.1 `sports: ["none"]` pertenece a la fuente inicial. Para retirar una selección múltiple se omite el campo, sin enviar una lista vacía.

Al guardar una pausa, el servidor toma los deportes activos de la última versión confirmada de Entrenamiento. Solo consulta las respuestas iniciales si la categoría nunca se reemplazó. Guarda la lista en `paused_sports` en la misma fila y transacción. Durante una pausa con deportes recuperables, la RPC añade `pausedSports` al nivel superior de la respuesta. Los comandos de entrada siguen siendo los de la versión anterior. Reanudar o guardar una limpieza de la categoría elimina la lista. Un reenvío idéntico o el cambio de otra categoría la conserva.

UX.4B.1 modificó la propuesta original antes de su instalación en Staging. El script se instala una sola vez en una base sin UX.4B. Si el esquema ya existe, detener la instalación y preparar por separado una actualización incremental sin perder datos.

Existe una sola fila por titular. Se serializan los guardados en `READ COMMITTED` incluso en la primera escritura. La revisión global avanza una vez ante cada cambio efectivo. El servidor registra en `category_revisions` la última revisión global de cada categoría editada, incluso vacía. Se exigen claves idénticas a las de `overrides`, enteros positivos distintos y máximo igual a la revisión global. El cliente no puede especificar ni las marcas ni la lista inactiva.

Un comando con revisión desactualizada recibe conflicto sin escritura, salvo si coincide exactamente el valor y la última revisión de esa categoría equivale a la revisión solicitada más uno. Así se puede conciliar una respuesta perdida tras actualizar otra categoría. Si la categoría cambió y volvió a su valor anterior, la nueva marca impide reconocer un reenvío obsoleto. El cliente únicamente puede conciliar otra categoría sin intervención cuando la propia conserva marca y contenido. Hay como máximo un reintento automático por guardado explícito. Cada intento atraviesa los mismos controles de titular y revisión.

La baja de la identidad en Auth elimina la fila mediante la clave foránea en cascada. Cuando existe el procedimiento de baja 8C, el intercambio respeta el bloqueo de la cuenta desde el inicio de la operación. En el esquema INT.2 sin 8C se verifica que el titular aún exista. No se instala el sistema 8C mediante esta propuesta.

## Reproducción local en Mac y Windows

Usar Node 24 y `npm ci` en un árbol de trabajo limpio. PostgreSQL 17 y PostgREST 16.5 deben estar disponibles como binarios nativos. El usuario local necesita poder abrir puertos de bucle local e iniciar clústeres temporales. No se usa una URL de base externa, claves reales ni cuentas de Staging. Los comandos se ejecutan desde la raíz del repositorio. Adaptar las rutas privadas a cada equipo.

### macOS con zsh o bash

```sh
export COACH_TEST_POSTGRES_BIN="/ruta/privada/postgresql/17/bin"
export SECURITY_TEST_POSTGREST_BIN="/ruta/privada/postgrest"
export COACH_TEST_POSTGRES_TMP="$(mktemp -d)"
export TZ=UTC
node --test --test-reporter=tap tests/ux4b-preferences-postgres.test.mjs
```

### Windows con PowerShell

```powershell
$env:COACH_TEST_POSTGRES_BIN = 'C:\Program Files\PostgreSQL\17\bin'
$env:SECURITY_TEST_POSTGREST_BIN = 'C:\tools\postgrest\postgrest.exe'
$env:COACH_TEST_POSTGRES_TMP = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
$env:TZ = 'UTC'
node --test --test-reporter=tap tests/ux4b-preferences-postgres.test.mjs
```

Usar la biblioteca local de PostgreSQL si PostgREST requiere `libpq` en una ruta específica. Verificar que no haya pruebas omitidas. El entorno de Mac se ensayó con Node 24.22.2, PostgreSQL 17.11 y PostgREST 16.5. Pasaron los 14 resultados específicos que contabiliza Node, incluidos los dos grupos principales. Windows nativo queda pendiente.

### Alcance de la evidencia

- Dos clústeres independientes en `127.0.0.1`. El primero ensaya una instalación limpia con INT.1 y 8C. El segundo usa el delta de INT.2, una identidad anterior a ONB.1, cinco identidades de evaluación sintéticas y datos previos. En ambos se instalan UX.2B y UX.2C antes de UX.4B.
- PostgreSQL, la RPC, los roles, RLS, PostgREST y los clientes HTTP son reales y locales. Las tablas de Auth y Storage y los tokens de prueba son sintéticos. La interrupción de la respuesta se simula después de la escritura real. Se crean sesiones de cliente independientes, sin iniciar sesión en un proveedor externo.
- Se comprueban la recuperación de una instalación fallida, solicitudes inválidas, intentos de definir la lista de recuperación desde el cliente, pausa y reanudación, titular ajeno, permisos directos, error de un cliente desactualizado, dos peticiones HTTP concurrentes que esperan el mismo bloqueo, doble guardado, relectura en otro cliente y actualización del orden de sugerencias disponibles del Coach.
- La actualización compara conteos y SHA-256 de las filas ordenadas de 14 tablas, incluidas respuestas iniciales, datos nutricionales, metas, objetivos, memoria, favoritos, suscripciones y consumo. También valida que los lectores de ONB.1 sigan devolviendo las respuestas originales.
- La baja ensayada ejecuta inicio, preparación y finalización del procedimiento SQL de 8C. La eliminación de la identidad se reproduce sobre el esquema Auth local y se verifica la eliminación en cascada. No acredita una baja remota con GoTrue ni la ejecución de las aplicaciones Beta instaladas.

## Instalación futura y recuperación

1. Con autorización específica, verificar destino, SHA aprobado, huella del archivo SQL, propietario de las funciones, esquema de Auth, disponibilidad de `onb1_private.registrations` y `onb1_private.selection(jsonb,text[],integer)`, roles y permisos. Si aparece un esquema `ux4b_private` o una RPC homónima, detenerse y diagnosticar. No repetir la instalación automáticamente.
2. Confirmar un respaldo recuperable y registrar huellas previas. Ensayar sobre una copia aislada que reproduzca el entorno. El único delta de esta etapa es el archivo de propuesta. No ejecutar los datos de prueba ni la instalación completa del laboratorio contra un servicio remoto.
3. Aplicar una sola vez el archivo completo con parada al primer error. Tiene transacción propia y solicita recargar el esquema de PostgREST al confirmar. No realiza copia inicial, cambios en el escritor de registros ni sustituciones de funciones previas. Verificar RLS, privilegios, firma y contrato con titulares sintéticos autorizados antes de habilitar un cliente nuevo.
4. Ante error antes del commit, comprobar que la transacción se revirtió y que los objetos anteriores conservan sus huellas. Si el resultado del commit es incierto, inspeccionar el catálogo primero.
5. Para una reversión funcional autorizada después del commit, retirar el cliente nuevo y suspender ambas entradas sin eliminar la tabla ni perder su revisión. Los clientes antiguos seguirán mostrando sus respuestas iniciales. Asegurar que no se presenten como preferencias actualizadas.

```sql
begin;
revoke execute on function public.calori_preferences_v1(uuid,jsonb),
  ux4b_private.exchange(uuid,jsonb) from authenticated;
notify pgrst, 'reload schema';
commit;
```

6. Para reactivar con autorización, comprobar la integridad de tabla y funciones y restaurar únicamente los permisos previos. Volver a contrastar revisión, contenido y aislamiento antes de recuperar el cliente.

```sql
begin;
grant execute on function public.calori_preferences_v1(uuid,jsonb),
  ux4b_private.exchange(uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
```

Si hay daños de almacenamiento, recuperar primero en una copia aislada. Conciliar las revisiones y los titulares vigentes antes de restaurar cualquier fila. No reintroducir preferencias de cuentas eliminadas ni sobrescribir ediciones posteriores.
