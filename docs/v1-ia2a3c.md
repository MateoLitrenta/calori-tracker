# CALORI V1.0 · IA.2A.3C · Consumo parcial y evidencia visual

Revisión local sobre [Draft #189](https://github.com/MateoLitrenta/calori-tracker/pull/189), base de trabajo `c7a199a3c6e0162a1e585cbfd45bc6f33148f75a`. Sin commit, publicación ni autorización de ensayos reales. El diseño, los cálculos nutricionales y los contratos comerciales se mantienen.

## Qué se corrigió

El control anterior comparaba una medida con la propuesta y buscaba ciertos modificadores pegados al número. Un determinante entre la fracción y la medida, o una fracción posterior, podía hacer pasar el total como consumo. La ruta de fecha podía además interpretar un porcentaje como día del mes.

- `mealPortions.ts` conserva posición, rol, alimento y dimensión de cada medida. `mealShare.ts` vincula la proporción con su base, distingue sobrantes y cantidad ingerida, considera correcciones y evita atribuir una porción sin medir al total compartido. Una división requiere reparto inequívoco y consumo personal. Las unidades se convierten dentro de su dimensión.
- La estimación y el Coach contrastan lo declarado con el destino de la propuesta, los supuestos y la respuesta. El texto público o una foto no pueden suplir la medida derivada ausente en el destino. El control se realiza antes de completar detalles desde el horario. Una aclaración permite precisar la cantidad sin renunciar a comprobar el turno de origen.
- `mealShareNutrition.ts` coteja energía y macros declarados para la porción o el total cuando se conoce la base. Reutiliza el criterio 4/4/9 y la tolerancia de la reestimación si hay tres macros. Los valores ausentes conservan su condición. Una discrepancia invalida la propuesta completa. La API solicita aclaración y libera la reserva comercial. No se transforma una respuesta nutricional del total en una supuesta respuesta correcta mediante un cambio de etiqueta.
- Se conserva la exigencia de confirmación. Los controles comerciales de reserva, límites, liquidación y permisos permanecen intactos. Una petición atendida por el proveedor puede tener costo técnico aunque se libere una reserva de usuario.

## Modalidad y contabilidad

Se distinguen `modality`, `inputEvidence.attachments`, `inputEvidence.sent` e `inputEvidence.usage`. La medición conserva clases y cantidades agregadas sin guardar contenido de solicitudes, adjuntos ni claves. Los datos nuevos se obtienen del cuerpo entregado al transporte, con atención al turno actual. En la comparación offline, proporcionar `request` y los metadatos de los adjuntos permite auditar el envío. Un sobre histórico sin esa traza mantiene la distinción entre desconocido y contradictorio.

Una contradicción en cualquier intento de cualquiera de los dos brazos excluye el par de calidad con el origen del desacuerdo. Se preservan intentos, fallos, tokens y costos verificables. Un desglose completo de entrada con solo texto o audio, o imagen explícitamente en cero, contradice la tarea visual. Un desglose ausente o parcial sin contradicción queda identificado en `visualUsage`. Que el par siga siendo elegible por falta de evidencia negativa no acredita procesamiento visual. Para afirmar calidad visual confirmada, exigir evidencia positiva por proveedor y tarea. Las mediciones sintéticas carecen de precio real.

## Validación y trazabilidad

En la base pasaron 2.362 pruebas. El corte local conserva todos sus títulos, incluidas repeticiones, y suma 23. Pasaron 2.385/2.385 con PostgreSQL 17.11 y PostgREST 16.5 descartables, Node 24.22.2. Pasaron TypeScript web y cuatro APIs, lint con las mismas 20 advertencias, build web, build móvil Lab, verificación INT.2 offline y los 156 contratos móviles locales. Sin trabajo nativo remoto.

| Medición simulada | Base | Primera medición del cambio | Repeticiones |
|---|---:|---:|---:|
| Muestra independiente en ambos idiomas | 27/40 | 35/40 | 37/40 y 40/40 |
| Contraprueba nueva sobre el segundo corte | 15/16 | 15/16 | 16/16 |
| Propuestas adversas dirigidas, banco local | 20/56 | 56/56 | 56/56 |
| Contrastes de modalidad | 3/8 | 8/8 | 8/8 |

En la primera muestra se observó un descuento simulado indebido por una parte individual desconocida. La segunda versión corrigió la base compartida y pidió tres precisiones innecesarias sobre referencias a una preparación y a un alimento mencionado. La contraprueba reveló una aclaración al interpretar un porcentaje descriptivo como una reducción adicional. El último corte admite referencias verificables y distingue proporción explicativa de nuevo consumo. Las muestras reveladas pasan a ser regresiones. Sus repeticiones no estiman la precisión futura.

Se verificaron los bancos previos de 144, 112, 48, 24 y 12. El evaluador histórico sin ajustar mantiene sus tres diferencias horarias conocidas (109/112), el ajustado pasa 112/112. Se mantienen 98 decisiones, 76 liquidaciones, 30 variaciones, 16 contrastes, 28 referencias visuales y 12 mínimos. Hay identidad reproducible de 186 pares sintéticos originales. El metadato de modelo efectivo faltante impide admitir esos pares históricos para calidad. La copia derivada con metadatos artificiales solo prueba el contrato. Los bancos privados y las 37 intervenciones reservadas quedan fuera del repositorio.

## Continuidad en Mac y Windows

El PR conserva su rama `codex/v1-ia2a1-provider-readiness` y su base `codex/v1-ia1-record-reliability`. La rama `codex/v1-ia2a3c` existe solo en la copia aislada, sin remoto. Un fetch del Draft no trae estos cambios. En una copia limpia de la base exacta, verificar SHA, estado y huella del parche antes de reproducirlo. Usar `git apply --check` con el parche local, sin modificar el checkout habitual. Mantener los datos de laboratorio privados.

Con Node 24 y dependencias del lockfile, ejecutar desde la copia de trabajo, en macOS o PowerShell, con las credenciales reales ausentes.

```sh
node --test tests/v1-ia2a3c-portions.test.mjs tests/v1-ia2a3c-nutrition.test.mjs tests/v1-ia2a3c-modality.test.mjs tests/v1-ia2a1-photo.test.mjs
node node_modules/typescript/bin/tsc -b --force
node node_modules/typescript/bin/tsc -p api/ai/tsconfig.json --noEmit
npm run lint
npm run build
git diff --check
```

Para la suite con persistencia, configurar los binarios locales descartables en `COACH_TEST_POSTGRES_BIN` y `SECURITY_TEST_POSTGREST_BIN`, y una ruta temporal exclusiva en `COACH_TEST_POSTGRES_TMP`. Ejecutar `node --test --test-concurrency=3 "tests/*.test.mjs"`. No apuntar a infraestructura compartida. La comprobación aquí documentada se hizo en macOS.

## Límite de alcance

El lenguaje espontáneo admite relaciones y recipientes no enumerables. Las pruebas usan transportes simulados. Sin una referencia independiente de composición, una propuesta nutricional internamente coherente puede tener densidad incorrecta. Queda pendiente evaluar la conducta del modelo real y la percepción de fotos con una autorización independiente y una muestra nueva. Sin inicio de IA.2B.
