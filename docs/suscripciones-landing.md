# Etapa 3 · Mi suscripción y landing

La rama parte de main después del cierre del PR #124. Mi suscripción usa el contrato autenticado de Calori para mostrar el plan vigente, la facturación, la renovación o el fin de cobertura y el consumo según el estado comunicado por el servidor. Cuando la configuración comercial está desactivada, Perfil ofrece una comparación de referencia y explica que el plan y las cuotas de la cuenta no están disponibles.

La landing y la comparación informativa usan una proyección de sólo lectura del catálogo GLOBAL USD del laboratorio. La prueba de catálogo contrasta su contenido con los entitlements y precios que devuelve PostgreSQL al cargar la propuesta 7A. Los importes Sandbox aparecen en la Preview de Vercel y en el build de revisión local con `VITE_CALORI_COMMERCIAL_REFERENCE=true`. La landing predeterminada presenta los planes y sus capacidades de referencia con importes mensuales y anuales por confirmar.

## Catálogo implementado y propuesta

| Concepto | Catálogo Sandbox | Propuesta para aprobación |
| --- | --- | --- |
| Gratis | Sin Coach. Hasta 2 solicitudes de IA diarias y 30 mensuales, incluidas las estimaciones de comidas por texto o foto. | Dos comidas al día. Confirmar si se refiere al cupo de estimaciones con IA o al registro de comidas. |
| Pro | USD 3,99/mes y 16,99/año. Coach con análisis de 7 días. | USD 5/mes y Coach limitado. Confirmar precio anual y capacidad final. |
| Ultra | USD 5,99/mes y 22,99/año. Coach con análisis de 7, 14 y 30 días. | USD 10/mes y mayores capacidades de Coach. Confirmar precio anual y capacidad final. |

El registro manual y la consulta directa del historial quedan fuera del cupo comercial de IA. Las solicitudes de estimación y las peticiones al Coach sí usan el cupo de los planes que las incluyen. En el laboratorio, Pro admite 10 solicitudes al día y 100 al mes, 2 fotos y 3 dictados al día, y hasta 3 objetivos deportivos activos. Ultra admite 30 solicitudes al día y 200 al mes, 6 fotos y 10 dictados al día, y hasta 8 objetivos activos. Gratis admite una foto al día y el catálogo asigna cero dictados y objetivos nuevos. Las fotos y el dictado comparten los límites diarios y mensuales de IA y tienen su propio tope. Los reinicios de cuota son en UTC. El servidor también aplica límites operativos por intento de IA. [Especificación y modelo económico de 7A](monetizacion-7a.md)

## Gestión por proveedor

| Proveedor | Estado de la etapa |
| --- | --- |
| Paddle web | El portal existente puede abrirse para una suscripción web y una cuenta autenticada habilitada en el laboratorio Sandbox. El checkout de prueba ya existente sigue sujeto a sus condiciones de laboratorio. La comparación presenta la dirección de un cambio de plan. El prorrateo, la fecha efectiva y los cambios de una suscripción activa siguen pendientes. |
| Apple App Store | Se identifica la procedencia de la suscripción cuando el servidor la informa. La gestión, cancelación y restauración nativas siguen pendientes de integración. |
| Google Play | Se identifica la procedencia de la suscripción cuando el servidor la informa. La gestión, cancelación y restauración nativas siguen pendientes de integración. |
| Manual | Se muestra la cobertura confirmada y su vigencia. El acceso asignado manualmente carece de ciclo de facturación del proveedor. |

RevenueCat conserva su papel de asociación de compras Paddle Sandbox verificadas. El plan y las cuotas se resuelven en Calori con la identidad autenticada. [Paddle Sandbox](paddle-sandbox-7c1.md) · [RevenueCat en Sandbox](paddle-revenuecat-7c2.md)

## Decisiones antes de activar ventas

- Aprobar precios mensuales Live y definir el importe anual y su descuento por plan.
- Aclarar qué significa el límite de dos comidas de Gratis. El comportamiento actual permite registro manual sin aplicar el cupo de estimaciones.
- Confirmar cuotas definitivas, rentabilidad anual, política de cambio de plan y reglas de transición para usuarios existentes.
- Completar los recorridos de compras y restauración de Apple y Google en sus entornos de prueba antes de ofrecer sus acciones.

Las ventas permanecen desactivadas. Los recorridos de revisión usan cuentas sintéticas, propuestas SQL aisladas y respuestas de proveedor interceptadas.
