# 7C.3B · Continuidad local de la conciliación Paddle Sandbox

El ejecutor retoma el informe de [7C.3A](paddle-reconciliation-report-7c3a.md) para una cuenta sintética del laboratorio local. Procesa una ventana cerrada por ejecución manual y conserva su progreso fuera del repositorio. Las pruebas locales usan respuestas simuladas. Está autorizada en la Mac una comprobación de sólo lectura en Paddle Sandbox para dos cuentas conocidas y una hora histórica, una vez verificada la copia comercial.

## Preparación

1. Usá una copia verificada del laboratorio comercial retenido. Confirmá el origen del respaldo, su checksum y la presencia del vínculo Sandbox de cada cuenta sintética. Mantené el respaldo original aparte. La base de la copia necesita las propuestas locales hasta [011](../supabase/proposals/commercial-v7-a/011_paddle_report.sql). Si 001–010 ya están presentes, aplicá sólo 011 en esa copia local una vez comprobada. [Preparación y comprobación del esquema](paddle-reconciliation-report-7c3a.md#preparación-local)
2. Verificá que la copia del código apunte a la API local fijada por el cliente. Para el laboratorio comercial separado, `src/lib/supabaseConfig.ts` en esa copia y `CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL` deben indicar `http://127.0.0.1:56321`. El valor predeterminado del cliente es `http://127.0.0.1:54321` para el laboratorio local autorizado. Comprobá qué base ocupa el puerto antes de ejecutar.
3. Prepará un archivo privado fuera de Git con `CALORI_COMMERCIAL_REQUIRE_SCHEMA=true`, `CALORI_PADDLE_ENVIRONMENT=sandbox`, `CALORI_PADDLE_LAB_ACK=synthetic-only`, `CALORI_PADDLE_SANDBOX_SALES=false` y `SUPABASE_AI_SECRET_KEY` del laboratorio. En la Mac está autorizada la creación de una clave Paddle Sandbox dedicada para `CALORI_PADDLE_REPORT_API_KEY`, limitada a `transaction.read`, `subscription.read`, `adjustment.read` y `notification.read`. El permiso de eventos da acceso al contenido completo del stream, por lo que el lector aplica siempre el filtro exacto de cliente. Mantené las referencias de las cuentas en una nota privada aparte. [Autenticación](https://developer.paddle.com/api-reference/about/authentication/) · [Permisos](https://developer.paddle.com/api-reference/about/permissions/) · [Alcance de la lectura de eventos](https://developer.paddle.com/api-reference/events/)
4. Usá un directorio absoluto privado fuera de los checkouts, en disco local y con una ruta directa. En macOS el directorio y el estado requieren acceso exclusivo del usuario. En Windows limitá el acceso con los permisos de la carpeta. El primer inicio UTC fija el alcance de la serie y se repite en las siguientes invocaciones.

### Preflight de la copia local

En Windows se encontraron archivos del ejecutor de la Mac. Quedó pendiente ubicar un respaldo comercial verificable. Docker estaba detenido y sus volúmenes quedaron sin inspeccionar. Primero identificá una copia comercial autorizada y su puerto local de PostgreSQL. Verificá `\conninfo` en `psql -X` antes de ejecutar la consulta. Usá el perfil local y `ON_ERROR_STOP=1`. Ingresá los UUID sintéticos identificados en la copia y mantené privada su correspondencia con los IDs de Paddle.

```sql
\prompt 'UUID de la cuenta sintetica A: ' owner_a
\prompt 'UUID de la cuenta sintetica B: ' owner_b
begin read only;
select current_setting('transaction_read_only') as solo_lectura,
       inet_server_addr() as direccion_postgres, inet_server_port() as puerto_postgres;
select to_regprocedure('public.read_paddle_report_snapshot(uuid,timestamptz,timestamptz,text[])') is not null as propuesta_011;
with owners(label, user_id) as (
  values ('A', :'owner_a'::uuid), ('B', :'owner_b'::uuid)
)
select label, count(account.customer_id) as vinculos_sandbox,
       bool_and(users.email ~ '^calori-staging-[a-z0-9]{1,16}@example[.]test$') as cuenta_sintetica,
       (select count(distinct user_id) from owners) = 2 as titulares_distintos
from owners
left join auth.users users on users.id = owners.user_id
left join commercial_private.paddle_accounts account
  on account.user_id = owners.user_id and account.environment = 'sandbox'
group by label order by label;
rollback;
```

Esperá una cuenta sintética y un vínculo por etiqueta. Verificá en privado que los dos clientes Sandbox sean distintos. Una vez disponible 011, tomá esta huella local antes y después del ensayo, con los mismos parámetros. El comando imprime recuentos y una huella de comparación, sin imprimir el contenido de la instantánea.

```sql
begin read only;
set local role service_role;
with snapshots(label, data) as (
  select owner.label, public.read_paddle_report_snapshot(owner.user_id,
    '2026-12-05T18:00:00Z'::timestamptz, '2026-12-05T19:00:00Z'::timestamptz)
  from (values ('A', :'owner_a'::uuid), ('B', :'owner_b'::uuid)) owner(label, user_id)
)
select label, jsonb_typeof(data) = 'object' as vinculo_valido,
       jsonb_array_length(data->'payments') as pagos,
       jsonb_array_length(data->'coverages') as coberturas,
       jsonb_array_length(data->'events') as eventos,
       md5(data::text) as huella_de_snapshot
from snapshots order by label;
rollback;
```

## Ejecución y retoma

Los comandos siguientes muestran cómo iniciar una serie que ya tenga un intervalo autorizado. Sustituí el UUID de ejemplo por el identificador local de esa serie. Usá el comando manual de 7C.3A para la hora exacta autorizada en la Mac. El ejecutor de continuidad puede abarcar hasta 24 horas nuevas y requiere otra autorización si su lectura real excede la muestra de una hora.

```powershell
node --env-file="$env:LOCALAPPDATA\Calori\paddle-report.env" scripts/staging/continue-paddle-sandbox-report.mjs 00000000-0000-4000-8000-000000000001 2026-12-05T18:00:00Z "$env:LOCALAPPDATA\Calori\paddle-report-state" --ack-local-sandbox
```

```sh
node --env-file="$HOME/Calori/Lab/paddle-report.env" scripts/staging/continue-paddle-sandbox-report.mjs 00000000-0000-4000-8000-000000000001 2026-12-05T18:00:00Z "$HOME/Calori/Lab/paddle-report-state" --ack-local-sandbox
```

Cada ejecución cubre hasta 24 horas nuevas desde el punto confirmado y vuelve a leer 15 minutos anteriores como máximo, sin retroceder antes del inicio fijo. El fin es el menor entre el punto confirmado más 24 horas y la hora UTC de ejecución. Tras una respuesta parcial se repite la misma ventana con el mismo fin. Una lectura completa confirma el progreso aun si trae hallazgos. Se conservan los hallazgos por código y referencia hasta revisión, incluso si desaparecen de una ventana posterior. El informe de una ventana pasada describe el estado canónico observado durante la lectura. [Ventanas del informe y resultados](paddle-reconciliation-report-7c3a.md#interpretación)

El código de salida es `0` si la ventana se confirmó o el ejecutor alcanzó la hora de ejecución, `1` si quedó parcial y `2` si hubo un error. El archivo `paddle-report-<sha256>.json` se actualiza de forma atómica. Su nombre depende del ambiente, el origen local exacto y el UUID de la cuenta. Un `.lock` contiguo evita ejecuciones simultáneas sobre el mismo estado. Tras una interrupción, conservá el último estado válido. Antes de retirar un bloqueo abandonado, verificá en el host que lo creó que el proceso identificado ya terminó. La edad del archivo por sí sola no acredita que haya terminado.

Para trasladar una serie existente a macOS, terminá primero la corrida en Windows y transferí el archivo JSON de progreso por un medio privado con la referencia al respaldo local correspondiente. Verificá en la Mac el checksum de la transferencia, el UUID de la misma cuenta y el mismo origen local incluido el puerto. Cargá por separado las credenciales locales y la clave Sandbox autorizada desde el almacén privado de esa máquina. El operador inicia cada corrida desde su terminal.

```powershell
node --test tests/paddle-report-continuity.test.mjs tests/paddle-report-provider.test.mjs
```

## Ensayo real autorizado en macOS

La muestra autorizada usa el 5 de diciembre de 2026, de `18:00:00Z` a `19:00:00Z`, que equivale a las 15:00–16:00 en Buenos Aires. Su ejecución depende de recuperar la copia local verificada y disponer de la clave de lectura dedicada. Verificá que la ventana permanezca dentro de la retención. Registrá los IDs técnicos de la muestra en una nota privada. En el informe compartido usá las etiquetas A y B, los códigos, los totales y las fechas necesarios para comprobar el resultado. [Evidencia del laboratorio 7C.1](evidence/commercial-7c1/README.md#nuevas-entregas-de-paddle-sandbox)

| Muestra | Evidencia histórica para comparar |
| --- | --- |
| A · G de 7C.1 | Compra y renovación Pro mensual v1, ambas por USD 4,34 con impuestos. La segunda cobertura sustituyó la primera y se conservaron los dos cobros. |
| B · F de 7C.1 | Compra Ultra mensual v1 por USD 6,52 con impuestos y devolución total aprobada del mismo importe. La cobertura de ese pago pasó a `refunded`. |
| Crédito v2 · evidencia de otro ensayo | El 7 de diciembre a las 20:46 UTC se liquidó una renovación Pro con crédito por USD 5,43 y captura cero. Una nueva lectura de ese caso ampliaría el alcance autorizado. [Evidencia del crédito](evidence/subscriptions-landing/paddle-reconciliation.md) |

Desde la copia verificada en la Mac, leé una ventana por cada UUID autorizado. Pasá el UUID local de A y repetí una vez para B. Contrastá que cada hallazgo pertenezca a la cuenta correspondiente. Compará la huella local de pagos, coberturas y eventos antes y después. Si el estado canónico actual difiere de los antecedentes, conservá el resultado del informe y la evidencia local para revisarlos.

```sh
read -r owner
node --env-file="$HOME/Calori/Lab/paddle-report.env" scripts/staging/report-paddle-sandbox.mjs "$owner" 2026-12-05T18:00:00Z 2026-12-05T19:00:00Z --ack-local-sandbox
```

Todas las llamadas externas del informe son `GET` hacia `https://sandbox-api.paddle.com`. El cliente construye las peticiones con la clave privada desde el entorno. Usá los identificadores `ctm_…`, `txn_…` y `sub_…` verificados de esa cuenta y el filtro exacto de cliente.

| Consulta | Alcance |
| --- | --- |
| `GET /transactions` | `customer_id`, `created_at[GTE]`, `created_at[LT]` y `per_page=20`. [Lista de transacciones](https://developer.paddle.com/api-reference/transactions/list-transactions/) |
| `GET /events` | `filter=<ctm_…>`, `from` un milisegundo antes del inicio, `to` y `per_page=20`. Paddle excluye ambos extremos. El informe conserva localmente `[inicio, fin)` y la continuidad relee el borde solapado. [Lista de eventos](https://developer.paddle.com/api-reference/events/list-events/) · [Semántica de las fechas](https://developer.paddle.com/changelog/2026/event-notification-log-filtering/) |
| `GET /transactions/{txn}?include=adjustments` | Transacciones descubiertas en el alcance y referencias históricas de la cuenta verificadas localmente. Validá identidad de la transacción y pertenencia al cliente. [Detalle de transacción](https://developer.paddle.com/api-reference/transactions/get-transaction/) |
| `GET /adjustments` | Sólo si falta el arreglo de ajustes del detalle. Filtros `customer_id`, `transaction_id` y `per_page=20`. [Lista de ajustes](https://developer.paddle.com/api-reference/adjustments/list-adjustments/) |
| `GET /subscriptions/{sub}` | Suscripciones verificadas en la evidencia de la cuenta. [Detalle de suscripción](https://developer.paddle.com/api-reference/subscriptions/get-subscription/) |

Por ventana y cuenta, el lector limita cada listado a cinco páginas de veinte filas y cada conjunto de detalles a sesenta referencias. El presupuesto compartido es de cien solicitudes y cuarenta y cinco segundos. El cliente reconstruye la paginación con el cursor `after`. Para `429` reintenta como máximo una vez si `Retry-After` cabe en el presupuesto y la espera es de hasta cinco segundos. Una página truncada, un cursor inválido, una discrepancia de cliente o un límite alcanzado dejan la lectura incompleta. [Paginación](https://developer.paddle.com/api-reference/about/pagination/) · [Límites de solicitudes](https://developer.paddle.com/api-reference/about/rate-limiting/)

El control negativo se limita a una referencia canónica de detalle ya conocida como ausente en las cuentas del ensayo. Si la copia carece de ese caso, registrá el control real como pendiente y usá la prueba local simulada como evidencia del comportamiento. Una respuesta `404 not_found` produce `provider_not_found`, deja la lectura incompleta y requiere revisión manual. El progreso queda en el último punto confirmado. Contrastá el host y los permisos con una lectura de detalle conocida de la misma muestra. Para el control compartido registrá sólo el código HTTP y el código del proveedor. Tratá `401`, `403`, `429` u otra respuesta inesperada como lectura incompleta. [Errores de Paddle](https://developer.paddle.com/api-reference/about/errors/) · [Causas de `not_found`](https://developer.paddle.com/errors/shared/not_found/)

Paddle retiene eventos y notificaciones durante 90 días. La lista de eventos vacía fuera de retención deja la ausencia histórica sin verificar, aunque todavía sea posible leer la transacción o la suscripción. La ventana que alcanza ese historial queda parcial y conserva su punto confirmado. El operador puede revisar los eventos recibidos en el registro local. Paddle documenta que los detalles de notificaciones vencidas también pueden devolver `404`. [Retención de Paddle](https://developer.paddle.com/changelog/2024/event-notification-retention-changes/)

## Disputas y reversos

Paddle registra `chargeback`, `chargeback_warning` y sus reversos como ajustes. Un reverso financiero puede corresponder a un pago cuya cobertura ya venció, fue sustituida, quedó devuelta o se canceló. El informe señala los casos que requieren revisión. El procedimiento de recuperación actual cubre un conjunto acotado de eventos firmados de cobro y reembolso, y conserva un asiento de auditoría separado. [Ajustes y chargebacks](https://developer.paddle.com/build/transactions/create-transaction-adjustments/) · [Recuperación auditada](paddle-sandbox-7c1.md#3-ensayo-y-recuperación)

El seguimiento mínimo es guardar la referencia del ajuste y del pago, verificar cliente, suscripción, moneda, líneas e importes, y cotejar el estado canónico con los eventos firmados y las coberturas previa y vigente. Preservá los movimientos originales. Antes de incorporar un cambio de cobertura por reverso, definí qué acceso corresponde a un período todavía vigente y probá reintentos, eventos fuera de orden, reversos parciales, período vencido y convivencia con una cobertura posterior. Un caso sin evidencia suficiente queda abierto para revisión manual.
