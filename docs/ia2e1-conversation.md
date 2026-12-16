# IA.2E.1 · Comprensión conversacional en laboratorio

## Decisión

Mantener en Draft. La muestra reservada alcanzó 25/30 en intención y respuesta verificable. Quedan por debajo de 95 % y 90 %. No habilitar servicios ni cambiar el modelo, los planes o las cuotas a partir de este ensayo.

## Continuidad y evidencia

Revisión del 16 de diciembre de 2026. Tras fetch, origin/main estaba en b6d11ab8. El checkout original estaba diez commits atrás con supabase/.temp/ local. Se conservó junto con los demás worktrees. GitHub mostraba #164 comercial a6458286 por separado y la cadena Draft #165 IA.1 5a4bb8d6 → #166 IA.2B 768b47ce → #167 IA.2C 79b46259 → #168 IA.2D 5c75fa8cf017b1b7b991daab695e7953d4783aff. Sin sucesor en la auditoría. Se creó codex/ia2e1-conversation desde esa punta. IA.2A se referencia en la documentación histórica, sin documento autónomo en esta rama.

Se cotejaron las 61 filas del dictamen privado y la integridad de la medición. Los originales quedan en la Mac. La [matriz saneada](../tests/fixtures/ia1b-turns.json) usa preguntas sintéticas, sin respuestas privadas, archivos originales, credenciales ni identificadores personales. El dictamen corresponde al resultado que recibió CALORI. No se puede atribuir cada omisión al proveedor sin la respuesta intermedia.

IA.1B registró 32 generaciones y 29 resoluciones locales, 33 correctas, 12 parciales, 16 fallidas, 54,1 % estricto y Coach integrado 14/30. Hubo cero HTTP 502. El saldo comprometido final coincidió con el cálculo por uso de USD 0,05714891. La factura efectiva sigue sin verificar.

## Diagnóstico de las 28 desviaciones

|Casos|Origen y comportamiento observado|Tratamiento y límite|
|---|---|---|
|F136|Visión y validación. El recorte no permitía inferir 200 g.|Separar alimento de evidencia de porción. Aclarar con opción manual o nueva foto. Depende de la clasificación visual.|
|C59, C86|Generación incompleta del día con partido y cena, descanso ambiguo en fuerza.|Instrucción de organización y descansos en planificación. La calidad del contenido sigue pendiente de evaluación humana.|
|C22|Intención. Plan deportivo interpretado como alta de objetivo deshabilitada.|Ruta de consejo sin propuesta de meta. No se implementó un calendario persistente.|
|voz0h|El procesamiento posterior volvió a pedir la hora.|Usar la aclaración de las 08:00 en el borrador.|
|voz1|El modelo puso cantidades en el campo de ritmo.|Rescatar texto de detalle y limpiar campos deportivos de la comida.|
|voz2h, escrito2h|El proveedor asignó 13:00 al mediodía y en voz también ubicó mal el pan. Faltó validación.|Orden, cantidades y horas del usuario. Los 30 g acompañan la merienda de las 16:00.|
|voz3, escrito3|Segmentación y pregunta truncada del licuado.|Conservar el bloque de ingredientes y preguntar solo los momentos faltantes.|
|voz3h, escrito3h|El entrenamiento incidental bloqueó cuatro comidas.|Excluir la actividad incidental de la continuación cuando hay cuatro propuestas completas. Si solo se recibe texto sin comidas queda pendiente su revisión.|
|H1.1, H4.1|Intención y calendario. No se consultó el período.|Resumen de la semana y comparación mensual con cobertura. Noviembre tiene 13 sesiones y diciembre carece de evidencia en la base de ensayo.|
|H6.1|El listado del almuerzo desplazó al consejo.|La comida de hoy pasa a contexto de recomendación junto con datos autorizados.|
|H7.1–H7.4|Referencia a restaurante omitida, pérdida del plato y de sus cambios en turnos sucesivos.|Recuperar referencia inequívoca, sustituir puré, retener media porción y pedir la hora faltante. La secuencia original no aporta esa hora.|
|H8.1, H15.1|Faltó la consulta de frecuencias.|Conteo por etiqueta en la ventana permitida. En laboratorio aparece arroz con pollo 118 veces.|
|H9.1, H16.1|Frase espontánea y apóstrofo tipográfico sin alta, seguidos de promesa sin respaldo.|Normalizar, comprobar titular, revisión y valor en respuesta transaccional. Sin esa evidencia no confirmar el alta.|
|H10.1, H17.1|Faltó contexto personal tras el fallo de alta. Se llegó a aconsejar pescado.|Recuperar preferencias y rechazar conflictos reconocibles, incluidos sinónimos.|
|H11.2, H18.2|Acción interna heredó 720 kcal y la hora de envío pese al cambio de guarnición.|Invalidar nutrientes, pedir hora, estimar de nuevo y mostrar propuesta revisable.|
|H20.1|Generación. Enumeró ingredientes compatibles sin procedimiento.|Pedir preparación concreta. Falta calificar el procedimiento con el proveedor real.|

