# V1.0 · IA.2A.3C.2 · Atribución de porciones

## Estado local y continuidad

Trabajo local sin commit sobre el [Draft #189](https://github.com/MateoLitrenta/calori-tracker/pull/189). La cabeza remota comprobada fue `c7a199a3c6e0162a1e585cbfd45bc6f33148f75a` en `codex/v1-ia2a1-provider-readiness`, con destino `codex/v1-ia1-record-reliability`. El árbol inicial de la copia aislada de IA.2A.3C fue `fe93bd087960d89eda2204498b26147ff949cc96`. No confundir el objeto de árbol con un commit publicado.

Se conservaron los 17 archivos del candidato previo como punto de partida, su parche y los resultados anteriores. Los bancos privados se mantienen fuera del repositorio. Sin cambios de interfaz, fórmulas, planes, liquidación comercial, proveedores, despliegue, workflows ni esquema. Sin llamadas de IA reales. Las 37 intervenciones reservadas permanecen fuera del ensayo.

## Por qué cambió la interpretación

El validador anterior encontraba primero una medida y luego intentaba ajustar su valor. Podía tomar la última cantidad de un tercero como denominador de una fracción del total. Además convertía lo servido menos lo guardado en consumo propio sin identificar quién comió el resto. La comprobación de calorías no detecta una cantidad ajena si sus nutrientes son internamente coherentes.

La entrada y las salidas del proveedor siguen rutas separadas hasta la comparación. Las propuestas nunca sirven para elegir el referente del usuario.

1. `mealPortions.ts` normaliza expresiones, unidades, fracciones y tiempos verbales. Delimita predicados antes de identificar alimentos y conserva las medidas con su dimensión y posición. Evita interpretar al sujeto de un verbo como nombre de alimento. Las correcciones de cantidades expresas siguen sustituyendo a la anterior cuando están respaldadas por el turno.
2. `mealShare.ts` reconoce operadores de proporción y separa una unidad fraccionaria de una referencia matemática. Antes de aplicar el camino de fracción simple, delega las relaciones entre eventos en `mealAllocation.ts`. Allí se separan sujeto, operación, alimento, medida y posición de origen. Se distinguen preparación, total del grupo, cantidad servida, guardada, descartada, sobrante medido y consumo propio o de otro comensal. Un dato sin rol comprobable no resuelve una expresión ambigua.
3. El total, la porción propia, el saldo tras deducciones y una ingesta ajena explícitamente referenciada son operandos distintos. El cálculo requiere una base inequívoca, unidades compatibles y un resultado positivo y finito. Una medida ajena sirve como referencia solo cuando se solicita esa relación. Para el resto se descuentan cantidades atribuibles al mismo conjunto. No se computa un saldo personal a partir de la mera conservación de alimentos. La ingesta derivada se agrega por separado y conserva la proporción respecto del original. Una intención futura no autoriza una carga presente. Una negación sobre otra comida no anula por sí misma una ingesta independiente.
4. Las fechas y horas siguen bajo `consumptionTiming`, `shareCalendarText`, `mealTiming` y `batchIssue`. El control distingue la preparación de la fecha de consumo. Los porcentajes verificados no se convierten en días del mes. No se agregaron nuevos campos persistidos.
5. `reviewPortions`, `consistentShareNutrition` y la evidencia fotográfica cotejan las medidas declaradas con el destino de la propuesta, sus anotaciones y nutrientes. Se mantienen las tolerancias y fórmulas anteriores. Los campos desconocidos no se completan por inferencia. El Coach y el estimador con y sin foto comparten los controles. Una propuesta queda pendiente de confirmación. Una estimación injustificada se rechaza y se libera la reserva existente. La protección local de titularidad sigue resolviendo antes del proveedor y puede pedir que el usuario precise su propia ingesta.

## Comparación de proveedores

`aiCost.ts` y `scripts/coach-intelligence/ia2a1.mjs` distinguen modalidad declarada, adjuntos, envío efectivo y evidencia de uso. Normalizan MIME y diferencian un desglose ausente o parcial de uno aritméticamente imposible. Si un intento contradice la tarea, se excluyen ambos brazos de ese par en calidad. El historial económico conserva intentos, fallos, tiempos, tokens y montos válidos. La ausencia de desglose no demuestra que el proveedor haya procesado una imagen.

Se reforzó una expectativa anterior documentada antes de editarla. Un desglose de 101 tokens de texto frente a 100 de entrada se trataba como parcial. Es imposible para cualquier modalidad. Se conserva ese caso bajo la regla más estricta y se mantiene la versión previa junto a su medición privada. No se han reinterpretado las respuestas originales.

## Verificación

- Suite de 2.398 pruebas con PostgreSQL 17.11 y PostgREST 16.5 descartables. Se cotejaron los 2.385 títulos anteriores con su multiplicidad y se añadieron 13. La primera ejecución intermedia detectó dos fallos de alcance de negaciones y un timeout de onboarding. La repetición completa tras corregir el alcance pasó sin alterar tiempos ni controles.
- Pasaron TypeScript web y cuatro APIs, lint con 20 advertencias y cero errores, build web y móvil Lab, verificación INT.2 offline, 156 contratos y 231 verificaciones focalizadas. No se hicieron builds nativos ni ejecuciones remotas.
- Controles obligatorios bilingües con texto y PNG sintético en ambas rutas. 224/224, incluidas 80 propuestas válidas. Se conservaron y pasaron las 20 comprobaciones complementarias. Las regresiones históricas se midieron separadamente y no son evidencia prospectiva.
- Una muestra independiente se congeló antes de evaluar. Las 72 formulaciones corresponden a 36 escenarios bilingües por cuatro vías. En la versión anterior pasaron 218/288 comprobaciones. La primera exposición del cambio dio 266/288. Las repeticiones posteriores dieron 286/288. Dos controles del Coach esperaban una secuencia comercial completa pero la protección de privacidad contestó localmente. Continúan fuera del protocolo estricto. Se entregaron las 144 propuestas válidas y las 144 aclaraciones, sin aceptaciones ni consumos indebidos ni escrituras observadas en el corte final. Los resultados posteriores al diagnóstico son de regresión.
- El material sintético no demuestra exactitud nutricional externa, reconocimiento real de fotos, ni el rendimiento de un modelo de IA. Las relaciones anidadas o con varios referentes, correcciones cruzadas o unidades incompatibles pueden exigir precisión del usuario. No se infiere densidad ni composición a partir de una foto.

## Reproducción en Mac y Windows

Antes de sincronizar, comprobar el estado local, la rama y el upstream. Mientras no se publique, GitHub solo ofrece IA.2A.3B en el SHA indicado. En una copia aislada sobre ese commit, verificar el SHA-256 del parche consolidado privado y ejecutar `git apply --check` antes de aplicarlo. No combinarlo con el parche anterior. Si ya se parte del árbol previo, usar exclusivamente la variante incremental en la copia correspondiente. No descartar los cambios del otro equipo.

En macOS usar `shasum -a 256`. En Windows usar `Get-FileHash -Algorithm SHA256` y conservar los finales de línea. Node 24 y las dependencias fijadas por el lockfile permiten ejecutar `node --test tests/v1-ia2a3c2-allocation.test.mjs tests/v1-ia2a3c2-modality.test.mjs`. Para la suite completa usar una instalación local descartable mediante `COACH_TEST_POSTGRES_BIN`, `COACH_TEST_POSTGRES_TMP` y `SECURITY_TEST_POSTGREST_BIN`. Ejecutar `node --test --test-concurrency=3 "tests/*.test.mjs"`. En Windows, usar un entorno local equivalente o WSL para los scripts POSIX, con rutas propias y sin conexión a infraestructura compartida. Esta validación corresponde a macOS. El informe privado contiene comandos y huellas para la réplica de los bancos.

Revisión del responsable pendiente antes de cualquier publicación. IA.2B no se inició.
