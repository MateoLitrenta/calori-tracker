# Plan de diseño, suscripciones y nutrición

## Primera entrega · Base visual

El PR #123 partió del cierre móvil 8A y quedó publicado desde el merge `3b7570faa2499d8f4f01390c31f2e74a91419d88`. El primer bloque ajustó la composición de carga de Inicio, Coach, Datos y Perfil, el espacio final de Datos y los colores de selección de Calori. El selector de período de Datos y el de Apariencia en Perfil incorporan la lente de Liquid Glass. Las ventas siguen desactivadas. [Integración y licencia](../src/vendor/liquid-glass/README.md) · [Comparativas y laboratorio](evidence/visual-foundation/README.md)

## Segunda entrega · Refinamiento aprobado

El PR #124 parte del merge del PR #123. La versión revisada es `89886a12b662ffeca800b3c242962c729587826e`. [PR #124](https://github.com/MateoLitrenta/calori-tracker/pull/124) · [Comparativas y comprobaciones](evidence/visual-refinement/README.md)

- **Inicio.** El estado vacío ocupa menos espacio y el calendario superior conserva sus siete botones con la selección de Liquid Glass.
- **Coach.** El resumen, las sugerencias y el campo de escritura están más cerca. El ajuste del teclado en iOS conserva el borrador y mantiene visible el campo durante el desplazamiento de WebKit.
- **Datos.** El detalle del gráfico se compactó antes de seleccionar un punto. La cobertura acompaña al balance y distingue los días con comidas de los días con actividad sola. El déficit usa verde y el superávit rojizo, como en Inicio y Actividad.
- **Perfil y navegación.** Perfil distingue el peso registrado del peso base y muestra el objetivo, el idioma y la apariencia. Se aprobaron los selectores de Liquid Glass de Actividad, Datos y Apariencia y el asentamiento de la barra móvil.

La revisión estética menor previa al lanzamiento queda como deuda visual no bloqueante. La siguiente entrega continúa con suscripciones y landing.

## Tercera entrega · Mi suscripción y landing

Extender `SubscriptionProfile` para consultar el plan, la vigencia y el consumo que confirme el servidor. Reutilizar `CommercialPlans` para comparar opciones y presentar el importe y la fecha efectiva antes de un upgrade o downgrade. Dirigir la gestión y cancelación al proveedor de la compra. Para Apple y Google, la gestión y restauración dependen de su integración nativa. [Mi suscripción](../src/components/SubscriptionProfile.tsx) · [Comparador](../src/components/CommercialPlans.tsx)

Publicar en la landing los beneficios de Gratis, Pro y Ultra con precios mensuales, totales anuales y equivalentes mensuales desde el catálogo público aprobado. La política de prorrateo y los precios Live requieren una decisión comercial antes de habilitar ventas. [Catálogo y alcance comercial](monetizacion-7a.md)

## Cuarta entrega · Macronutrientes

Registrar proteínas, carbohidratos y grasas en gramos en los flujos de texto, foto, ingreso manual y propuestas de Coach. Revisar, confirmar, editar y consultar esos valores en el detalle y el resumen diario. Conservar el origen, la cantidad y la unidad. Los registros anteriores pueden carecer de nutrientes y los totales deben mostrar esa cobertura parcial.

## Quinta entrega · Código de barras

Escanear con la cámara o ingresar el código, buscar el producto y mostrar su información nutricional. Pedir la cantidad consumida y su unidad, recalcular los valores y presentar la revisión antes de confirmar una vez. Contemplar producto desconocido, datos incompletos, red y permisos de cámara. La verificación de lectura con envases corresponde a dispositivos físicos.
