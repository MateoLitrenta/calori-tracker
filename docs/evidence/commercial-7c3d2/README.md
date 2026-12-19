# Evidencia del upgrade simulado 7C.3D.2

Las capturas provienen de cuentas sintéticas en loopback. La prueba de navegador usa el servicio de confirmación y el webhook firmado con un registro de laboratorio en memoria. Las pruebas de integración verifican por separado las mismas rutas contra las propuestas 001–014 en PGlite y PostgreSQL descartable.

| Recorrido | Captura |
| --- | --- |
| Pro mensual histórico → Ultra mensual, 1440 px, español, tema oscuro. Se conserva Pro mientras el recibo espera verificación. | [Pendiente](mejora-mensual-pendiente-es.jpg) |
| Pro anual → Ultra anual, 390 px, inglés, tema claro. El servidor confirma la liquidación y refresca la cobertura. | [Liquidado](annual-upgrade-settled-en.jpg) |
| Intento mensual rechazado, 320 px, español, tema claro. La pantalla indica que la cobertura pagada y el consumo se conservan. | [Rechazado](mejora-rechazada-es.jpg) |

El [ejecutor de navegador](../../../scripts/staging/check-paddle-upgrade-ui.mjs) reproduce los tres recorridos por teclado, verifica una sola intención por confirmación y comprueba el plan activo consultado al servidor. [Contrato y procedimiento de retoma](../../paddle-upgrade-settlement-7c3d2.md)
