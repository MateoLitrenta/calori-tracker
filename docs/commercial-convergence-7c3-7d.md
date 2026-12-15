# Continuidad comercial de Calori · 7C.3 y 7D

## Cierre mensual 2E.7

### Evidencia y alcance

| Evidencia | Resultado | Límite |
| --- | --- | --- |
| Paddle Sandbox, 7C.1 y 7C.2 | Checkout, pagos, renovación, reembolso y conciliación histórica. | La copia recuperada tiene una asociación de RevenueCat pendiente. En B/F, un reembolso total revocó la cobertura local aunque la suscripción seguía activa en Paddle. No se repararon esos casos. |
| Sandbox, 2E.4C–2E.6 | Transporte HTTPS con simulador oficial y, por separado, dos eventos Platform autenticados de una sola transacción real de prueba. Una intención, una captura de USD 4,41 y cero ajustes en la consulta acotada. | La primera ejecución quedó en procesamiento. El operador recuperó la misma intención con evidencia autenticada y adaptación privada. El destino temporal está inactivo y el túnel cerrado. |
| Reproducción de 2E.6 en 2E.7 | [Fixture saneada](../tests/fixtures/paddle-monthly-settlement.mjs) y [regresión](../tests/paddle-quote-sandbox.test.mjs) con el contrato real, reloj histórico, SQLite y PGlite independiente. Liquidación automática tras reabrir la bandeja. | Identificadores sintéticos, firmas de prueba y GET interceptados. No se conserva el cuerpo privado de las entregas. No hubo nuevo envío ni certificación remota del código corregido. |
| Sólo simulación | Upgrade anual, fallos y respuestas ambiguas, contracargo y reverso, identidad comercial 017 y compras nativas 018 en bases descartables. | Falta evidencia de proveedor para esos escenarios. No hay compra nativa publicada. |

### Diagnóstico y liquidación

En #162 (`9354213581fc595f51801b12469856660f5989bc`) el modelo de la prueba de Sandbox reutilizaba el único ítem de la suscripción y el período inmediato del preview. En la transacción real, `singleItem(transaction.items)` rechazó dos ítems antes de leer la suscripción. Además, usar el comienzo del ciclo (5 de diciembre) como instante de cambio habría incumplido la ventana de 016. Paddle omitió `adjustments` en el detalle expandido. Esa omisión por sí sola no acredita ausencia de ajustes.

