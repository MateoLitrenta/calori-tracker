# UX.3A.2 y UX.3B · Interpretación de Datos

Base [Draft #182](https://github.com/MateoLitrenta/calori-tracker/pull/182), rama `codex/ux3a-history-navigation`, SHA `8212bfc84b190e175fa88ca0bd9caf213ef638ed`. Candidato `codex/ux3b-energy-insights`. La exclusión de despliegues Git forma parte del primer commit. Ambos workflows de laboratorio incluyen esta base apilada. La Preview privada sigue en #182. Sin SQL, cambios comerciales, IA ni instalación móvil.

## Lente

La caja absoluta del canvas transparente seguía midiendo 390 px dentro de un host que había pasado de 358 a 288 px. Su origen conservaba además un píxel de borde. El motor escribe el tamaño al dibujar, mientras que la lente inactiva devuelve una vista nula. El observador omitía los movimientos de los selectores comunes. Ver [implementación](../src/vendor/liquid-glass/README.md). El canvas sale del flujo desplazable al volver a CSS y reaparece una vez pintada la caja fresca. El mismo observador actualiza la geometría incluso con el puntero sostenido. Los gráficos conservan su scroll independiente.

## Auditoría energética

- [UX.3A](ux3a.md) resuelve fechas civiles, titular, selección y gráficos. Se conserva su navegación. La referencia del cursor sigue separada del reloj local y del corte de cada intervalo. El enlace a la semana anterior admite toda esa semana aunque la comparación sea parcial.
- `dailyEnergy`, `completeIntake`, `aggregateEnergy`, `createWeightResolver`, `profileOn`, `targetsOn` e `isSupportedTarget` siguen siendo las fuentes de NUT.2. No se cambian TMB, pasos incluidos, ejercicios efectivos, gasto diario, ajuste por modo ni validaciones. Consumo, gasto comparable y balance usan idénticos días con comida y actividad calculable. La métrica de gasto amplio conserva la actividad sin alimentación. El redondeo propio de NUT.2 se conserva. La interpretación y los deltas usan los totales diarios previos al redondeo visual.
- `getBalanceTone` permanece en Inicio. En Datos el signo y la etiqueta de magnitud describen consumo menos gasto. La evaluación contextual independiente corresponde a la distancia al objetivo. Mantiene las barras originales. Los valores de resumen, barra y detalle usan la evaluación de su propio intervalo y textos localizados.
- El historial se valida en db.ts y viene de más reciente a más antiguo. Para cada día se exige estado ready. Una meta manual debe existir al corte y superar NUT.2. Una meta cero o inválida, un perfil fuera del alcance admitido o historial sin confirmar impiden evaluar esa fecha. Una revisión posterior nunca impone su nueva meta a un día anterior.
- El RPC de NUT.2 lee currentProfile del perfil vivo. Por prudencia, para metas automáticas anteriores a hoy se exige una revisión posterior con priorProfile que permita rebobinar edad, altura, sexo, peso y modo. Un priorGoal aislado no alcanza. Las mediciones de peso posteriores quedan excluidas por el resolver. Esta decisión puede dejar histórica neutral incluso una meta auténtica de un perfil sin cambios. No se reconstruyen perfiles ausentes. El gasto sigue siendo la estimación histórica previa de CALORI.
- `useAppStore` expone solo fechas de intenciones no liquidadas y un indicador de reinicio. Se vacían al cambiar de titular. Se combinan con el estado de los borradores de hábitos por intervalo. Las consultas solo leen el último snapshot confirmado y no liquidan escrituras, cuotas ni reservas. Un tramo pendiente o en conflicto bloquea la comparación. La detección cubre operaciones conocidas en esta sesión.

## Política visual provisional

En `src/utils/energyInsight.ts`, insightPolicy concentra todos los umbrales. Para los mismos días válidos se calcula diferencia diaria media = (Σ consumo − Σ metas) / días. Porcentaje = 100 × |Σ consumo − Σ metas| / Σ metas. Sin días emparejados el porcentaje es nulo. El detalle muestra también cuántos días estuvieron dentro del 5%. Son criterios de presentación para evaluar en laboratorio, sin interpretación clínica.

| Escenario con gasto 2500 kcal | Consumo | Meta | Balance | Estado |
|---|---:|---:|---:|---|
| Pérdida | 2100 | 2100 | −400 | Verde |
| Pérdida con diferencia considerable | 1550 | 2100 | −950 | Rojo |
| Mantenimiento | 2500 | 2500 | 0 | Verde |
| Aumento | 2800 | 2800 | +300 | Verde |
| Aumento con déficit | 2150 | 2800 | −350 | Rojo |
| Manual | 2200 | 2200 | −300 | Verde |
| Manual al 5% | 2100 | 2000 | −400 | Verde |
| Manual al 5,0005% | 2100,01 | 2000 | −399,99 | Naranja |
| Manual al 10% | 2200 | 2000 | −300 | Naranja |
| Manual al 10,0005% | 2200,01 | 2000 | −299,99 | Rojo |
| Sin meta histórica verificable | 2100 | — | −400 | Neutral |
| Una comida y consumo muy bajo | 610 | 2100 | −1890 | Neutral |

### UX.3B.1 · Qué entra en cada cálculo

En `e41051b` una comida de hoy, una meta ausente, un consumo muy bajo, una jornada desconocida o un borrador podían invalidar todo el intervalo. Se usaba una sola muestra para dos preguntas distintas. Ahora resumen, barras y detalle aplican el mismo corte por intervalo. No se escribe ni se fuerza la sincronización al leer.

| Indicador | Numerador y base |
|---|---|
| Comidas | Fechas con comidas / días calendario transcurridos, incluido hoy. Una comida sin calorías conocidas cuenta como registro. |
| Balance, consumo y gasto comparable | Medias de los mismos días calculables con comida, incluido hoy. Mantienen el último dato disponible y el aviso de sincronización. |
| Color de la cifra | Proximidad media a la meta de cada fecha. Días cerrados confirmados, calculables y con meta verificada / **todos** los días cerrados del intervalo. El signo de la cifra sigue describiendo el balance. |
| Regularidad | Número de días evaluados dentro del 5 %. El desplegable desglosa los motivos de exclusión, las dos medias emparejadas y el desvío. |

1. El reloj civil local recorta los días futuros y deja hoy fuera de ambos términos de la cobertura del color. Al cambiar de fecha o volver a la pestaña se recalcula. Si el período ya terminó se toma completo. Sin pares, solo hoy o menos del 50 % de días cerrados evaluables, neutral. Exactamente 50 % habilita la evaluación.
2. Para cada día cerrado se descuenta del numerador, en orden, cualquier pendiente local (incluido conflicto, reinicio global o borrador), falta de comidas, calorías desconocidas, actividad no calculable o meta no verificable. No se completan huecos, no se usan datos futuros para imputar objetivos ni se quita el día del denominador. Las comparaciones de tramos siguen bloqueadas mientras hay cambios pendientes.
3. Todo consumo conocido, incluido cero, participa en las sumas si reúne esos requisitos. Un único consumo bajo puede empeorar el resultado. Como cautela provisional ante registros posiblemente parciales, si al menos la mitad de los días evaluados aportan a lo sumo la mitad de su meta se muestran las cifras sin calificar el período. Se aplica al conjunto para no vetar meses por una sola observación. La frecuencia de comidas por sí sola no decide el color. Una ingesta baja puede ser real. El criterio no demuestra que falten comidas.
4. Si hay desvíos superiores al 10 % en ambas direcciones, neutral por extremos compensados. En otro caso, sobre el desvío absoluto sin redondear, verde hasta 5 %, naranja por encima de 5 % hasta 10 % inclusive y rojo por encima de 10 %. El promedio pondera las fechas por su meta. No mide éxito médico. Una muestra al 50 % puede seguir sesgada si se omiten fechas de forma sistemática.

### Reproducción aritmética

Con gasto 2500 y meta 2800, al 21 de diciembre, 20/21 con comidas hasta ayer y 21/21 con comidas hasta hoy dan +300 verde con 20/20 cerrados. Si hoy se anotaron solo 400 kcal, (20 × 2800 + 400) / 21 − 2500 ≈ +186. El color sigue verde por los 20 anteriores. Si faltan calorías en uno de 21 días cerrados, 20/21 permiten evaluar. Para 9, 10 y 11 de 20 se obtiene 45 %, 50 % y 55 %. Con meta 2000, seis consumos de 2000 y un cero dan un desvío de 14,29 % y rojo. Para 19 días de una comida de 610 con gasto 2117 el balance es −1507 y el tono neutro. Ver también las semanas completas, febrero y año bisiestos en las regresiones.

## Comparaciones

Se recorta al mismo día semanal, mensual o mes y día anual para el tramo en curso. Se ajusta al último día válido del mes de destino y se avisa. Los períodos cerrados conservan sus calendarios completos. La tabla recoge los promedios propios y su diferencia matemática sin asignar mérito al signo. Se exigen dos días comparables por lado salvo en el primer día transcurrido, donde se permite uno contra uno. Se indican cobertura, falta de muestra y días en curso. No se completan huecos con ceros.

## Evidencia y continuidad

1. Verificar el HEAD remoto y usar un worktree aislado con Node 24 y npm ci. Para reproducir las cuentas a mano, el perfil de referencia tiene 80 kg, 180 cm, 30 años y sexo masculino. El basal de 1780 más 200 de pasos y 520 de ejercicio da 2500. Ejecutar `node --test tests/energy-insight.test.mjs tests/chart*.test.mjs tests/ux-stage1-week-policy.test.mjs`. Las 65 pruebas de interpretación registran resultados esperados independientes, límites, pesos, fechas, datos discontinuos y neutralidad. Las regresiones de comparación anteriores se actualizaron porque usaban meses completos contra meses parciales.
2. Ejecutar la suite de [INT.1](int1.md) en UTC con PostgreSQL 17 y PostgREST descartables. Pasaron 1789 pruebas en UX.3B.1, TypeScript web y cuatro API, lint con 20 advertencias heredadas, build web, verificador INT.2 y [build móvil sintético](mobile-foundation-8a.md). Verificar los cinco jobs en el SHA definitivo del Draft. No instalar en Betas.
3. El laboratorio privado sustituye identidad, almacenamiento y planes por fixtures. Las capturas, informes y ejecutor permanecen fuera del repositorio. Chrome y WebKit locales, diez tamaños solicitados más horizontal y 683 × 384 como equivalente de 1366 × 768 al 200%, español claro e inglés oscuro. La matriz con movimiento reducido se complementa con pruebas de lente activa. No reemplaza hardware, zoom nativo ni lector de pantalla. En 320 px, el gráfico anual viajó de 0 a 410 px y volvió al origen. En ambos motores, tras el cambio principal de 390 a 320 el exceso pasó a 0. El efecto sostenido se remidió de 430 a 320 px.
4. Para comparar con la versión anterior de #183, usar un worktree aislado en `e41051b`. La referencia instalada es #182. No existe una migración que revertir. Confirmar visualmente las decisiones provisionales antes de cualquier publicación. No avanzar con UX.3C.
