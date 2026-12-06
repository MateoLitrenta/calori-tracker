# Plan de diseño, suscripciones y nutrición

## Primera entrega · Base visual

El PR #123 partió del cierre móvil 8A y quedó publicado desde el merge `3b7570faa2499d8f4f01390c31f2e74a91419d88`. El primer bloque ajustó la composición de carga de Inicio, Coach, Datos y Perfil, el espacio final de Datos y los colores de selección de Calori. El selector de período de Datos y el de Apariencia en Perfil incorporan la lente de Liquid Glass. Las ventas siguen desactivadas. [Integración y licencia](../src/vendor/liquid-glass/README.md) · [Comparativas y laboratorio](evidence/visual-foundation/README.md)

## Segunda entrega · Refinamiento de pantallas

La rama de revisión parte del merge del PR #123. [Comparativas y comprobaciones](evidence/visual-refinement/README.md)

- **Inicio.** Compactar el estado vacío y equilibrar la acción de agregar comida con los registros.
- **Coach.** Acercar resumen, sugerencias y campo de escritura. Reproducir el salto transitorio al abrir el teclado en el simulador y medir las posiciones del campo y del área visible. Preservar el compositor de escritorio arriba durante la bienvenida y al pie durante la conversación, junto con las áreas seguras y el acceso al formulario de 8A.
- **Datos.** Afinar el espacio que ocupa el gráfico antes de seleccionar un punto. Unificar el significado del color del balance con Inicio y mostrar la cobertura junto al valor. Distinguir el saldo diario del promedio e identificar los días con comidas y los días que aportan sólo actividad.
- **Perfil.** Reequilibrar identidad, peso registrado y peso base. Aclarar el objetivo vigente y el idioma elegido. Revisar bordes, espaciado y jerarquía entre pantallas y evaluar la lente para el selector de Actividad.

## Tercera entrega · Mi suscripción y landing

Extender `SubscriptionProfile` para consultar el plan, la vigencia y el consumo que confirme el servidor. Reutilizar `CommercialPlans` para comparar opciones y presentar el importe y la fecha efectiva antes de un upgrade o downgrade. Dirigir la gestión y cancelación al proveedor de la compra. Para Apple y Google, la gestión y restauración dependen de su integración nativa. [Mi suscripción](../src/components/SubscriptionProfile.tsx) · [Comparador](../src/components/CommercialPlans.tsx)

Publicar en la landing los beneficios de Gratis, Pro y Ultra con precios mensuales, totales anuales y equivalentes mensuales desde el catálogo público aprobado. La política de prorrateo y los precios Live requieren una decisión comercial antes de habilitar ventas. [Catálogo y alcance comercial](monetizacion-7a.md)

## Cuarta entrega · Macronutrientes

Registrar proteínas, carbohidratos y grasas en gramos en los flujos de texto, foto, ingreso manual y propuestas de Coach. Revisar, confirmar, editar y consultar esos valores en el detalle y el resumen diario. Conservar el origen, la cantidad y la unidad. Los registros anteriores pueden carecer de nutrientes y los totales deben mostrar esa cobertura parcial.

## Quinta entrega · Código de barras

Escanear con la cámara o ingresar el código, buscar el producto y mostrar su información nutricional. Pedir la cantidad consumida y su unidad, recalcular los valores y presentar la revisión antes de confirmar una vez. Contemplar producto desconocido, datos incompletos, red y permisos de cámara. La verificación de lectura con envases corresponde a dispositivos físicos.