El receptor conserva el HMAC y el acuse durable de [#162](paddle-webhook-7c3-2e4b.md). En la ruta de upgrade Sandbox, se emparejan ítems y líneas por precio y signo. El cargo +1 y el crédito −1 tienen la misma tasa y fin de ciclo. Sus inicios fueron 19:47:08.771 y 19:47:08.768 UTC del 15 de diciembre. Cada inicio debe coincidir con su propia línea. Se admite hasta un segundo entre ítems, dentro de la ventana de la intención. El inicio del cargo es el instante efectivo. SQL 016 coteja el producto y precio unitario histórico expandidos con los términos aceptados y mantiene el inicio de cobertura en el máximo entre instante efectivo y evento completado. Conserva el calendario canónico del 05/12/2026 al 05/01/2027, 18:47 UTC.

Para la expansión omitida, el flujo requiere lectura de ajustes por cliente y transacción con página completa vacía. Una respuesta incompleta, un ajuste presente o una discrepancia impiden conceder Ultra. La recuperación usa la intención existente y lectura de suscripción, transacción y ajustes. Nunca repetir la actualización. La propuesta 016 revisada sólo se instaló en bases de prueba nuevas. Una copia con la versión previa requiere revisar la actualización de su función antes de reutilizarla. No volver a aplicar el archivo entero sobre una base ya migrada.

| Concepto histórico en USD | Base | Impuesto | Total |
| --- | ---: | ---: | ---: |
| Ultra mensual v2 (9,99) | 6,75 | 0,60 | 7,35 |
| Pro mensual v1 (3,99) | −2,70 | −0,24 | −2,94 |
| Neto capturado | 4,05 | 0,36 | 4,41 |

Crédito de cuenta aplicado USD 0,00. Renovación cotizada USD 10,88. Dos pagos previos conservados, un pago nuevo, UUID intacto y consumo mensual de 1 antes y después. El límite mensual pasó de 100 a 200 según el plan. Los importes históricos pertenecen a las pruebas. La liquidación usa los términos aceptados sin tolerancia monetaria.

### Integración propuesta y pendientes

1. Revisar la cadena de dependencias #147 → #148 → #149 → #150 → #151 → #152 → #155 → #156 → #157 → #158 → #160 → #161 → #162 → 2E.7. #159 aportó mejoras seleccionadas a #161 y su SQL alternativo es incompatible. #163 reproduce el HEAD de #162 sobre #160 para CI. Excluir ambos de la integración y conservarlos hasta la decisión del responsable.
2. Preparar una rama de integración acumulada sólo tras aprobación. La comparación local con `main` en `b6d11ab` encontró conflictos en `docs/ESTADO_ACTUAL.md`, `docs/plan-visual-y-nutricion.md` y `vercel.json`. Preservar la evidencia Android y las exclusiones de despliegue de ambas ramas. Revisar el diff, correr CI sobre el resultado acumulado y mantener ventas desactivadas. Preferir un único merge hacia main tras autorización. Revisar aparte cualquier migración o publicación.
3. Antes de vender, resolver las discrepancias de titularidad y reembolso, definir conciliación con RevenueCat, comprobar configuración Live separada, migraciones, reversión, permisos, privacidad, monitoreo, reintentos y recuperación durable. Validar la ruta operativa corregida con autorización independiente y resolver cómo se atenderán disputas y devoluciones. El laboratorio local no habilita ventas.
4. Se puede diferir el cambio anual, la automatización avanzada de disputas y las tiendas si quedan fuera de la oferta inicial y existe atención manual para incidencias. Exigir evidencia propia antes de habilitar cada canal.

## Referencia común para Windows y macOS

Los siguientes apartados conservan la auditoría y el procedimiento históricos anteriores a 2E.7. El estado vigente figura arriba.

GitHub confirmó el 15 de diciembre de 2026 la secuencia de PR Draft `#155 → #156 → #157 → #158 → #160`. #159 parte de #155 y contiene una preparación independiente del mismo upgrade mensual. La rama `codex/commercial-convergence-7c3-7d` parte de #160. La consulta de PR y ramas remotas de esa fecha encontró #160 como última continuación publicada y 7D.3 quedó en planificación.

| PR y HEAD verificado | Base | Alcance |
| --- | --- | --- |
| [#155](https://github.com/MateoLitrenta/calori-tracker/pull/155) · `460f00817bda7d479c4926522de479957b094b96` | #152 | Valida la respuesta real saneada de 2A con una fixture. Reconoce el preview sin `data.id` y la línea histórica con cantidad negativa. |
| [#156](https://github.com/MateoLitrenta/calori-tracker/pull/156) · `6bca85e7756d10e02b9848c844e3b0c67693e329` | #155 | Añade el transporte local de GET canónico y preview de Sandbox a `/api/commercial/quote`. |
| [#157](https://github.com/MateoLitrenta/calori-tracker/pull/157) · `409305af854040c952bc0fa6849890287cf45a5d` | #156 | Añade confirmación, envío único, conciliación firmada y liquidación transaccional con la propuesta 016. |
| [#158](https://github.com/MateoLitrenta/calori-tracker/pull/158) · `5b8f779407fdf2eb9c59e1efad7fbdaa746ab832` | #157 | Introduce 017 y conserva el UUID comercial histórico al independizarlo del proveedor. |
| [#160](https://github.com/MateoLitrenta/calori-tracker/pull/160) · `a82b7ae3910af4d891574e2886ae054cde0c090b` | #158 | Modela compras y coberturas de Apple y Google mediante 018, con datos sintéticos. |
| [#159](https://github.com/MateoLitrenta/calori-tracker/pull/159) · `d16f3115d5a3ebe561bb3b48b3850b1f88ec3e68` | #155 | Fuente de mejoras de Terminal, validaciones del primer caso mensual y reloj del catálogo de pruebas. Su propuesta SQL 016 alternativa queda como referencia histórica. |

El PR de convergencia incorpora únicamente las mejoras seleccionadas de #159 sobre la línea principal. Conservá abierto #159 durante la revisión. Una vez aprobada la convergencia, marcarlo como sustituido requerirá una decisión del responsable. Los PR históricos, ramas, respaldos y evidencias privadas mantienen sus referencias.

## Resultado de la comparación

| Área | Windows · #156 y #157 | macOS · #159 y convergencia |
| --- | --- | --- |
| Transporte y lectura canónica | `quoteSandbox.ts` deriva GET y preview desde el vínculo de 013/015, fija el origen Sandbox y bloquea redirecciones. El GET verifica cliente, suscripción, oferta, moneda y ciclo. | El proveedor duplicado de #159 queda fuera. El operador mensual valida la sesión local, titular, cliente, suscripción y las ofertas A/G v1→v2 antes de invocar el proveedor común. |
| Cotización y aceptación | `quote.ts` verifica las líneas con signo, los centavos, créditos, impuestos y fechas. El HMAC cubre fuente, identidad, ciclo, ofertas y desglose monetario. Vigencia máxima de dos minutos. Confirmar vuelve a consultar GET y preview. | La Terminal muestra importe, créditos, impuesto, próximo cobro, fechas y vencimiento. La frase de aceptación exige el importe mostrado. Un cambio de términos obliga a revisar otra cotización. El token queda en memoria del mismo proceso. |
| Reserva y concurrencia | 016 amplía la tabla de 014. El bloqueo por titular y sus índices excluyen simulaciones y operaciones simultáneas. Sólo la inserción ganadora recibe el permiso de envío; la consulta de estado excluye ese permiso. | 016 de #159 crea otra tabla, otro conjunto de RPC y un trigger de exclusión. Ambos diseños resultan incompatibles como contrato único. La Terminal usa la reserva y `Idempotency-Key` de #157. |
| Ejecución y timeout | `upgradeSandbox.ts` posee el único PATCH efectivo. La clave de escritura es independiente y el permiso queda ligado a una intención y suscripción en loopback. Una respuesta perdida conserva el estado durable. | Se incorporan un plazo de 25 s para el PATCH, la verificación de la ventana de 30 minutos y el tratamiento conservador de respuestas ambiguas. La Terminal reporta el ID de intención antes de solicitar el envío. |
| Recuperación y evidencia | `GET /api/commercial/upgrade` devuelve el estado del titular. El handler de webhook verifica la firma sobre los bytes originales, deduplica y lee la transacción y la suscripción canónicas. | La Terminal consulta el estado por el mismo handler. Sólo muestra etiquetas, importes, fechas, estado, código HTTP e ID local de la intención cuando corresponde. La lectura canónica adicional y la entrega firmada conservan su autorización propia. |
| Liquidación, derechos y cuotas | 016 coteja el `transaction.completed` firmado, identidad, moneda, prorrateo, captura y ciclo. Al liquidar, reemplaza la cobertura dentro del vencimiento original, conserva el pago anterior y el UUID y respeta los consumos. | El revisor de #159 sólo emitía evidencia. Sus casos de captura, crédito y rechazo sirven como referencia de pruebas. La liquidación por webhook de #157 sigue siendo la única vía de aplicación. |
| Catálogo y fecha de pruebas | 009 y 015 requieren los cuatro mapeos Sandbox v2 vigentes. Los precios v1 permanecen ligados a sus suscripciones, pagos y ciclos históricos. | El catálogo PGlite descartable usa fechas de activación fijas que preceden al reloj de sus fixtures. Los precios y las fechas del catálogo retenido conservan sus datos. |

La propuesta de Paddle para esta línea es [016 de #157](../supabase/proposals/commercial-v7-a/016_paddle_sandbox_upgrades.sql). Usá una copia Paddle con **001–016**. Instalá [017](../supabase/proposals/commercial-v7-a/017_commercial_identity.sql) y [018](../supabase/proposals/commercial-v7-a/018_native_subscriptions.sql) en otra base descartable cuando la tarea comprenda identidad o tiendas. 017 conserva la identidad histórica de cuentas y de intenciones de Paddle. 018 usa esa identidad y el resolver comercial existente. La convergencia conserva las tres propuestas en ese orden y la instancia retenida queda disponible para su ensayo propio. [Identidad 7D.1](commercial-identity-7d1.md) · [Suscripciones nativas 7D.2](native-subscriptions-7d2.md)

## Evidencia existente y próximos controles

| Superficie | Evidencia verificable | Pendiente |
| --- | --- | --- |
| Paddle Sandbox real | Checkout, pagos históricos y conciliación de la renovación cubierta por crédito constan en la etapa 7C.1. En 2A, el GET canónico previo, el preview mensual y el GET posterior devolvieron HTTP 200. Los dos GET coincidieron y las huellas locales quedaron iguales. El total histórico de 2A fue USD 4,60 y la renovación estimada USD 10,88. | Preview mensual nuevo desde el flujo integrado de Calori. Para el upgrade, certificar correlación y forma real de la transacción, captura, impuestos, crédito, límites temporales, webhook de liquidación, rechazo y renovación. El caso anual requiere otra muestra elegible y autorización. |
| Calori con proveedores simulados | #155–157 ensayaron el parser con la forma saneada de 2A, los handlers con HTTP simulado y la reserva y liquidación con bases descartables. #158 y #160 ensayaron UUID histórico, derechos, concurrencia y eliminación con datos sintéticos. | Repetir las regresiones sobre el SHA de convergencia antes de autorizar la retoma mensual. |
| RevenueCat Sandbox real | 7C.2 verificó la asociación de G, la suscripción Pro mensual y el UUID comercial existente. La repetición dejó el intento original intacto. | Verificar por separado el derecho después de un upgrade liquidado. 7D.3 plantea una bandeja idempotente y lectores canónicos para tiendas. Su diseño sigue pendiente de publicación y validación real. |
| Apple y Google | 018 ensaya mapeos, renovaciones, revocaciones y conflictos con datos sintéticos. | Definir productos y asociaciones de tienda, validación canónica y restauraciones. Los SDK, compras físicas y publicaciones comerciales siguen pendientes. |

[Pagos y conciliación de 7C.1](evidence/subscriptions-landing/paddle-reconciliation.md) · [Preview de 2A](paddle-preview-compat-7c3-fase2b.md#evidencia-de-paddle-sandbox) · [Asociación real de 7C.2](paddle-revenuecat-7c2.md#evidencia-de-7c2) · [Continuación de RevenueCat](native-subscriptions-7d2.md#próxima-entrega-de-revenuecat)

En la Mac se verificó el SHA-256 del respaldo comercial y se conservaron los volúmenes PostgreSQL y Storage originales y los de la restauración. Los inventarios normalizados coincidieron, con 1.969 entradas de PostgreSQL y 2 de Storage. La inspección del laboratorio fue de solo lectura. El checkout principal tenía el árbol versionado limpio y se preservó `supabase/.temp/`, que ya existía localmente. [Cotejo y continuidad del laboratorio](paddle-reconciliation-continuity-7c3b.md)

Para la primera escritura, la [documentación de Paddle](https://developer.paddle.com/build/transactions/custom-data/) confirma que los datos personalizados de la suscripción se copian a transacciones futuras. Queda por observar que el UUID introducido por ese mismo PATCH figure en la transacción del upgrade y en el evento firmado. La marca se limita al vínculo con la intención y la liquidación además exige las identidades, fechas y términos aceptados. El PATCH tampoco admite un tope monetario vinculante. El preview fresco reduce la ventana de cambio de precio y el desacuerdo posterior queda en revisión. Si la autorización exige garantizar un tope antes de cobrar, el ensayo queda bloqueado hasta contar con un mecanismo confirmado. [Campos del PATCH](https://developer.paddle.com/api-reference/subscriptions/update-subscription/) · [Reintentos e idempotencia](https://developer.paddle.com/sdks/libraries/)

## Retoma desde otra computadora

1. Leé `AGENTS.md` y [ESTADO_ACTUAL.md](ESTADO_ACTUAL.md). Revisá el árbol, el upstream y los worktrees con `git status --short --branch`, `git branch -vv` y `git worktree list`. Ejecutá `git fetch origin` después de esa revisión. Usá `git pull --ff-only` sólo para una rama limpia sin commits exclusivos.
2. Antes de iniciar una tarea, buscá su etapa y área en PR abiertos y cerrados, revisá los PR posteriores y sus bases y cotejá `git log --left-right --cherry-pick <base>...<candidato>` y `git diff --stat <base>...<candidato>`. Verificá el HEAD exacto en GitHub y asociá la tarea al PR existente o documentá qué dependencia nueva justifica otra rama. Preservá el trabajo local y las ramas existentes.
3. Desde Windows o macOS se pueden completar las pruebas con Node 24, HTTP simulado, PGlite y PostgreSQL descartable. Ejecutá `npm ci`, `npm test`, `npm run lint` y `npm run build`. Este último ejecuta TypeScript antes del build web. El workflow `Calori staging schema rehearsal` ejecuta la suite con PostgreSQL descartable y guarda los resultados de esquema. Verificá allí que las pruebas de concurrencia con sesiones independientes hayan corrido. Guardá el SHA, resultados, esquemas aplicados y pendientes en el PR.
4. El ensayo real de la muestra mensual A/G se retoma desde la Mac, donde se conserva la copia comercial y su evidencia privada. Verificá primero la copia y preservá sus volúmenes y respaldos. El traspaso entre equipos usa etiquetas y resultados saneados. El archivo de identidades, las credenciales, los cuerpos de correo, eventos y logs crudos se conservan en custodia privada.

## Próxima tarea en la Mac · certificar el preview mensual

Para esta retoma futura, usá el candidato de convergencia que quede aprobado, con su SHA exacto y pruebas conformes. Las operaciones reales requieren su autorización específica. La consolidación se valida con proveedores simulados y bases descartables.

1. Comprobá el checksum del respaldo, restaurá una copia desechable en una instancia distinta y verificá el perfil con `psql -X` y `\conninfo`. Usá el origen `http://127.0.0.1:56321` para Auth y PostgREST de esa copia. Verificá `src/lib/supabaseConfig.ts` en el checkout de ensayo antes de cargar credenciales. Si necesita la clave publicable de la restauración, ajustá sólo una exportación aislada del SHA aprobado. El proceso privado usa una clave administrativa exclusivamente local.
2. Verificá 001–015 y los cuatro mapeos v2 de los dos productos Sandbox. El catálogo histórico aprobado usa Pro mensual USD 4,99, Pro anual USD 35,93, Ultra mensual USD 9,99 y Ultra anual USD 71,93 antes de impuestos. Para A/G, el origen sigue siendo Pro mensual v1 USD 3,99 y el destino Ultra mensual v2 USD 9,99. Consultá `paddle_sandbox_catalog_ready()` y `read_paddle_quote_context` en la copia, y cotejá titular, cliente, suscripción y precios. Cualquier mapeo faltante, lectura remota de precios o escritura del catálogo requiere autorización propia. La habilitación de escritura requiere además aplicar **la 016 de #157** en la copia, en orden y con `ON_ERROR_STOP=1`. [Catálogo versionado](suscripciones-landing.md#precios-y-asociaciones-de-paddle-sandbox) · [Procedimiento de esquema y controles de 2D](paddle-sandbox-upgrades-7c3-fase2d.md#retoma-en-la-mac)
3. Tomá snapshots privados de acuerdo, precios, períodos, pagos, eventos, intenciones, identidad y cuotas. Verificá cuenta sintética, un ítem activo, moneda USD, cobro automático, ciclo confirmado, ausencia de descuentos y cambios programados, y más de 30 minutos hasta renovar. El archivo de identidades debe usar una ruta absoluta, tener permiso `0600` y quedar dentro de un directorio propio `0700` con exactamente una entrada A/G. La Terminal administra los modos, el permiso individual y las credenciales de Paddle. Usá un archivo de entorno privado con estos valores y rutas absolutas en `calori_env` y `calori_identidades`.

   ```dotenv
   CALORI_COMMERCIAL_REQUIRE_SCHEMA=true
   CALORI_PADDLE_ENVIRONMENT=sandbox
   CALORI_PADDLE_LAB_ACK=synthetic-only
   CALORI_PADDLE_SANDBOX_SALES=false
   CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL=http://127.0.0.1:56321
   SUPABASE_AI_SECRET_KEY=<clave de servicio de la copia local>
   ```

4. Con autorización para el GET y el preview de esa suscripción, ejecutá el comando desde el checkout de ensayo. La Terminal verifica el JWT de una sesión de la cuenta sintética emitido por Auth local. El modo `preview` usa sólo `subscription.read`. Contrastá el resultado y las huellas locales. Ese es el próximo punto de decisión.

```sh
node --env-file="$calori_env" scripts/staging/paddle-sandbox-monthly-upgrade.mjs preview "$calori_identidades"
```

### Después de aprobar un único envío de prueba

Confirmá un destino de webhook Sandbox autorizado para la ruta de #157, con entrega de bytes y firma preservados. Reservá permisos separados para lectura, eventual `transaction.read` y el único `subscription.write`. Generá un UUID v4 con `node -p 'crypto.randomUUID()'` y vinculalo a la autorización individual. Prepará el runner de loopback con ese UUID, la suscripción aprobada y la clave de lectura autorizada para conciliación. Ingresá el mismo UUID autorizado en `execute-once` y `recover`. El runner recibe los eventos y la Terminal ejecuta los handlers en proceso, con entrada oculta para las credenciales. [Retoma, destino y conciliación](paddle-sandbox-upgrades-7c3-fase2d.md#retoma-en-la-mac)

```sh
node --env-file="$calori_env" scripts/staging/paddle-sandbox-monthly-upgrade.mjs execute-once "$calori_identidades"
node --env-file="$calori_env" scripts/staging/paddle-sandbox-monthly-upgrade.mjs recover "$calori_identidades"
```

`execute-once` solicita el UUID acordado y muestra una cotización nueva. Aceptá expresamente el importe, luego ingresá la clave de escritura separada. El handler repite GET y preview antes de reservar y ejecutar. `recover` solicita el mismo UUID y lee el estado local de esa intención con escritura ausente. Ante timeout, respuesta discordante o incertidumbre al registrar el resultado, conservá la intención y la copia. La escritura quedó reservada antes del intento. La evidencia adicional autorizada se obtiene por lectura canónica y por el evento firmado asociado. Preservá el registro original del envío en cualquier recuperación.

Para certificar el cierre exigí `settled`, la transacción canónica `completed`, un evento firmado aplicado y una cobertura Ultra única hasta el vencimiento original. Cotejá el pago histórico, identidad y consumo con los snapshots. Los resultados pendientes, fallidos o ambiguos conservan el acceso previo y quedan para revisión. RevenueCat, la renovación real y el recorrido anual mantienen sus comprobaciones independientes.
