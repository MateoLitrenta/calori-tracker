# 7C.3C · Disputas, contracargos y reversos de cobertura

La propuesta [012](../supabase/proposals/commercial-v7-a/012_paddle_disputes.sql) amplía el laboratorio comercial de Paddle Sandbox. Conserva el cálculo de reembolsos, la conciliación de créditos y la recuperación auditada de 7C.1 y 7C.2.

## Matriz de decisiones

| Evidencia canónica | Cobertura y seguimiento |
| --- | --- |
| Advertencia sola o contracargo pendiente | Se informa una disputa pendiente. Una advertencia puede acompañar una devolución de Paddle y requiere conciliar el estado financiero. El aviso por sí solo deja intacta la cobertura. |
| Contracargo aprobado que afecta al pago | Se aplica la revocación existente sobre la cobertura del pago identificado. La propuesta registra la causa si la cobertura cambia desde un estado que daba acceso. |
| Reverso confirmado del único contracargo, con cobertura elegible | Se restaura la misma cobertura hasta su vencimiento original y se conserva el consumo acumulado. El ajuste original y el reverso quedan vinculados en el historial. |
| Reverso confirmado con devolución independiente, otro ajuste impeditivo, cancelación efectiva, vencimiento o cobertura posterior | La confirmación financiera queda registrada. La cobertura permanece revocada o vencida. |
| Reverso parcial, múltiples candidatos o discrepancia de titular, importe, moneda o línea | El caso requiere revisión. Una versión antigua del proveedor o una lectura incompleta dejan la reconciliación sin evidencia suficiente. |
| Revocación histórica sin causa verificable | Se conserva el historial existente y se solicita revisión. La fecha o el estado actual del ajuste por sí solos son insuficientes para atribuir la revocación. |
| Renovación cubierta por crédito | Continúa la conciliación de crédito de 7C.2. Un reverso de crédito o un ajuste sobre una renovación con captura cero se revisa por separado. |

Paddle documenta el ajuste original como `reversed` cuando se crea el ajuste inverso. La entidad publicada identifica la transacción y sus líneas. Para asociar ambos ajustes, se exige un solo original revertido y un solo reverso aprobado, con titularidad, moneda, importes, línea e historial temporal concordantes. Una coincidencia de importe con varios candidatos queda abierta. `chargeback_warning_reverse` se refiere a una advertencia. [Contrato de ajustes](https://developer.paddle.com/api-reference/adjustments/list-adjustments/) · [Descripción de contracargos](https://developer.paddle.com/build/transactions/create-transaction-adjustments/)

## Instalación y comprobación local

1. Usá una copia descartable del laboratorio comercial con las propuestas 001–011. Verificá el servidor de loopback en `psql -X` con `\conninfo`. Conservá el respaldo original.
2. Aplicá 012 en esa copia con `psql -X -v ON_ERROR_STOP=1 -f supabase/proposals/commercial-v7-a/012_paddle_disputes.sql` usando el perfil local verificado. La propuesta se instala en una transacción.
3. Ejecutá las regresiones de webhooks, disputas PostgreSQL, suscripciones, informe y continuidad. Usá respuestas sintéticas y dos titulares distintos. Compará períodos, pagos, eventos y contadores de cuotas antes y después.
4. Si la comprobación falla, conservá el informe y retomá desde una copia del respaldo verificado. Una revocación histórica ambigua se conserva para revisión, incluso después de instalar 012.

### Reverso de una cobertura

El flujo de restauración parte de un evento firmado pendiente de procesar y del estado canónico de la transacción y la suscripción. La recuperación auditada existente sigue disponible para cobros y revocaciones elegibles. Los reversos históricos ya procesados como ignorados requieren revisión manual. Al procesar un reverso, la base vuelve a verificar la identidad, el importe, la línea, el ajuste que provocó la revocación y la ausencia de impedimentos. La misma cobertura conserva el plan, el precio y las fechas del pago. Pagos, eventos originales y contadores de cuota mantienen su registro. La cobertura abierta única se protege con la restricción existente.

El informe de solo lectura distingue `dispute_pending`, `chargeback_active`, `reversal_confirmed`, `revocation_other`, `coverage_potentially_restorable`, `coverage_restore_blocked` y `dispute_evidence_insufficient`. Un resultado potencial sólo indica que la evidencia observada amerita revisar el caso. Las decisiones definitivas usan el estado actual bajo la transacción de escritura. Los códigos se preservan en el cursor de 7C.3B para revisión.

## Ensayo pendiente contra Paddle Sandbox

La retoma autorizada cubre sólo la [muestra de dos cuentas sintéticas y una hora histórica](paddle-reconciliation-continuity-7c3b.md#ensayo-real-autorizado-en-macos). Verificá primero el respaldo retenido y el vínculo de las dos cuentas, usá la clave dedicada de lectura y mantené el mismo intervalo. Compará en privado la identidad, los importes y las fechas con la huella local antes y después. Guardá únicamente totales y códigos saneados en la evidencia compartida.

La muestra histórica documentada comprueba una renovación y una devolución. Si no contiene un contracargo y su reverso, el formato real de esos ajustes y la correspondencia de líneas seguirán pendientes de validación. La creación o modificación de ajustes en Paddle requiere autorización independiente.

## Siguiente alcance comercial

Reutilizá la vinculación de cuenta, el catálogo de precios, el registro por transacción y el control de cuotas cuando se retome la política ya aprobada de upgrades, downgrades y períodos. La primera prueba debe comparar las fechas, créditos y cobros que Paddle devuelve en una vista previa con las reglas aprobadas. La ejecución de cambios de plan y prorrateos queda para una entrega posterior.
