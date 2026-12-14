# 7C.3A · Informe de conciliación de Paddle Sandbox

El informe compara una cuenta sintética vinculada en el laboratorio local con Paddle Sandbox. Reutiliza el cliente de Sandbox, las comprobaciones canónicas de cobros y créditos del webhook, las tablas de pagos, coberturas, eventos y recuperaciones, el catálogo por versión y la cola local de asociación con RevenueCat.

## Preparación local

1. Usar una copia de trabajo del laboratorio apuntada a su Supabase local. Seguir la [preparación de 7C.1](paddle-sandbox-7c1.md#2-encender-el-laboratorio-aislado) para configurar esa copia, en Windows o macOS. El comando admite los puertos locales ya habilitados por el cliente de Sandbox. Se necesita una cuenta sintética con cliente Paddle vinculado.
2. En una copia local del laboratorio que ya tenga las propuestas vigentes hasta 010, aplicar [011_paddle_report.sql](../supabase/proposals/commercial-v7-a/011_paddle_report.sql) con el mismo procedimiento de 7C.1. Agrega una función `STABLE` disponible sólo para `service_role`. Una base descartable nueva requiere las propuestas previas y el esquema de plataforma.
3. En un archivo privado fuera de Git configurar `CALORI_COMMERCIAL_REQUIRE_SCHEMA=true`, `CALORI_PADDLE_ENVIRONMENT=sandbox`, `CALORI_PADDLE_LAB_ACK=synthetic-only`, `CALORI_PADDLE_SANDBOX_SALES=false` y la clave administrativa local `SUPABASE_AI_SECRET_KEY`. Si la copia usa el puerto separado de Paddle, configurar también `CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL` con `http://127.0.0.1:56321`.
4. `CALORI_PADDLE_REPORT_API_KEY` usa una clave de **Paddle Sandbox con permisos de lectura** `transaction.read`, `subscription.read`, `adjustment.read` y `notification.read`. Usar una clave autorizada para el ensayo. El comando prescinde de credenciales de checkout, firma de webhook y RevenueCat. [Permisos de Paddle](https://developer.paddle.com/api-reference/about/permissions/)

Desde la copia del laboratorio, sustituir el UUID y las fechas por los valores del ensayo. Las fechas deben estar en UTC. La ventana de descubrimiento incluye el inicio y excluye el final, con un máximo de siete días.

```powershell
node --env-file="C:\ruta-privada\paddle-report.env" scripts/staging/report-paddle-sandbox.mjs 00000000-0000-4000-8000-000000000001 2026-12-04T00:00:00Z 2026-12-10T00:00:00Z --ack-local-sandbox
```

```sh
node --env-file="$HOME/Calori/Lab/paddle-report.env" scripts/staging/report-paddle-sandbox.mjs 00000000-0000-4000-8000-000000000001 2026-12-04T00:00:00Z 2026-12-10T00:00:00Z --ack-local-sandbox
```

Usar las fechas del evento que se quiere revisar. Paddle limita su historial de eventos a 90 días. El informe también contrasta referencias históricas del titular que ya existen en Calori. El intervalo de eventos acota el descubrimiento y `to` sirve de referencia para vigencia local. El proveedor devuelve su estado canónico observado durante la ejecución, por lo que una ventana pasada no reconstruye el estado histórico de Paddle. [Eventos de Paddle](https://developer.paddle.com/api-reference/events/list-events/)

## Qué ejecuta

- La consulta SQL filtra por dueño sintético y ambiente Sandbox. Lee una instantánea con proyecciones acotadas, sin cargar correos, registros de IA ni payloads de eventos. El comando coteja una segunda instantánea tras las lecturas externas y descarta la comparación si cambiaron los vínculos o el historial local. Los eventos se toman de la segunda instantánea.
- El adaptador hace GET de transacciones, suscripciones, ajustes y eventos en el host fijado de Sandbox. Revalida el cliente de cada entidad y reconstruye la paginación a partir del cursor. Tiene límites de páginas, entidades, solicitudes y tiempo. Los 429 sólo se reintentan dentro del presupuesto y respetan `Retry-After`. Si la espera excede el presupuesto, termina con un informe incompleto.
- El comparador aplica las mismas comprobaciones de captura, crédito y reembolso que el webhook sobre evidencia canónica. Contrasta el precio de la compra, incluso si el catálogo ya ofrece otra versión. Evalúa la asociación guardada en Calori para RevenueCat. Una asociación guardada no acredita los derechos actuales del servicio externo.
- La salida contiene alcance, estado de completitud y códigos con gravedad, referencia técnica validada y vía de revisión. La referencia es el ID de transacción, suscripción, ajuste o evento. El registro queda sin UUID de usuario, UUID comercial, cliente Paddle, datos de tarjetas, tokens o payloads. El CLI no invoca la recuperación ni una operación de escritura comercial.

## Interpretación

| Resultado | Acción disponible |
| --- | --- |
| `missing_event` o `pending_event` | Revisar entrega y elegibilidad. Paddle puede reenviar notificaciones dentro de su retención. |
| `missing_renewal`, `credit_mismatch`, `adjustment_unapplied` | Cotejar el evento firmado y las condiciones de la [recuperación auditada](paddle-sandbox-7c1.md#3-ensayo-y-recuperación) antes de usarla. |
| `missing_coverage`, `invalid_coverage`, `price_mismatch`, `period_mismatch`, `subscription_state_mismatch`, `ambiguous_binding` | Comparar la evidencia canónica con el pago y el vínculo local. Conservar historial y cobertura hasta resolver la diferencia por el procedimiento autorizado. |
| `dispute_pending` | Revisar el efecto financiero del ajuste. Los avisos o reversos requieren el diseño del caso en una entrega posterior. |
| `revenuecat_mismatch` | Revisar la cola local y el precio de la cobertura vigente. Verificar RevenueCat por separado cuando se autorice. |
| `provider_unverified` | Tratar la lectura como parcial. Una entidad inaccesible o un período no comprobable carece de evidencia suficiente para juzgar su cobertura. |

`check_existing_recovery` señala una **posible** recuperación tras revisar el evento firmado, su estado y su vínculo. `provider_redelivery` señala una posible reentrega. Ambas indican trabajo del operador. Ninguna autoriza una reparación. El código de salida es 0 para un informe completo, incluso si trae hallazgos, 1 para uno parcial y 2 si el CLI abortó.

Ejemplo sintético de una ventana completa con un pendiente de renovación.

```json
{
  "schemaVersion": 1,
  "scope": {"from": "2026-12-04T00:00:00.000Z", "to": "2026-12-10T00:00:00.000Z"},
  "complete": true,
  "findings": [
    {"code": "missing_renewal", "reference": "txn_tttttttttttttttttttttttttt", "severity": "high", "recovery": "check_existing_recovery"}
  ]
}
```

Un resultado consistente devuelve `complete: true` y `findings: []` para la cuenta y ventana contrastadas. Cuando una respuesta es incompleta, `complete: false` y `provider_unverified` advierten que un resultado vacío o parcial en las otras categorías no certifica consistencia.

## Validación y continuidad

Las pruebas del informe usan PGlite con 001–011 y proveedores simulados. La instantánea sólo admite el rol de servicio, aísla A/B y se ejecuta dentro de una transacción `READ ONLY`. Se comparan las tablas comerciales antes y después de la consulta. El runner autenticado del portal conserva sus requisitos POSIX y se ejecuta en macOS o Linux.

```powershell
node --test tests/paddle-report-provider.test.mjs tests/paddle-reconciliation-report.test.mjs
```

Para una futura corrida periódica local, persistir un punto de progreso por ambiente, cuenta y fuente, sólo al completar todas las páginas de una ventana. Volver a leer un tramo solapado, comparar por ID de evento y deduplicar por entidad y versión canónica. Tras fallos, conservar el último punto confirmado. Las colisiones de dueño, precios o disputas se manejan como casos manuales sin avanzar el estado comercial. La capa de lecturas y el comparador puro de 7C.3A ya se pueden reutilizar. El progreso, un programador persistente y las reparaciones quedan fuera de este cambio.

Para 7C.3B se propone validar el informe con una copia del laboratorio retenido usando una clave de sólo lectura Sandbox y una muestra acotada de compras conocidas. Calibrar discrepancias, paginación, reentregas y seguimiento local del progreso antes de automatizar. Mantener la política ya aprobada para la etapa de cambios de plan: upgrade Pro a Ultra inmediato con prorrateo dentro del mismo período, downgrade y cambios de período al renovar, baja a Gratis al vencimiento y activación tras liquidar. Preservar el período ya pagado, consumo y precios. Los importes salen del preview de Paddle. Los cambios diferidos requieren verificar primero la fecha y el importe en Sandbox.
