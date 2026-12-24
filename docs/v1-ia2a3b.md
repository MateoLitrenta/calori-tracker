# CALORI V1.0 · IA.2A.3B · Consolidación de porciones

[Draft #189](https://github.com/MateoLitrenta/calori-tracker/pull/189) · Rama de publicación `codex/v1-ia2a1-provider-readiness` · Base del PR `codex/v1-ia1-record-reliability`.

El cambio acumulado parte de `11f8880cf64ef5159adf4fefe4e9ace068c47eaf`. Los informes de [IA.2A.2A](v1-ia2a2a.md) e [IA.2A.3A](v1-ia2a3a.md) describen los cortes locales previos. La exclusión en `vercel.json` y los workflows siguen intactos. Los datos de prueba, respuestas de referencia y evaluadores privados quedan fuera del repositorio. Las 37 intervenciones reservadas siguen sin abrir.

## Decisiones de implementación

- Las medidas se vinculan a la persona, el evento, el alimento y la unidad. El análisis distingue preparación, recipiente, servicio y consumo. Reconoce cantidades por pieza, abreviaturas, sujetos compartidos entre verbos y referencias a un antecedente único. Si varias cantidades compiten sin evidencia que las distinga, pide aclaración. No convierte piezas o tazas a gramos.
- La comprobación de medidas alcanza la descripción, el detalle, los supuestos y el texto mostrado. Los controles de fotografía de IA.2A.3A permanecen activos. Un nombre de alimento líquido evita que el volumen solo se interprete como hidratación.
- Las fechas y horas de preparación se separan de las de la ingesta tanto en la propuesta como en la revisión local. Los horarios incompatibles con una única acción requieren aclaración. Se conserva la lectura de mediodía en español e inglés y de la media hora explícita en español.
- Mencionar otra ración solo permite continuar en el caso delimitado de un pedido de registro propio con evidencia independiente de ambas cantidades. Se mantiene el bloqueo de consultas a otra cuenta. El servidor exige correspondencia con la cantidad propia. Preparar una propuesta nunca confirma una escritura.
- Se conserva la liquidación de IA.2A.2A. Una entrega aprovechable consume una reserva, una aclaración por falta o incompatibilidad de evidencia la libera y un rechazo previo a reservar no liquida.

## Comparación con IA.2A.3A

Cada fila compara la misma muestra en ambos cortes. Las respuestas del proveedor fueron simuladas y las fotos fueron marcadores sintéticos. Los resultados verifican las decisiones ante una propuesta recibida. La precisión de visión y de nutrición de un proveedor real sigue sin medirse.

| Muestra | IA.2A.3A | Primera lectura en IA.2A.3B | Repetición final |
| --- | ---: | ---: | ---: |
| 144 conocidos | 143 | 144 | 144 |
| 112 conocidos, regla original | 102 | 109 | 109 |
| Mismos 112, regla horaria corregida | 104 | 112 | 112 |
| 48 nuevos | 37 | 40 | 48 |
| 24 nuevos | 17 | 18 | 24 |
| 12 nuevos | 9 | 9 | 12 |

Los 144 tuvieron una primera medición independiente de 122 antes de la repetición dirigida de 143 en IA.2A.3A. En los 112 se reprodujo el resultado anterior sin cambios. De las diez discrepancias, siete fueron aclaraciones innecesarias, incluidas cuatro regresiones. Otra derivó del bloqueo de una mención a un tercero. Dos se debieron a que el evaluador tomaba la hora del proveedor como referencia incluso ante un horario explícito. Al recuperar una propuesta antes descartada, la misma limitación afectó una tercera nota. La revisión privada de la regla temporal mantiene idénticas las observaciones y solo varía la comprobación de la hora. En la medición final se consumieron 56 reservas simuladas y se liberaron 56.

Las tres muestras adicionales se congelaron por separado antes de probar sucesivas versiones del candidato. La primera detectó un horario de preparación aceptado con consumo y una regresión en un plato compuesto. La segunda detectó una cantidad servida aceptada como propia con consumo. En la tercera se rechazaron tres porciones válidas con liberación. Se preservan esas observaciones. Tras conocerlas, cada muestra pasó a ser una regresión de desarrollo. El candidato final no cuenta con otra medición ciega. No sumar filas ni extrapolar una precisión poblacional.

En las repeticiones finales, con el criterio horario revisado, no se detectaron estimaciones injustificadas, cantidades incorrectas aceptadas, descuentos improcedentes ni escrituras sin confirmar. Permanece el riesgo de que expresiones desconocidas, porciones ambiguas o platos fuera del vocabulario controlado necesiten aclaración. El alcance excluye cambios en interfaz, precios, cuotas, permisos comerciales, nutrición y esquemas remotos.

## Controles

- Suite completa con PostgreSQL y PostgREST descartables. Se conservaron las 2.351 pruebas y se agregaron 11. Se verifican por separado los contratos móviles, los tipos web y de las cuatro APIs, lint, build web, build de laboratorio móvil y aislamiento INT.2.
- Las 98 decisiones originales incluyen 76 liquidaciones simuladas, 18 consumidas y 58 liberadas, más 22 controles de peso. También se revisaron 30 variantes, 16 contrastes de titularidad, 28 referencias visuales y 12 controles de escala adicionales.
- Identidad verificada de 62 entradas, tres repeticiones y 186 pares históricos. De los pares, 168 son texto y 18 imagen. Los 372 sobres originales no identifican suficientemente el modelo efectivo en ambos lados de cada par. El comparador excluye esos 186 pares de calidad y admite 186 pares de la copia derivada exclusivamente sintética. Se comprobaron 19 contrastes de identidad y protocolo.
- Ocho ensayos locales con reloj controlado y un control de cobertura parcial verifican el corte de vigencia al pasar de diciembre de 2026 a enero de 2027. Una tarifa fuera de vigencia deja el costo desconocido. Para usar estos datos con proveedores reales se requiere verificar el modelo efectivo, la cobertura de tokens y la vigencia de la tarifa. El consumo externo de esta intervención fue cero.

## Continuidad en Mac y Windows

1. Revisar `git status -sb`, `git worktree list`, `git branch -vv` y `git fetch origin`. Comprobar el HEAD del Draft #189, el padre del consolidado y su base. Conservar diferencias locales en un árbol separado.
2. En Mac la rama de trabajo local es `codex/v1-ia2a2a`. Para inspeccionar el candidato en Windows o en una segunda copia, usar `git worktree add --detach ../calori-ia2a3b origin/codex/v1-ia2a1-provider-readiness` sobre la referencia verificada. No reaplicar los parches anteriores. Usar LF al reproducir huellas.
3. Con Node 24 y dependencias del lockfile, ejecutar `node --test tests/v1-ia2a1-photo.test.mjs tests/v1-ia2a3a-portions.test.mjs tests/v1-ia2a3a-visual.test.mjs tests/v1-ia2a3b-events.test.mjs`. Para la suite completa, configurar `COACH_TEST_POSTGRES_BIN`, `COACH_TEST_POSTGRES_TMP` y `SECURITY_TEST_POSTGREST_BIN` solo con recursos locales descartables y ejecutar `node --test --test-concurrency=3 "tests/*.test.mjs"`. El ensayo de autenticación requiere GoTrue local y navegador. En macOS se usa una copia temporal adaptada a la red de Docker Desktop. Las aserciones del guion de Linux permanecen intactas.
4. Consultar las ejecuciones asociadas al SHA exacto en GitHub. La base del Draft queda fuera de los filtros automáticos de este workflow. La autorización manual cubre una ejecución del laboratorio móvil. No repetirla, hacer merge, desplegar ni reanudar IA real por este documento.
