# IA.2E.3 · Interpretación y confiabilidad

Base de laboratorio #171, 0831a5c73838ef044ce83e98eaf56d90b9b3ac65. Modelo, catálogo, ventanas y permisos sin cambios. Evaluación sintética y reproducciones privadas sin red. No se habilitan propuestas remotas.

## Auditoría del recorrido

1. ChatView conserva el hilo, el borrador de un titular y día, y la clave de continuación del dictado. Envía el mensaje y consume propuestas pendientes. La escritura de comidas requiere confirmación explícita. La memoria tiene consentimiento y revisión propios.
2. El handler de chat autentica, controla riesgos y permisos, recupera memoria y valida el alcance del borrador. La intención de registro y la detección de objetivos pueden competir con preguntas informativas. Evitar que una cantidad de días por sí sola se convierta en permiso de escritura.
3. route normaliza la referencia. historyPlan fija operación, agrupación y días civiles. retrieve verifica zona, titular, límites, capacidades y forma del resultado. answer calcula desde la lectura autorizada. El cliente no determina cifras personales. La selección de contexto reciente no equivale a tener todas las métricas en la solicitud del proveedor.
4. Cuando hace falta generación se conservan la reserva comercial, el límite técnico y el transporte existente. El contrato opcional de interpretación sólo admite operaciones enumeradas. El servidor resuelve lecturas. Nunca se acepta SQL, permisos ni identificadores elegidos por el modelo. No se añade una segunda ronda generativa.
5. La validación separa sugerencias, acciones y objetivos. Propuestas incompatibles, promesas falsas y conflictos de preferencias siguen bloqueados. Cuando el servidor descarta una sugerencia se conserva la medición del proveedor y se marca el resultado no utilizable para liquidar la reserva. Las confirmaciones y continuaciones siguen usando las protecciones existentes.

## Alternativas

Una lista de frases tiene latencia baja y poca exposición, pero duplicaría decisiones entre normalización, lectura y validación. Enviar el historial completo al modelo incrementaría exposición, tokens y latencia, sin asegurar cálculos o ventanas correctas. Un clasificador separado añadiría una ronda y nuevas oportunidades de error. Se eligió componer período, métrica, agregación y referencias en la ruta existente y usar la interpretación tipada del mismo mensaje para selecciones acotadas. El costo adicional posible es una segunda lectura local en consultas dobles. Las dos lecturas no constituyen una instantánea transaccional conjunta.

## Cambios y límites

- Las referencias únicamente heredan operaciones verificadas del turno de usuario. Se distinguen totales, denominadores por métrica, días desconocidos, saldo hipotético y comparaciones con semanas separadas. No se infiere distancia a partir de minutos.
- Consulta de lugares con varias palabras y listado de preferencias. La lectura y eliminación mantienen revisión, pertenencia y consentimiento. Las bebidas vegetales explícitas se tratan por separado de lácteos comunes. No se certifica seguridad médica.
- Una masa ausente de la descripción puede contrastarse con una única afirmación compatible en los supuestos para un alimento simple. Se rechazan cantidades contradictorias o ingredientes incompatibles. Ni esa operación ni el control de macros validan pesos reales.
- El consejo sin operación de objetivos evita la sustitución por un aviso de persistencia. Se refuerzan protecciones de riesgo en ambos idiomas. El análisis léxico sigue siendo acotado y los controles preventivos no certifican cobertura universal.

## Verificación

Ejecutar node --test tests/*.test.mjs con PostgreSQL descartable y PostgREST local, tsc -b, npm run lint y npm run build. Ver tests/coach-semantic-routing.test.mjs y tests/commercial-api.test.mjs. Despachar mobile-build.yml para este SHA. La reproducción privada verifica primero el control anterior y compara solicitudes completas. Separar lecturas locales, grabaciones equivalentes y cambios pendientes. No extrapolar exactitud a la reserva nueva ni al proveedor real. Conservar evaluación y datos sintéticos fuera del repositorio.
