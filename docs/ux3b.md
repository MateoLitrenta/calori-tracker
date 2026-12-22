# UX.3A.2 y UX.3B · Interpretación de Datos

Base [Draft #182](https://github.com/MateoLitrenta/calori-tracker/pull/182), rama `codex/ux3a-history-navigation`, SHA `8212bfc84b190e175fa88ca0bd9caf213ef638ed`. Candidato `codex/ux3b-energy-insights`. La exclusión de despliegues Git forma parte del primer commit. Ambos workflows de laboratorio incluyen esta base apilada. La Preview privada sigue en #182. Sin SQL, cambios comerciales, IA ni instalación móvil.

## Lente

La caja absoluta del canvas transparente seguía midiendo 390 px dentro de un host que había pasado de 358 a 288 px. Su origen conservaba además un píxel de borde. El motor escribe el tamaño al dibujar, mientras que la lente inactiva devuelve una vista nula. El observador omitía los movimientos de los selectores comunes. Ver [implementación](../src/vendor/liquid-glass/README.md). El canvas sale del flujo desplazable al volver a CSS y reaparece una vez pintada la caja fresca. El mismo observador actualiza la geometría incluso con el puntero sostenido. Los gráficos conservan su scroll independiente.

## Auditoría energética

- [UX.3A](ux3a.md) resuelve fechas civiles, titular, selección y gráficos. Se conserva su navegación. La referencia del cursor sigue separada del reloj local y del corte de cada intervalo. El enlace a la semana anterior admite toda esa semana aunque la comparación sea parcial.
- `dailyEnergy`, `completeIntake`, `aggregateEnergy`, `createWeightResolver`, `profileOn`, `targetsOn` e `isSupportedTarget` siguen siendo las fuentes de NUT.2. No se cambian TMB, pasos incluidos, ejercicios efectivos, gasto diario, ajuste por modo ni validaciones. Consumo, gasto comparable y balance usan idénticos días con comida y actividad calculable. La métrica de gasto amplio conserva la actividad sin alimentación. El redondeo propio de NUT.2 se conserva. La interpretación y los deltas usan los totales diarios previos al redondeo visual.
- `getBalanceTone` permanece en Inicio. En Datos el signo y la etiqueta de magnitud describen consumo menos gasto. La evaluación contextual independiente corresponde a la distancia al objetivo. Mantiene las barras originales. Los valores de resumen, barra y detalle usan la evaluación de su propio intervalo y textos localizados.
- El historial se valida en db.ts y viene de más reciente a más antiguo. Para cada día se exige estado ready. Una meta manual debe existir al corte y superar NUT.2. Cero, datos inválidos, perfiles fuera del alcance admitido o historial no confirmado dejan la evaluación neutral. Una revisión posterior nunca impone su nueva meta a un día anterior.
- El RPC de NUT.2 lee currentProfile del perfil vivo. Por prudencia, para metas automáticas anteriores a hoy se exige una revisión posterior con priorProfile que permita rebobinar edad, altura, sexo, peso y modo. Un priorGoal aislado no alcanza. Las mediciones de peso posteriores quedan excluidas por el resolver. Esta decisión puede dejar histórica neutral incluso una meta auténtica de un perfil sin cambios. No se reconstruyen perfiles ausentes. El gasto sigue siendo la estimación histórica previa de CALORI.
- `useAppStore` expone solo fechas de intenciones no liquidadas y un indicador de reinicio. Se vacían al cambiar de titular. Se combinan con el estado de los borradores de hábitos por intervalo. Las consultas solo leen el último snapshot confirmado y no liquidan escrituras, cuotas ni reservas. Un tramo pendiente o en conflicto bloquea la comparación. La detección cubre operaciones conocidas en esta sesión.

## Política visual provisional

En `src/utils/energyInsight.ts`, insightPolicy concentra todos los umbrales. Para los mismos días válidos se calcula diferencia diaria media = (Σ consumo − Σ metas) / días. Porcentaje = 100 × |Σ consumo − Σ metas| / Σ metas. No hay porcentaje si falta la meta de un día comparable. El detalle muestra también cuántos días estuvieron dentro del 5%. Son criterios de presentación para evaluar en laboratorio, sin interpretación clínica.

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

El verde incluye el 5%, el naranja llega hasta el 10% inclusive y el rojo supera el 10%. La neutralidad tiene prioridad en estos casos.

- Falta comida o hay calorías desconocidas, actividad no calculable, metas incompletas o sincronización pendiente. Cero explícito participa en los valores. Las filas técnicas vacías y los días futuros no generan registros.
- Menos de la mitad de los días transcurridos son comparables, hay comida de hoy aún en curso o algún día tiene consumo de hasta la mitad de la meta, usando el gasto si falta meta. Una única comida suficiente no bloquea por sí sola. Es una advertencia de posible información parcial, sin imputación. Para 19 comidas en 19 de 22 días, 610 − 2117 = −1507 en neutral.
- Hay desviaciones diarias de más del 10% en ambas direcciones. Para variaciones menores se distingue explícitamente el promedio de la regularidad. Antes de publicar conviene revisar las dos heurísticas del 50%, la sensibilidad a un día bajo, la reserva sobre el día abierto y la compensación de extremos.

## Comparaciones

Se recorta al mismo día semanal, mensual o mes y día anual para el tramo en curso. Se ajusta al último día válido del mes de destino y se avisa. Los períodos cerrados conservan sus calendarios completos. La tabla recoge los promedios propios y su diferencia matemática sin asignar mérito al signo. Se exigen dos días comparables por lado salvo en el primer día transcurrido, donde se permite uno contra uno. Se indican cobertura, falta de muestra y días en curso. No se completan huecos con ceros.

## Evidencia y continuidad

1. Verificar el HEAD remoto y usar un worktree aislado con Node 24 y npm ci. Para reproducir las cuentas a mano, el perfil de referencia tiene 80 kg, 180 cm, 30 años y sexo masculino. El basal de 1780 más 200 de pasos y 520 de ejercicio da 2500. Ejecutar `node --test tests/energy-insight.test.mjs tests/chart*.test.mjs tests/ux-stage1-week-policy.test.mjs`. Las 54 pruebas nuevas registran resultados esperados independientes, límites, pesos, fechas, datos discontinuos y neutralidad. Las regresiones de comparación anteriores se actualizaron porque usaban meses completos contra meses parciales.
2. Ejecutar la suite de [INT.1](int1.md) en UTC con PostgreSQL 17 y PostgREST descartables. Pasaron 1778 pruebas, TypeScript web y cuatro API, lint con 20 advertencias heredadas, build web, verificador INT.2 y [build móvil sintético](mobile-foundation-8a.md). Verificar los cinco jobs en el SHA definitivo del Draft. No instalar en Betas.
3. El laboratorio privado sustituye identidad, almacenamiento y planes por fixtures. Las capturas, informes y ejecutor permanecen fuera del repositorio. Chrome y WebKit locales, diez tamaños solicitados más horizontal y 683 × 384 como equivalente de 1366 × 768 al 200%, español claro e inglés oscuro. La matriz con movimiento reducido se complementa con pruebas de lente activa. No reemplaza hardware, zoom nativo ni lector de pantalla. En 320 px, el gráfico anual viajó de 0 a 410 px y volvió al origen. En ambos motores, tras el cambio principal de 390 a 320 el exceso pasó a 0. El efecto sostenido se remidió de 430 a 320 px.
4. Para volver a la referencia, abrir el worktree de #182. No existe una migración que revertir. Confirmar visualmente las decisiones provisionales antes de cualquier publicación. No avanzar con UX.3C.
