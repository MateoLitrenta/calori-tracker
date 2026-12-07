# Evidencia · Suscripciones y landing

La rama parte del merge de la segunda entrega visual, `445c847b31e125605b4ae1979ae508f3a015920b`. El código de acceso y cuotas sigue en el servidor. Las pruebas de esta entrega usan cuentas sintéticas, un catálogo SQL aislado y respuestas de proveedores interceptadas. Las capturas no muestran cuentas ni operaciones de Production.

| Pantalla | Capturas y recorrido |
| --- | --- |
| Mi suscripción | [Perfil en escritorio y móvil](perfil.md) |
| Comparación | [Planes anuales y previsión de cambio de plan](comparador-anual-oscuro-es.png) |
| Landing | [Escritorio claro y móvil oscuro](landing.md) |

## Verificación local

- `npm run build` y `npm run lint` terminaron correctamente. El linter informó advertencias en código preexistente.
- Chromium y Playwright WebKit aprobaron 28 casos de landing. Se verificaron los límites, navegación con teclado, tamaños, temas, idiomas, HTML de inicio y ausencia de solicitudes de facturación.
- El laboratorio de Perfil confirmó renovación, fin de cobertura, cuotas y proveedores con datos sintéticos. Comparar planes conservó el consumo. El portal y el checkout Sandbox se probaron con respuestas interceptadas. Las integraciones nativas de Apple y Google quedan pendientes.
- La compilación local que simula Production oculta las tarifas Sandbox incluso al activar la bandera de referencia usada en el laboratorio.

Los pasos para reproducir cada recorrido están junto a las capturas. [Alcance, catálogo y decisiones pendientes](../../suscripciones-landing.md)
