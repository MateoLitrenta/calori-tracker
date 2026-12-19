# Evidencia de cotizaciones 7C.3D.1

La prueba abre **Mi suscripción** por teclado y consulta la cotización a través del servicio simulado. Auth y los datos de Supabase son sintéticos. Las capturas no contienen credenciales, identificadores de Paddle ni datos reales.

| Recorrido | Captura |
| --- | --- |
| Upgrade Pro mensual histórico → Ultra mensual. Español, tema oscuro, escritorio de 1440 px. El precio histórico, el crédito, el saldo simulado y el límite proyectado se muestran juntos. | [Upgrade mensual](upgrade-mensual-es-oscuro.jpg) |
| Downgrade Ultra anual → Pro anual. Inglés, tema claro, móvil de 390 px. Se muestra la fecha prevista y queda pendiente el importe del próximo cargo. | [Downgrade anual](downgrade-anual-en-claro.jpg) |

Chrome y WebKit verifican ambos recorridos, el ancho de 320 px, la ausencia de desbordamiento, el foco y el cierre por teclado, la confirmación deshabilitada y la ausencia de escrituras. [Ejecutor reproducible](../../../scripts/staging/check-paddle-quote-ui.mjs) · [Contrato de cotización](../../paddle-subscription-quotes-7c3d1.md)
