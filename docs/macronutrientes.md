# Macronutrientes de comidas · Etapa 4

## Contrato

Cada comida puede tener proteínas, carbohidratos y grasas en gramos totales para la cantidad consumida. No se introducen unidades ni cantidades implícitas. Los nombres, fechas, horarios, notas, fotos y calorías siguen en sus campos actuales. Los valores se guardan con una décima como máximo, y la interfaz admite coma o punto decimal. El rango técnico por nutriente y comida es de 0 a 100.000 g.

El cero indica una cantidad conocida. Los campos ausentes y `null` se leen como desconocidos. En un guardado, omitir el campo conserva su valor previo y un `null` explícito permite borrarlo. Los registros históricos siguen con sus calorías y su información original. Los campos vacíos nuevos no generan estimaciones ni ceros.

Las calorías guardadas siguen siendo independientes de los gramos. Las estimaciones de IA buscan coherencia aproximada con 4 kcal por gramo de proteína o carbohidratos y 9 kcal por gramo de grasa. La composición, la fibra y el redondeo pueden producir diferencias. Calori conserva la cifra de calorías revisada por el usuario y nunca usa la fórmula para completar un nutriente desconocido. [Factores de referencia](https://www.govinfo.gov/content/pkg/CFR-2025-title21-vol2/xhtml/CFR-2025-title21-vol2-sec101-9.html)

## Implementación por etapas

1. **Persistencia.** La tabla `meals` ya contiene el registro de cada comida, su propietario y sus datos descriptivos. La propuesta 005 agrega tres columnas numéricas anulables. El snapshot devuelve esos valores y confirma si las columnas, el validador y el escritor habilitan su guardado. El guardado atómico mantiene los controles de propietario, versión, idempotencia y RLS. Los clientes antiguos pueden seguir enviando sus registros sin campos nuevos. La propuesta se ensaya sobre una copia local. [Propuesta SQL](../supabase/proposals/transactional-records-v9-2/005_meal_macronutrients.sql) · [Orden de despliegue](macronutrientes-despliegue.md)
2. **Registro y revisión.** El ingreso manual y la edición admiten los tres valores opcionales. Las estimaciones de texto y foto y las propuestas del Coach usan el mismo contrato. La persona puede revisar y modificar los gramos antes de confirmar. Guardar una propuesta conserva la fecha seleccionada y usa el flujo de registros existente.
3. **Lectura.** El detalle muestra los valores conocidos y el estado sin datos. Inicio suma los gramos conocidos de las comidas del día y detalla la cobertura de cada nutriente cuando faltan datos. Datos muestra totales diarios en Semana y promedios en Mes y Año. Cada promedio usa los días que tienen algún dato para ese nutriente. El detalle del gráfico indica cuántas comidas y días aportaron valores. Los días futuros no intervienen.
4. **Contexto del Coach.** El contexto incluye subtotales conocidos de hoy y de los últimos siete días, además de la cobertura de cada nutriente para evitar presentar un subtotal parcial como el total real. El contexto del historial resume el día completo aunque la lista individual muestre sólo algunas comidas. Se mantienen las reglas de uso y acceso del Coach.

## Verificación

La suite focalizada incluye validación de valores, datos desconocidos, compatibilidad histórica, escritura, edición, idempotencia, RLS, contexto, estimaciones y agregación. La prueba de navegador reutiliza los datos sintéticos del repositorio y bloquea la salida hacia proveedores. Toma capturas de Inicio, edición, detalle y Datos en móvil y escritorio. [Verificación y capturas](evidence/macronutrientes/README.md)

La Preview de Vercel entrega el build de la rama. Para demostrar el guardado de los campos nuevos se necesita el esquema 005 del laboratorio. Hasta entonces, el cliente envía el formato anterior para registros compatibles. La preparación local conserva las propuestas comerciales, los precios y los límites vigentes. [Contraste de Gemini](evidence/macronutrientes/gemini-real.md)