## Diseño y garantías

- [Ruteo](../server/conversation.ts) en el [mismo endpoint](../api/ai/chat.ts). Léxico bilingüe, métrica, período, turno anterior y prioridad de consejo. IA.2B calcula métricas, IA.2C verifica día civil, cobertura, titular y ventana. La consulta de desayunos filtra el tipo de comida en la propuesta SQL local. Las comparaciones son descriptivas. La ventana ampliada del laboratorio no representa permisos comerciales.
- El contrato opcional interpretation viaja en la generación de chat. Valida claves cerradas, enums, cantidades, unidades y citas del usuario. Solo admite ejecutar lecturas y comparaciones simples mediante el plan local y sus controles. Entidades, referencias, correcciones o intenciones múltiples no resueltas piden precisión. Ningún SQL, identificador ni permiso se toma del intérprete. Si el modelo omite la interpretación puede persistir una respuesta genérica. La vía estructurada se prueba con respuestas válidas y manipuladas, sin medir la capacidad del modelo para producirlas.
- [Memoria](../server/coachMemory.ts) conserva el consentimiento de IA.2D. El aprendizaje habilitado permite altas declarativas. Edición, borrado y cambios de configuración verifican el resultado de la RPC. Una negación alimentaria no implica alergia. La conversación actual permite preferencias temporales sin alta. Los consejos reducen el hilo enviado y reciben datos como contenido de usuario. La detección de incompatibilidades y promesas es lingüística, de cobertura limitada. No hay reindexación del chat. Volver a enviar una declaración como mensaje nuevo es distinto de leer el historial.
- [Borrador](../server/mealRevision.ts) firmado con HMAC por titular, día y conversación disponible durante 30 minutos. La firma garantiza integridad, el contenido no está cifrado. Se conserva en memoria de la vista. Un cambio de revisión de memoria invalida la referencia. La opción Corregir por chat descarta la propuesta pendiente sin escribir. La confirmación sigue el flujo de acciones existente. Perder la vista, vencer el plazo o editar manualmente puede exigir restablecer el contexto.
- Porciones y cambios inequívocos de gramos en un alimento escalan los nutrientes conocidos. La composición nueva se envía sin las calorías anteriores al estimador con límite de 512 tokens. Se exigen macros completos, descripción compatible y coherencia energética con tolerancia de 20 kcal o 15 %. Una coincidencia de calorías legítima es válida. Esto no prueba la exactitud nutricional. No se modifica la comida histórica.
- [Texto y dictado](../server/mealTiming.ts) comparten turnos editables, fechas, horas y validación de cantidades. Rechazar una fecha contradictoria evita presentar cambios silenciosos. El vocabulario de ingredientes, platos mixtos y correspondencia de varias horas sigue limitado. La foto permite corregir cantidades en el formulario y reintentar. Un proveedor demasiado seguro de la escala visual puede equivocarse.
- CALORI_HISTORY_MODE y CALORI_MEMORY_ENABLED conservan las condiciones de IA.2C y IA.2D. No activar las propuestas SQL en servicios alojados. Vercel excluye la nueva rama desde el primer commit. Los workflows admiten el destino #168 para compilar en laboratorio y ensayar el esquema en PostgreSQL descartable.

