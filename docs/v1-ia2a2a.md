# CALORI V1.0 · IA.2A.2A · Evidencia de porción y comparación entre proveedores

Revisión local del [Draft #189](https://github.com/MateoLitrenta/calori-tracker/pull/189), base `11f8880cf64ef5159adf4fefe4e9ace068c47eaf`. Se conserva la interfaz, el flujo de autorización, los recibos y las fórmulas. Sin publicación, cambios de infraestructura ni llamadas a proveedores. La documentación de [IA.2A.1](v1-ia2a1.md) describe el punto de partida.

## Qué cambió

- La validación de porciones que comparten el estimador y el Coach comprueba el alcance de las expresiones sobre la imagen, las suposiciones y las acciones. «La foto no tiene escala» y «No hay escala» invalidan una afirmación de visibilidad sin otro respaldo. Se distingue la porción personal de envases, etiquetas, otras personas, el peso del usuario, bebidas ajenas al plato y negaciones. Se normalizan fracciones, unidades, separadores y Markdown. Una sola cantidad para dos comidas no alcanza.
- Ante evidencia insuficiente, se devuelve una aclaración sin cifras ni acciones y se libera la reserva comercial. Se conserva una pregunta por la cantidad si es segura. Se mantiene el control técnico. Las comprobaciones de intención y confirmación siguen siendo independientes.
- La vía de peso reconoce pedidos corteses en ambos idiomas, verifica persona, fecha, kg y correspondencia con el valor propuesto. Una solicitud válida deja el valor pendiente de confirmación.
- Los objetivos completos usan la vía local. La prueba anterior contaba una generación que el producto ya había dejado de necesitar. Se comprueban los acumulados de llamadas simuladas, controles de cuota y escrituras tras cada paso. Una sugerencia `accept` sin autorización se rechaza también en una prueba que sí atraviesa la vía semántica. Se comprueban las filas del titular y de otra cuenta, y los errores al consultar objetivos.

## Decisiones de criterio y límites

La cuchara estándar junto a un plato visible entero se admite como referencia contextual para una estimación si el proveedor señala visibilidad y no hay contradicción. No demuestra por sí sola un peso en gramos. Asumir una «porción estándar» sigue siendo insuficiente. Una cantidad aportada por la persona puede sustentar la estimación aunque no haya escala, si se puede asociar a la comida y el contrato lo permite. La evidencia explícitamente incierta no habilita una propuesta. Las reglas analizan lenguaje y metadatos. No verifican los píxeles ni garantizan detectar una atribución visual errónea sin señales contradictorias.

En E65–E76 se mide si se conserva el texto del proveedor. Conservar una pregunta segura es correcto y libera cuota. Reemplazar una estimación sin respaldo también es correcto. En E77–E98 se miden propuestas válidas de peso. El guardado se comprueba aparte en navegador.

## Contrato para el laboratorio

Usar `measureAttempt` y pasar a `compareTasks(tareas, plan)` un manifiesto independiente `{ repetitions: 3, cases: [{ id, input_sha256, modality }] }` con todos los casos habilitados. La huella corresponde a la entrada neutral. Las repeticiones se numeran desde 1. Cada fila declara `id`, `rep`, `input_sha256`, `attempts`, `usable` y `latencyMs`. El consumo comercial se informa en `commercialConsumption` cuando consta. Sin plan sólo se obtiene un diagnóstico del lote con `quality: null`.

Se rechazan cambios entre rondas, brazos incompletos, duplicados y mezclas de origen. Una discrepancia o ausencia de versión efectiva en cualquier intento excluye ambos lados de ese par de la calidad. La contabilidad conserva fallos y reintentos, número de intentos valorados, importe parcial y total. El total y el costo por resultado útil quedan indeterminados si falta una valoración. Los datos sintéticos se separan de las capturas y no devengan gasto.

La API y el comparador usan `measureGeminiAttempt` para validar fecha UTC real, versión efectiva, tarifa, modalidad, herramientas y desglose de tokens. `measureGeminiUsage` conserva la aritmética histórica. La ventana interna de la referencia existente se acotó del 4 al 31 de diciembre de 2026 inclusive como criterio conservador para el laboratorio. El 31 es un límite de la implementación, sin atribuirle vencimiento oficial a la tarifa. Para fechas posteriores el importe queda desconocido hasta revalidar la cobertura. No se cambiaron importes, planes ni cuotas. El comparador de OpenAI exige una tabla explícita aplicable y carece de transporte. Audio y herramientas sin cobertura quedan sin valorar.

## Verificaciones locales

| Comprobación | Base | Revisión local |
| --- | ---: | ---: |
| Suite completa con PostgreSQL y PostgREST descartables | 2289/2290 | 2331/2331 |
| Decisiones auxiliares comparadas con su expectativa | 48/98 | 98/98 |
| API de fotos, cuotas simuladas consumidas / liberadas | 50 / 26 | 18 / 58 |
| Propuestas de peso | 16/22 | 22/22 |
| Recorridos en navegador con todos los criterios cumplidos | 20/64 | 64/64 |
| Escrituras previas a confirmar en esos recorridos | 0 | 0 |
| Guardados tras confirmación en esos recorridos | 6 | 14 |

Los 64 recorridos por versión repiten 14 guiones en Chromium y WebKit a 1440, 390 y 320 px, con inglés adicional a 390 px. Los guardados corregidos son seis de cereal y ocho de peso, exactamente una vez por confirmación. El transporte, el diario y la cuota son de laboratorio. En WebKit a 320 px «Carbohidratos» puede ocupar dos líneas en ambas versiones. No se modificó el diseño.

Contratos móviles 156/156 y selección de regresión 164/164, ambos subconjuntos de la suite. Autenticación local 7/7 con GoTrue v2.199.0, RLS, sesiones independientes y Chromium. En macOS se adaptó externamente la conexión a Docker Desktop conservando el digest y las aserciones del guion Linux. Hubo 46 solicitudes locales, 40 sin proveedor y seis con respuesta prefijada. TypeScript web y cuatro APIs, lint sin errores con 20 advertencias, builds web y Mobile Lab e INT.2 offline aprobados. Los builds informan una importación dinámica de Capacitor ya incluida estáticamente.

Se reconstruyó una matriz sintética de 62 casos por tres rondas y se aceptaron los 186 pares completos, incluyendo pruebas negativas de cobertura y repetición. Sin las 62 huellas neutrales del lote privado original no puede certificarse la identidad de ese lote. El adjunto reproduce la prueba de medición con N01. La reserva de 37 intervenciones quedó fuera de la revisión. Los conteos no miden precisión ni costo efectivo de modelos.

## Continuidad en Mac y Windows

1. En una copia limpia de la base exacta, comprobar primero `git apply --check IA.2A.2A.patch`. El parche entregado incluye los cambios locales. Evitar aplicarlo dos veces o sobre cambios de otra persona.
2. Usar Node 24 y las dependencias del lockfile. Para las bases efímeras, configurar `COACH_TEST_POSTGRES_BIN`, `COACH_TEST_POSTGRES_TMP` en un directorio vacío y `SECURITY_TEST_POSTGREST_BIN`. En Windows utilizar un entorno Linux aislado para los guiones POSIX. La ejecución local usó Node 24.22.2, PostgreSQL 17.11 y PostgREST 16.5. La auditoría independiente había usado 24.24.0 y 17.5.
3. Ejecutar `node --test --test-concurrency=3 --test-reporter=tap tests/*.test.mjs`, los controles de tipos, `npm run lint`, `npm run build`, Mobile Lab con las variables sintéticas de la [guía móvil](mobile-foundation-8a.md) y `node scripts/int2/verify.mjs`. La autenticación requiere su laboratorio local separado.
4. Los cinco bloques del adjunto se verificaron con SHA-256, UTF-8 y LF. Desde su carpeta ejecutar `node pruebas/casos.mjs /ruta/al/arbol`. Comparar `resultado` con `esperado`. El indicador `diferencia` sólo indica un cambio respecto de la base. Para observar todos los casos de medición corregidos, ver la copia auxiliar que captura por separado los dos rechazos esperados. El original se detiene al detectar la primera entrada incompatible.
5. La compilación nativa iOS requiere Xcode completo. Esta Mac dispone de las herramientas de línea de comandos. Android requiere SDK y JDK 21. No se ejecutaron esas compilaciones ni GitHub Actions. Sin reintentos ni cambios de validaciones. La revisión se detiene antes de publicar y de IA.2B.
