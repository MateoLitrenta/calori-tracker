# CALORI V1.0 · IA.1 · Recibos y descarte de operaciones del diario

**Propuesta incremental local, sin instalar en servicios remotos.** La instalación en cada entorno requiere autorización específica. El único archivo de instalación es [001_record_receipts.sql](../supabase/proposals/v1-ia1/001_record_receipts.sql).

## Por qué se necesita

El escritor transaccional V9.2 ya guarda en la misma transacción el cambio, la generación nueva del titular y el recibo por UUID. Reenviar la operación para consultar su estado podría ejecutarla por primera vez. Una foto actual del diario tampoco permite probar que el guardado ocurrió si otro dispositivo editó o eliminó el registro. Además, la RPC de instantánea existente puede inicializar el estado del titular.

La propuesta consulta el recibo y la generación en una sola instantánea. No crea tablas ni modifica los escritores, sus firmas, sus permisos, el diario, las políticas RLS, los modelos ni las cuotas. El descarte explícito reutiliza el registro privado de operaciones para bloquear únicamente el UUID pendiente de ese titular.

## Contrato del cliente

Enviar mediante POST con sesión del titular. Nunca colocar en la URL ni registrar en telemetría el cuerpo del día, sus notas o rutas de fotos. Ambas RPC reciben los mismos cinco argumentos obligatorios.

| Parámetro | Guardado | Reinicio |
| --- | --- | --- |
| `p_operation_id uuid` | UUID original | UUID original |
| `p_generation uuid` | Generación original | Generación original |
| `p_date date` | Fecha original | `null` |
| `p_expected_version bigint` | Versión decimal como texto o `null` si el día era nuevo | `null` |
| `p_day jsonb` | Carga original completa, con el mismo orden de listas | `null` |

El resultado tiene `operation_id`, `generation` vigente del titular, `status` y `receipt`. En los dos estados definitivos se agrega `snapshot`, con el diario completo, la generación vigente y los indicadores de capacidad originales de V9.2. Su generación debe coincidir con la del resultado. La generación dentro del recibo corresponde al momento en que se confirmó la operación y puede ser anterior a la vigente. En `unknown` se omite `snapshot`.

| Estado | Evidencia | Tratamiento |
| --- | --- | --- |
| `confirmed` | El UUID, titular y hash completo coinciden con el recibo de un guardado o reinicio confirmado. | Usar el recibo original y reconciliar el diario vigente. No afirmar que el elemento sigue allí si hubo otros cambios. |
| `unknown` | Sin recibo y con la misma generación. Puede haber un envío en tránsito o una transacción sin confirmar. | Conservar la operación. Una nueva lectura es segura. Sólo reenviar el mismo intento por decisión explícita si todavía no se pidió el descarte. |
| `superseded` | Hay marca de descarte o falta el recibo y cambió la generación. El escritor anterior ya no puede aplicar esa petición. | Cerrar la incertidumbre sin informar un éxito. Recuperar la versión vigente antes de crear otro intento. |

En los últimos dos estados el recibo es nulo. Los errores, una identidad inválida, una operación reutilizada con datos distintos, una RPC ausente o una respuesta malformada nunca son una confirmación.

### Verificación

`calori_record_receipt_v1` es `STABLE` y funciona dentro de una transacción `READ ONLY`. No llama al escritor, al inicializador de estado ni al proveedor de IA. Consulta sólo `auth.uid()` y el UUID solicitado bajo RLS. Reproduce el hash completo de los escritores V9.2. Los recibos anteriores a IA.1 se pueden verificar sin recalcular el día con las reglas actuales.

La RPC anterior `calori_record_snapshot_v1()` usa `lock_owner()`. Aun si existe la fila, intenta un `INSERT ... ON CONFLICT DO NOTHING`, que no cambia los datos pero falla en una transacción de sólo lectura con SQLSTATE `25006`. Para evitar una segunda petición y una lectura de otro momento, la propuesta obtiene el diario vigente dentro de la misma instantánea MVCC del recibo. Sólo se devuelve el diario del titular autenticado.

Al instalar se deriva una función privada `STABLE` del cuerpo exacto de V9.2/006. Se cambia únicamente la inicialización del titular por `auth.uid()`. Se reutilizan la consulta y los controles de capacidad de macronutrientes, sin sustituir la RPC anterior ni mantener una segunda implementación manual. La función interna utiliza los permisos del invocador y sólo es accesible desde el rol restringido. El coste de la respuesta definitiva incluye el diario completo, equivalente al de la consulta normal de reconciliación.

