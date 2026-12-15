# 7C.3 · Fase 2C · Preparación de una mejora mensual en Paddle Sandbox

El ejecutor privado prepara el cambio de Pro mensual v1 a Ultra mensual v2 para la cuenta sintética A/G. La validación de esta fase es local y usa respuestas de prueba. Cada operación futura contra Paddle Sandbox requiere el alcance autorizado para esa fase. Las ventas y los despliegues de esta rama quedan desactivados. [Evidencia del preview mensual y alcance de la Fase 2B](paddle-preview-compat-7c3-fase2b.md)

El transporte fija `https://sandbox-api.paddle.com`. Comprueba la identidad del cliente y de la suscripción con un GET canónico. El preview envía un PATCH al sufijo `/preview` con una unidad del precio de destino, `prorated_immediately` y `prevent_change`. El lector acepta la omisión de `data.id` observada en Sandbox sólo con el contexto canónico y la procedencia de esa solicitud. Cada llamada usa su ruta exacta y los redirects están bloqueados. [Consulta canónica](https://developer.paddle.com/api-reference/subscriptions/get-subscription/) · [Preview](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/)

## Preparar una copia descartable en la Mac

1. Verificá el checksum del respaldo comercial de Fase 1 y restaurá una copia de los volúmenes o de la base en una instancia local descartable. Preservá el respaldo y la instancia retenida. Verificá el perfil PostgreSQL mediante `psql -X` y `\conninfo`. Corroborá que `http://127.0.0.1:56321` sirva los RPC de PostgREST de esa misma copia y que su esquema `auth` conserve la cuenta sintética. El ejecutor usa esos RPC y el vínculo local del titular, sin iniciar sesiones de Auth.
2. Usá Node 24 y exportá el SHA que se apruebe a un directorio privado. El siguiente ejemplo se ejecuta desde el repositorio. Sustituí el marcador por el SHA completo y cotejá el árbol exportado con ese commit.

   ```sh
   umask 077
   calori_candidate='<SHA aprobado>'
   calori_runtime="$(mktemp -d /private/tmp/calori-7c3-fase2c.XXXXXXXX)"
   (set -o pipefail; git archive --format=tar "$calori_candidate" | tar -xf - -C "$calori_runtime")
   ```

3. En la copia exportada, ajustá únicamente `src/lib/supabaseConfig.ts` para señalar la URL exacta de loopback y la clave publicable de esa instancia descartable. Conservá el checkout original. Reutilizá `config-local/report-local.env` de Fase 1 si sus valores se verifican para la copia. Si el servicio local usa otra clave administrativa, prepará un archivo de entorno privado equivalente con la clave de esa copia. Mantené la clave administrativa fuera del módulo TypeScript y mantené las credenciales Paddle fuera del archivo de entorno. El ejecutor exige una Terminal interactiva y los siguientes valores locales.

   ```dotenv
   CALORI_COMMERCIAL_REQUIRE_SCHEMA=true
   CALORI_PADDLE_ENVIRONMENT=sandbox
   CALORI_PADDLE_LAB_ACK=synthetic-only
   CALORI_PADDLE_SANDBOX_SALES=false
   CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL=http://127.0.0.1:56321
   SUPABASE_AI_SECRET_KEY=<clave administrativa de la copia local>
   ```

4. Verificá las propuestas comerciales instaladas y aplicá sólo las faltantes hasta 015 en orden. La propuesta 009 incorpora los precios internos. El contexto de 015 requiere los **cuatro** mapeos Paddle Sandbox v2 vigentes, Pro mensual y anual y Ultra mensual y anual, asociados a sus dos productos originales. Instalalos sólo en la copia con las referencias publicadas como **Precio nuevo Sandbox** en el catálogo de la etapa de suscripciones. La evidencia de ese catálogo se verificó el 7 de diciembre de 2026. Preservá los mapeos y precios v1 y los vínculos de las cuentas. En particular, el origen pagado sigue siendo Pro mensual v1 de USD 3,99 y el destino es Ultra mensual v2 de USD 9,99. La comprobación histórica del catálogo tiene su alcance propio. Cualquier lectura nueva de precios requiere autorización. [Catálogo y referencias Sandbox verificadas](suscripciones-landing.md#precios-y-asociaciones-de-paddle-sandbox) · [Propuesta 009](../supabase/proposals/commercial-v7-a/009_approved_prices.sql) · [Propuesta 015](../supabase/proposals/commercial-v7-a/015_paddle_quote_billing_cycle.sql)
5. Tomá huellas privadas previas de pagos, cobertura, eventos, precios, vínculo comercial y cuotas. Comprobá desde el perfil PostgreSQL de la copia que `public.paddle_sandbox_catalog_ready()` devuelve `true` y que `public.read_paddle_quote_context(<UUID A/G>, 'ultra', 'month')` devuelve `eligible` con el titular, el precio histórico, el destino y el ciclo esperados. Compará las identidades en privado. El caso exige un solo ítem recurrente activo, USD, cobro automático, ausencia de cambio programado o descuento y más de 30 minutos hasta el próximo cobro. [Preflight y snapshots del laboratorio](paddle-reconciliation-continuity-7c3b.md#preflight-de-la-copia-local)
6. Aplicá [016](../supabase/proposals/commercial-v7-a/016_paddle_sandbox_monthly_upgrade.sql) sólo a esa copia. Con Docker, usá `psql` por socket dentro del contenedor descartable identificado, como en la recuperación de Fase 1. Para un PostgreSQL que ya escucha en loopback, el siguiente ejemplo usa el puerto, nombre y rol de esa instancia. Verificá el destino antes de aplicar SQL.

   ```sh
   cd "$calori_runtime"
   calori_pgport='<puerto PostgreSQL local de la copia>'
   calori_pgdatabase='<base local de la copia>'
   calori_pguser='<rol administrativo local>'
   psql -X -h 127.0.0.1 -p "$calori_pgport" -d "$calori_pgdatabase" -U "$calori_pguser" -c '\conninfo'
   psql -X -h 127.0.0.1 -p "$calori_pgport" -d "$calori_pgdatabase" -U "$calori_pguser" \
     -v ON_ERROR_STOP=1 -f supabase/proposals/commercial-v7-a/016_paddle_sandbox_monthly_upgrade.sql
   ```

La propuesta 016 registra la intención local previa al envío y su resultado. Los RPC están restringidos a `service_role`. La intención abierta impide repetir un envío incierto o superponer un upgrade simulado. Los derechos, pagos históricos y cuotas quedan fuera de esta escritura. Si la copia se descarta después de un intento, preservá primero la intención y la evidencia privada para impedir que otra restauración pierda el registro del envío.

## Ejecutar sólo después de la autorización correspondiente

En el ejemplo, `calori_fase1` apunta al directorio privado de Fase 1. Copiá `identidades-certificacion.private.json` al directorio privado del nuevo ensayo. El ejecutor selecciona una sola entrada `A/G` y exige que su directorio tenga permisos `0700` y el archivo `0600`, con rutas absolutas y propiedad del operador. Cargá las claves temporales exclusivamente en los prompts ocultos. Se puede reutilizar la clave de lectura de 2A si su vigencia y custodia están confirmadas.

```sh
calori_fase1='/ruta/absoluta/al/directorio-privado-de-Fase-1'
calori_env="$calori_fase1/config-local/report-local.env"
calori_identidades="$calori_runtime/identidades-certificacion.private.json"
install -m 0600 "$calori_fase1/identidades-certificacion.private.json" "$calori_identidades"
cd "$calori_runtime"
```

Para la vista previa autorizada.

```sh
node --env-file="$calori_env" scripts/staging/paddle-sandbox-monthly-upgrade.mjs preview "$calori_identidades"
```

Para la ejecución de un único intento, después de la autorización específica de escritura.

```sh
node --env-file="$calori_env" scripts/staging/paddle-sandbox-monthly-upgrade.mjs execute-once "$calori_identidades"
```

Para revisar la evidencia exacta autorizada.

```sh
node --env-file="$calori_env" scripts/staging/paddle-sandbox-monthly-upgrade.mjs recover "$calori_identidades"
```

| Modo | Autorización futura | Comportamiento |
| --- | --- | --- |
| `preview` | `subscription.read` para la suscripción de A/G | Un GET canónico y un PATCH al sufijo `/preview`. Muestra importes en centavos, próxima renovación y vencimiento de la cotización. |
| `execute-once` | El GET y preview con `subscription.read`, más autorización explícita para un PATCH e identidad temporal separada con `subscription.write` | Genera una cotización inicial. El operador coteja términos y escribe `CONFIRMO A/G USD <importe>` tal como aparece en Terminal. El ejecutor vuelve a leer la suscripción y recalcula un segundo preview. Compara la vigencia, la versión canónica, el ciclo y los importes con la aceptación original. Registra y reserva una intención local antes de enviar una única vez el PATCH sin sufijo. |
| `recover` | `subscription.read` y, si existe una transacción real ya identificada, `transaction.read` | Solicita el ID local de la intención. Ejecuta `GET /subscriptions/{id}` y, con un ID de transacción verificado, `GET /transactions/{id}?include=adjustments`. Guarda el resultado saneado en el directorio privado y admite un archivo de notificación firmado. |

Si la cotización vence o cambia, la confirmación se detiene antes de emitir la actualización. El importe de Fase 2A es histórico. Ante una respuesta sin confirmar, una intención en `dispatching` o `ambiguous`, un timeout de 25 segundos o un problema al guardar el resultado, conservá el ID local y continuá por conciliación. Un rechazo HTTP definitivo queda registrado por separado. Una respuesta `acknowledged` indica que Paddle devolvió la suscripción con el precio esperado. La captura de fondos requiere su propia evidencia. Compará las huellas locales antes y después del preview y de la revisión. La ejecución sólo puede cambiar el registro local de la intención. [Permisos](https://developer.paddle.com/api-reference/about/permissions/) · [Actualización de suscripción](https://developer.paddle.com/api-reference/subscriptions/update-subscription/)

La reevaluación reduce el intervalo entre cotización y actualización. El PATCH documentado no incorpora un importe máximo ni una versión que permitan condicionar atómicamente el cobro. La autorización del primer ensayo debe contemplar esa ventana de variación. Una liquidación con importes distintos queda en revisión. Si la autorización exige un tope estricto, detené el ensayo hasta contar con un mecanismo del proveedor que lo garantice. [Campos de actualización](https://developer.paddle.com/api-reference/subscriptions/update-subscription/)

## Certificar la liquidación con evidencia canónica

- Verificá que la suscripción y la transacción sean las de A/G, con el mismo cliente y ciclo. Para una liquidación, la transacción debe ser `completed` y tener origen `subscription_update`. Cotejá las líneas de cargo Ultra y crédito Pro, sus períodos de prorrateo, impuestos, crédito de cuenta, saldo cero y la captura o liquidación por crédito, según corresponda. El próximo cargo de la cotización conserva su carácter de preview. Una transacción pendiente o evidencia que falta queda para revisión. Si Paddle omite `adjustments`, la CLI conserva `review_required` hasta contar con una verificación canónica aparte y autorizada. Usá referencias reales verificadas, conservadas en privado. [Detalle de transacción](https://developer.paddle.com/api-reference/transactions/get-transaction/)
- Una notificación de Sandbox, si se autoriza su recepción, debe conservar el cuerpo UTF-8 exacto, la firma original y la hora real de recepción en milisegundos. `recover` acepta un JSON privado con `raw`, `signature` y `receivedAtMs`. El secreto de firma se introduce en Terminal. La revisión valida la firma respecto de la hora de recepción, la identidad y el orden temporal. Para una liquidación el evento esperado es `transaction.completed`. Para un rechazo se coteja `transaction.payment_failed` y la permanencia del precio original. Mantené el destino de notificaciones, credenciales, IDs y contenido del evento fuera de GitHub y de la evidencia pública. [Evento de liquidación](https://developer.paddle.com/webhooks/transactions/transaction-completed/) · [Verificación de firmas](https://developer.paddle.com/webhooks/about/signature-verification/)
- `verified_evidence` acredita la concordancia de lo recuperado. La aplicación de Ultra requiere una propuesta de reparación separada y aprobada que preserve el vencimiento, el pago histórico, el UUID comercial y las cuotas consumidas. Conservá la cobertura Pro local mientras se revisa, compará las huellas antes y después y registrá importes, estados y horas de forma saneada. RevenueCat, la próxima renovación y cualquier aplicación de derechos quedan pendientes de evidencia y autorización propias.

La cuenta anual B conserva su suscripción Pro anual v1 con cancelación programada. Si no aparece una cuenta elegible, el ensayo mínimo requiere autorizar una única compra Pro anual v2 de USD 35,93 antes de impuestos, con cuenta sintética y medio de prueba de Sandbox. Después se verifica una cobertura anual pagada, sin cancelación programada, antes de solicitar el preview anual con su propia autorización. Los controles de esta fase se limitan al caso mensual A/G. [Decisión para la muestra anual](paddle-preview-compat-7c3-fase2b.md#decisión-para-la-muestra-anual)
