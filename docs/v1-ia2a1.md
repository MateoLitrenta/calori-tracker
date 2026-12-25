# CALORI V1.0 · IA.2A.1

Rama de revisión `codex/v1-ia2a1-provider-readiness` basada en el [Draft #188](https://github.com/MateoLitrenta/calori-tracker/pull/188), commit `505ce568111cd1265dd96835411d8e6f839b3934`. La exclusión de Vercel está en `vercel.json`. Los cambios de la aplicación siguen usando el proveedor y los contratos vigentes. La comparación con OpenAI es un módulo de laboratorio sin transporte.

## Cambios que puede comprobar una persona

| Entrada sintética | Resultado que hay que observar |
| --- | --- |
| Foto de cereal con una respuesta que afirma ver la cantidad, pero reconoce que falta escala | El estimador y el Coach piden cantidad. No hay propuesta, escritura ni consumo de cuota comercial por esa respuesta insuficiente. |
| Foto con «Consumí 60 g de este producto» y evidencia aportada por el usuario | Se puede estimar. Una foto sola no autoriza una propuesta de registro. |
| Ejercicio sin datos suficientes | El proveedor puede abstenerse. La API devuelve `insufficient_activity` y el cliente lo trata como una aclaración. Se mantiene el formulario y se sugiere precisar actividad e intensidad. Una combinación de error y estimación sigue siendo inválida. |
| «Me pesé hoy. Anotá 74,2 kg.» o «I weighed myself today. Log 74.2 kg.» | Una propuesta para hoy, pendiente de confirmación. Se conserva la validación de unidad, fecha, coincidencia, sujeto e intención tanto en servidor como en cliente. |
| «Quiero crear un objetivo de ir al gimnasio 3 veces en los próximos 7 días» | El servidor consulta permisos y objetivos y prepara la propuesta sin solicitar generación ni reservar cuota. Aceptar y guardar siguen siendo operaciones separadas. |
| Objetivo que necesita interpretación semántica | Continúan aplicándose la generación, los límites técnicos y la reserva comercial donde correspondan. El dictado conserva la continuación de un solo uso. |

La fecha del día del usuario, las restricciones de IA.1, los planes, las reglas de confirmación y los recibos continúan en sus rutas existentes. La cantidad de una foto se valida sobre las señales lingüísticas y la salida del proveedor. Una declaración incorrecta de visibilidad sin contradicción textual puede superar este filtro. El cliente del Coach conserva la compatibilidad con respuestas anteriores sin indicador únicamente si el usuario aportó cantidad.

## Medición

- `server/aiSecurity.ts` mantiene separado el resultado técnico de la petición, la liquidación de cuota y el uso por intento. Una respuesta sin datos suficientes puede liberar cuota y haber tenido costo de proveedor. Una operación local sin intentos suma cero. El modelo configurado no acredita ejecución. Comprobar también `providerCalls` y `provider`.
- INT.2 identifica su transporte como `int2_preview`. El entorno móvil aislado y el laboratorio también distinguen simulación. Con origen sintético los importes se conservan en `null` para impedir que se interpreten como gastos observados. El etiquetado de la prueba proviene del transporte o del entorno del servidor. No se incorporan al evento textos, fotos, audio, credenciales ni datos del titular.
- `scripts/coach-intelligence/ia2a1.mjs` procesa sobres ya disponibles en memoria. No está conectado a la app y no dispone de credenciales, SDK ni envío. El módulo clasifica finalización, rechazo, salida incompleta, fallo HTTP y fallo de transporte. Que exista texto requiere todavía validación del JSON, contraste de acciones y revisión de calidad. Nunca ejecutar una acción importada.
- Pasar a `measureAttempt` un objeto con `provider` (gemini u openai), `source` (synthetic o captured), `model`, `modality`, `date` en formato AAAA-MM-DD, `status` HTTP o null y `response`. Marcar fixtures siempre como sintéticos. Se usa la tarifa Gemini estándar versionada del repositorio en las modalidades contempladas. La prueba de OpenAI necesita una tarifa independiente validada para la fecha, modalidad, modelo efectivo y nivel default. La tarjeta contiene `provider, model, modality, tier, version, from, through, input, cached, output`. Los tres importes son enteros en nanoUSD por token. El ejemplo del test emplea valores arbitrarios. No deducir precios de créditos. Revisar tarifas y vigencia antes de cualquier piloto.
- La [documentación de Responses](https://developers.openai.com/api/docs/guides/reasoning) incluye razonamiento dentro de la salida. La [documentación de Gemini](https://ai.google.dev/api/generate-content) separa los contadores de candidatos y pensamiento. Para cada proveedor, comprobar coherencia y contar cada token una sola vez. Una tarifa o un intento sin datos suficientes deja el costo desconocido. No se cotizan audio ni herramientas externas en el comparador.
- Pasar a `compareTasks` filas con `id, rep, input_sha256, attempts, usable, latencyMs`. El hash es el de la entrada neutral de IA.2A. Se exige un par por caso y ronda con la misma modalidad y entrada, sin duplicados ni mezcla de fuentes. Cada fila incorpora todos los intentos del mismo candidato y un dictamen de utilidad independiente del HTTP. El total por resultado útil incluye fallos y reintentos en el numerador. Si falta un precio o el denominador es cero, el cociente queda sin determinar. La latencia es de la tarea completa, con mediana y p95. Para análisis por modalidad, filtrar pares completos antes de comparar.
- El paquete IA.2A conserva los criterios de calorías, macros, revisión ciega y bloqueos. El comparador de costos lo complementa. Las 37 intervenciones reservadas siguen fuera de los ensayos. No se elige proveedor con simulaciones.

## Verificación y continuidad en Mac o Windows

En una copia aislada del candidato con Node 24 y las dependencias del proyecto, ejecutar las pruebas nuevas y la cobertura comercial.

```sh
node --test tests/v1-ia2a1-goals.test.mjs tests/v1-ia2a1-photo.test.mjs tests/v1-ia2a1-workout.test.mjs tests/v1-ia2a1-weight.test.mjs tests/v1-ia2a1-measurement.test.mjs tests/commercial-api.test.mjs
```

Ejecutado en la copia parcial de trabajo con Node 24 y transporte simulado. Pasaron 654 pruebas focalizadas, incluidas 52 en los cinco archivos nuevos y una ampliación comercial. El aislamiento sustituye el cliente Supabase y el aviso de estado comercial. Los nueve grupos del ensayo HTTP se ejecutaron por loopback, cargando las fuentes TypeScript directamente y simulando servicios. Las aserciones de llamadas en los ensayos anteriores cambian únicamente donde ahora hay resolución local. Se conserva el control de cuota agotada para objetivos semánticos. Los resultados de esos ensayos sobre PostgreSQL, React o el artefacto compilado siguen pendientes.

Se repitieron las 62 entradas preparadas del laboratorio con respuestas inyectadas. En registros, 12 de 12 acciones requeridas conservaron el tipo esperado y 8 de 8 casos que debían abstenerse quedaron sin acciones. Se ejecutaron además 13 recorridos de control y las cuatro frases de peso. Para la comparación se probaron 186 pares de sobres sintéticos con importes y latencias sin determinar. Las cifras describen el enrutamiento y las validaciones de CALORI. No miden precisión, tiempo o precio de los modelos.

Antes de desplegar quedan pendientes la suite completa con dependencias, PostgreSQL y PostgREST locales, TypeScript, lint, compilaciones web y móviles, ensayo INT.2 del paquete y revisión visual. Los filtros actuales de GitHub Actions para esquema y móvil no incluyen como base la rama de #188. No se modifican los workflows ni se heredan aprobaciones de otro SHA. Conservar pendiente el arranque de iOS Lab. No hacer merge, migraciones, despliegues o pruebas de pago como parte de esta etapa.