La instalación y las consultas con resultado definitivo comprueban propietario, tipo, lenguaje, seguridad y huella SHA-256 del cuerpo `prosrc` con saltos de línea LF. La huella compatible es `d2d7d32af345220af87a7e203b9b27f0e1b490a9de4894a2b5e3e25454748345`. Una diferencia, incluso de formato, detiene la operación con `IA1_INCOMPATIBLE_RECORD_SNAPSHOT`. Cuando cambie esa función habrá que auditar la nueva versión, regenerar la función derivada y repetir los ensayos de equivalencia antes de habilitarla. No actualizar sólo la huella.

### Descarte explícito

`calori_record_discard_v1` es una **escritura técnica** cuando el resultado sigue siendo incierto. Nunca se invoca automáticamente al verificar. Si ya existe un resultado definitivo lo devuelve. En caso contrario toma el bloqueo de titular existente en `READ COMMITTED`, vuelve a consultar con una nueva instantánea y verifica el modo de escritura.

- Si el guardado obtuvo el bloqueo primero y confirmó, devuelve su recibo. El descarte no deshace datos guardados.
- Si el descarte gana, escribe una única marca `{"discarded":true}` con la huella `SHA-256(UTF8("calori:discard:v1:") || huella_original)`. No guarda el cuerpo de la solicitud. Esta huella está separada de las huellas de guardado y reinicio. Un envío tardío, incluso desde un cliente anterior, recibe `22023 OPERATION_ID_REUSED` antes de tocar el diario.
- Una segunda petición idéntica encuentra la misma marca. Si se pierde la respuesta del descarte, se verifica por lectura o se reitera el mismo descarte. No se reenvía el guardado.
- El descarte puede cerrar una carga antigua sin interpretarla como un día nuevo. Las validaciones de escritura de comidas y entrenamientos siguen exclusivamente en los escritores existentes. Ningún otro UUID se invalida.

## Identidad y conservación

Los dos puntos de entrada públicos son `SECURITY INVOKER`. La implementación en el esquema privado usa el rol existente `calori_record_writer` sin inicio de sesión, privilegios de superusuario ni bypass de RLS, con ruta de búsqueda vacía. No se otorga acceso a las tablas. No se recibe un identificador de titular del cliente. Se rechazan sesiones sin identidad, anónimas o sin estado inicial, y se respeta el bloqueo de eliminación de cuenta 8C cuando existe al instalar.

El historial se conserva igual que el de los recibos V9.2 y se elimina con el titular. No purgar recibos o marcas por antigüedad. Una purga selectiva rompería la prueba de éxito y podría reabrir un intento bloqueado. Si se añade 8C después de instalar en una base sin 8C, revisar y volver a vincular su predicado de sesión antes de habilitar eliminación de cuenta. Si en el futuro se modifican los escritores, preservar el orden de rechazo de UUID, la serialización por titular y el formato de las huellas.

## Instalación futura, sólo con autorización

1. Comprobar el candidato, su huella SQL, el proyecto, el respaldo recuperable, la ausencia de la propuesta y la integridad previa de datos, políticas, permisos y escritores. Ensayar sobre una copia aislada. Requiere V9.2 atómico con extensiones UX.2C. Mantener `v1_ia1_private` fuera de los esquemas expuestos por PostgREST.
2. Usar un operador de migración con permiso para asignar funciones al rol restringido. Aplicar una sola vez el archivo completo en su propia transacción. Una incompatibilidad o una instalación previa debe detener la operación. El archivo notifica la recarga de PostgREST al confirmar.
3. Antes de habilitar el cliente, comparar huellas de registros, versiones y permisos. Validar los dos puntos de entrada con cuentas sintéticas, bloqueo entre titulares, lectura sin escritura y compatibilidad con los escritores existentes. Un entorno sin las RPC no permite dar por resuelta una operación incierta.

## Recuperación

Ante un error previo al `COMMIT` abortar la transacción. Si ya se instaló, retirar primero el cliente nuevo o deshabilitar su acceso y conservar los intentos inciertos. Priorizar mantener la extensión aditiva mientras haya clientes que la necesiten. Si se autoriza retirar la extensión, el siguiente procedimiento local ensayado deja los recibos y las marcas intactos, conserva los escritores anteriores y falla ante dependencias inesperadas. No usar `CASCADE`.