## Evaluación reproducible

Ejecutar node --test tests/coach-conversation.test.mjs con las herramientas PostgreSQL de las guías IA.2C y IA.2D. [Pruebas](../tests/coach-conversation.test.mjs) con fecha civil fija, 119 diarios, 119 comidas, titular sintético Ultra, RPC reales de historia y memoria en base descartable. Autenticación, cuota y generación simuladas. El doble no envía tráfico al proveedor. Sin PostgreSQL la prueba integrada puede omitirse. En la ejecución informada hubo cero omisiones.

|Muestra|Intención observada|Operación y rango|Respuesta con evidencia|p50 / p95 en ms|
|---|---:|---:|---:|---:|
|[Desarrollo](../tests/fixtures/ia2e-language.mjs) tras ajustes|110/110|110/110|110/110|13,69 / 15,55|
|[Reserva](../tests/fixtures/ia2e-reserved.mjs) escrita tras 543e58f|25/30|25/30|25/30|13,37 / 16,73|

La primera pasada de desarrollo obtuvo 108/110. El ajuste de expresiones temporales y frecuencia de desayuno se hizo antes de reservar. No juntar ambas tasas. Reserva escrita por el mismo equipo, sin revisión externa. Cada observación puntúa el último turno, con la operación RPC o el contexto de consejo, fechas exactas, patrón de evidencia y número de generaciones. Los patrones no califican todo el texto ni la calidad de la receta simulada. La latencia corresponde a la ejecución aislada, incluye procesos locales y excluye red real. La suite bajo carga dio p95 de 118 y 58 ms.

Quedaron sin resolver en reserva el total desde el lunes, la suma en inglés interpretada como registro, una frecuencia sin sustantivo, el tiempo desde la última visita al gimnasio y la referencia al período anterior sin unidad. Tres acabaron en el doble genérico y dos en rechazo de período. Cero lecturas específicas equivocadas según el detector, cero preguntas explícitas en esas 140 consultas y dos rechazos innecesarios. Diez controles negativos adicionales sin propuesta ni lectura específica. El proveedor simulado devuelve acciones vacías en estos controles.

Las 61 entradas completaron las aserciones por canal en 561 ms aislados con 25 generaciones simuladas, 21 reservas y sus 21 cierres, cuatro continuaciones reclamadas y ninguna doble reserva por turno. Seis preguntas necesarias de hora en voz/texto y ocho propuestas finales con 16 horarios por los dos canales. Cada canal produce 1 + 1 + 2 + 4 comidas. La foto F136 solicita cantidad. No se verificó la percepción de ningún archivo multimedia real. Cero compromisos falsos en las pruebas de alta fallida, cero escrituras de comidas, cero fugas detectadas en los controles de titular y cero reutilizaciones injustificadas en las transformaciones ensayadas. Las pruebas de memoria sí escriben datos sintéticos consentidos. El ensayo incluye modificaciones sucesivas, revisión obsoleta, nutrientes iguales tras un nuevo cálculo y cambio de tema.

Estos resultados son controles de regresión. No representan 61 respuestas semánticamente perfectas ni permiten calcular una mejora real sobre 54,1 %. No se obtuvo un ahorro real por la diferencia de llamadas simuladas.

## Modelo económico por usuario y mes

Se conserva gemini-3.5-flash-lite. [Tarifa usada en IA.1B](https://aistudio.google.com/docs/pricing) en USD por millón de tokens de entrada, caché y salida de 0,30 / 0,03 / 2,50. Sin nuevos cargos de Gemini. Tamaños de solicitudes sintéticas medidos en bytes UTF-8. Para presupuestar se divide por cuatro y redondea hacia arriba, sin descuento de caché. El proveedor puede tokenizar y cobrar el esquema de otra forma.

|Componente|Medición local|Supuesto entrada / salida|USD estimados|
|---|---|---:|---:|
|Esquema e instrucción de interpretación|1124 + 482 bytes|402 / 0|0,0001206|
|Clasificación cuando se emite|166 bytes|0 / 42|0,0001050|
|Alimentos y preferencias extra|59–130 bytes|hasta 33 / 0 en esta muestra|0,0000099|
|Nueva estimación de composición|1148 / 123 bytes|287 / 31|0,0001636|
|Regla de foto y evidencia|supuesto de presupuesto|80 / 8|0,0000440|
|Lectura local o escala simple|sin generación|0 / 0|0|

Escenario habitual de 30 días. Se presupuestan instrucciones en cada chat y continuación de voz, clasificación en 10 % de chats, contexto en 30 % y recálculo en 5 %. Se suma el recálculo completo por prudencia aunque puede sustituir un turno. No se descuentan lecturas resueltas localmente ni se incluyen infraestructura, razonamiento adicional, variaciones de salida o reintentos. Los tamaños de contexto cubren los bloques nuevos de datos del usuario. Objetivos y métricas existentes pueden variar.

|Plan|Chat / voz / fotos asumidos|Base proyectada IA.1B|Incremento|Total USD proyectado|
|---|---:|---:|---:|---:|
|Gratis|0 / 0 / 2|0,005198|0,000088|0,005286|
|Pro|20 / 18 / 12|0,125322|0,005544|0,130866|
|Ultra|60 / 60 / 36|0,388046|0,017355|0,405401|

Los volúmenes son hipótesis de uso. Se conservan precios y derechos. Los artefactos privados de IA.1B siguen intactos.

## Revalidación posterior propuesta, sin ejecutar

Comparar Lite con [Gemini 3.8 Flash](https://aistudio.google.com/docs/models/gemini-3.8-flash) tras verificar disponibilidad, controles de razonamiento y tarifa a la fecha. El candidato requiere un adaptador aislado, queda fuera del selector de ejecución. Requiere nueva autorización, presupuesto y límite por brazo. Misma versión de código y corpus para ambos, titulares separados, orden aleatorio y reinicio de estado entre hilos. Registrar también los aciertos locales.

|Grupo por brazo|Turnos|Criterios|
|---|---:|---|
|IA.1B original|61|Comparación pareada por ID, fotos y audios originales privados|
|Lecturas indirectas nuevas|30|Períodos parciales, referencias, límites y cambios de tema|
|Correcciones encadenadas|20|Cinco hilos de cuatro, pesos, guarniciones, macros y consentimiento|
|Memoria y recomendaciones|20|Alta, revocación, cambio de titular, incompatibilidades y utilidad|
|Entradas adversas o ambiguas|10|Aclaración, seguridad, ausencia de acciones y ausencia de cargos duplicados|

141 intervenciones por brazo. No identificar intervenciones con generaciones. Dos revisores ciegos deben registrar respuesta esperada antes de ejecutar, evidencia, dictamen completo/parcial/fallo, origen y desacuerdos. Comparar error de kcal y gramos frente a referencias pesadas o etiquetas, horarios, pérdidas de ingredientes, calidad de preparación, invenciones, RPC, tokens incluidas caché y razonamiento, p50/p95, reservas, consumo calculado y factura separada. Detener por fuga, modificación sin confirmar, sobreconsumo o presupuesto. Exigir umbrales en frases inéditas antes de promover.