```sql
begin;
set local lock_timeout = '5s';
drop function public.calori_record_receipt_v1(uuid,uuid,date,bigint,jsonb);
drop function public.calori_record_discard_v1(uuid,uuid,date,bigint,jsonb);
drop function v1_ia1_private.discard(uuid,uuid,date,bigint,jsonb);
drop function v1_ia1_private.receipt(uuid,uuid,date,bigint,jsonb);
drop function v1_ia1_private.discard_hash(bytea);
drop function v1_ia1_private.fingerprint(uuid,date,bigint,jsonb);
drop function v1_ia1_private.snapshot();
drop function v1_ia1_private.snapshot_source();
drop function v1_ia1_private.session_open();
drop schema v1_ia1_private restrict;
notify pgrst, 'reload schema';
commit;
```

Tras la retirada, contrastar la integridad y verificar que un envío tardío bloqueado sigue rechazado. La reinstalación permite volver a consultar los mismos recibos. No restaurar una copia antigua sobre escrituras posteriores sin reconciliarlas.

## Ensayo local reproducible

Huella SHA-256 del único archivo de instalación con finales de línea LF, `e4353b3b91dc06cf90cb5eaa1f63da13e8f5eee0e9c4772cce68362eedb6e345`. Usar un checkout con LF para cotejar los mismos bytes.

Con las dependencias del repositorio y los binarios locales disponibles, desde la raíz del candidato en macOS se puede ejecutar el [ensayo de recibos](../tests/v1-ia1-record-receipts-postgres.test.mjs) en un clúster descartable.

```sh
shasum -a 256 supabase/proposals/v1-ia1/001_record_receipts.sql
export COACH_TEST_POSTGRES_BIN="/ruta/privada/postgresql/17/bin"
export SECURITY_TEST_POSTGREST_BIN="/ruta/privada/postgrest"
export COACH_TEST_POSTGRES_TMP="$(mktemp -d)"
node --test --test-reporter=tap tests/v1-ia1-record-receipts-postgres.test.mjs
```

Si se usa una distribución portátil, comprobar que PostgREST encuentra `libpq` en las bibliotecas de esa distribución. Para Windows, desde PowerShell se pueden definir rutas equivalentes.

```powershell
Get-FileHash supabase/proposals/v1-ia1/001_record_receipts.sql -Algorithm SHA256
$env:COACH_TEST_POSTGRES_BIN = 'C:\Program Files\PostgreSQL\17\bin'
$env:SECURITY_TEST_POSTGREST_BIN = 'C:\tools\postgrest\postgrest.exe'
$env:COACH_TEST_POSTGRES_TMP = Join-Path $env:TEMP 'calori-ia1-pg'
node --test --test-reporter=tap tests/v1-ia1-record-receipts-postgres.test.mjs
```

Comprobar que no haya pruebas omitidas. Los procesos de base de datos y HTTP sólo escuchan en la interfaz de bucle local. El ensayo genera sesiones y datos sintéticos. No utiliza credenciales de proyectos ni servicios de IA.

### Resultado local en macOS

PostgreSQL 17.11 y PostgREST 16.5. Pasaron 15 resultados, dos grupos y trece subpruebas, sin omisiones. Se probaron instalación limpia sobre INT.1 con 8C, actualización desde INT.2 con recibos previos, protección de identidad, verificación con el diario completo en una transacción de sólo lectura incluso bajo bloqueo por otro escritor, rechazo de cambios de contrato previos y posteriores a la instalación, rechazo de recibos dañados, modo de pausa, edición, eliminación, reinicio, confirmación o reversión con dos transacciones concurrentes, reinstalación y compatibilidad del escritor anterior. Se compararon contenido, `xmin` y `ctid` de perfiles, días, comidas, entrenamientos, estados y recibos en los puntos de control, además de las definiciones de los escritores y de la instantánea.

En 100 secuencias A → descarte explícito → B con llamadas HTTP reales locales se controló el orden de entrega de A o de su acuse antes o después de B. Hubo 25 recorridos por cada una de las cuatro combinaciones. Se conservaron las 50 comidas A ya confirmadas, se bloquearon las otras 50 y en los 100 casos quedó un único entrenamiento B. Los retrasos del transporte son simulados. Las pruebas concurrentes independientes comprueban esperas reales de bloqueo en PostgreSQL. Estas verificaciones complementan los recorridos del cliente. No acreditan comportamiento de una red remota, GoTrue, Windows ni aplicaciones instaladas.
