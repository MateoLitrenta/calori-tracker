# UX.3A · Navegación histórica de Datos

La rama `codex/ux3a-history-navigation` parte del [Draft #181](https://github.com/MateoLitrenta/calori-tracker/pull/181), `codex/ux2d-habits` en `091d9b2235545d08a139a700199bec703d407790`. Se excluyó la rama nueva en `vercel.json` antes de publicarla. Los dos workflows de laboratorio reconocen la base apilada. No hay migración, cambios de producto comercial ni actualización de la Preview.

## Auditoría

- El proveedor de estado obtiene los registros propios mediante la instantánea existente de `db.ts`. `ChartsView` conservaba la escala y una barra por titular en la sesión. El encabezado solo mostraba un rango. El lunes sin altas se renderizaban tarjetas vacías aun con actividad el domingo.
- `buildChartStats` usaba el mismo día para elegir el intervalo, excluir el futuro, resolver la racha y consultar objetivos. Reemplazar ese día por el cursor habría truncado la semana elegida. Los grupos de macros y el detalle ya tenían en cuenta el futuro real. `chartPresentation` ya formateaba rangos de dos años en ambos idiomas.
- Se conservan el selector segmentado, las tarjetas, el cálculo diario de Inicio, las reglas de cobertura, las escalas y el desplazamiento anual. `HomeDatePicker` recibe opciones de historial solo desde Datos. El cierre por fondo es optativo en `EntryFormShell`. Inicio conserva sus límites y su presentación.

## Decisiones de navegación

La referencia por titular es transitoria. Volver a Datos conserva la selección. Una recarga completa o un cambio de titular la reinician. Hoy sigue el reloj civil local, con actualización a medianoche y al recuperar foco o visibilidad. Un día consultado explícitamente en el pasado permanece fijo. Las flechas cambian siete días, un mes o doce meses. Un día inexistente se ajusta al último válido y todo avance se limita a hoy. El límite inferior es enero del año más antiguo con actividad cargada o enero del año anterior si este es más antiguo. No hay filtro por plan.

`ChartNavigator` ofrece calendario, doce meses y páginas de doce años. El subrayado marca el presente. El naranja marca la selección y la semana se resalta. Las flechas dentro del gráfico anual conservan el año. El cambio de intervalo invalida detalles y renueva el desplazamiento y el gráfico de macros. Las vistas de energía y macros mantienen selecciones independientes.

Una semana vacía con actividad la semana previa ofrece un salto voluntario. Si hay una brecha mayor se indica la última fecha. Un titular nuevo puede ir a Inicio. Cuando solo hay agua o peso, el dato disponible va primero. El indicador de Hábitos observa los borradores del intervalo sin enviarlos. La carga y el error de la instantánea se mantienen a cargo de la aplicación. Una revisión de metas no disponible omite la meta. La navegación no lee de la red ni escribe en el perfil, no invoca IA y no modifica las ventanas del Coach.

## Criterios y referencia

- Intervalo civil completo de lunes a domingo, mes calendario o año. Corte en el menor entre fin y hoy. Último registro efectivo y última medición se calculan aparte. La comparación usa el intervalo calendario anterior y exige dos días comparables por tramo. No se implementaron comparaciones equivalentes.
- Los tres KPI utilizan los mismos días válidos con comidas. El gasto amplio admite actividad sin comidas. Si la actividad es inválida, el total incompleto se presenta sin valor. Se mantienen el cálculo y el tratamiento de pasos incluidos de Inicio. Los pesos se resuelven hasta cada día con el perfil histórico disponible y los objetivos al corte. Sin revisiones antiguas solo está disponible la base de perfil que admite el modelo existente.
- Una comida o entrenamiento con cero explícito cuenta. Un contador en cero sin otros datos no se distingue de una fila inicial en el esquema actual. Se omiten esas filas. Una medición no acredita una variación. El agua promedia los días con cantidad positiva. Los nutrientes conservan su cobertura propia.
- En la prueba de referencia, perfil masculino de 30 años, 180 cm y 80 kg, el basal es 1780. Con 70 y 72 kg los días 14 y 20 de diciembre, 2000 y 2100 kcal y sin actividad, se esperan 2050 consumidas, 1690 de gasto y +360 de balance. La medición posterior de 92 kg y la meta posterior de 85 kg quedan fuera. El objetivo al cierre es 68 kg. Contra el tramo previo los deltas son +250, −90 y +340 kcal/día.
- `tests/chart-navigation.test.mjs` contrasta promedios, cobertura y totales independientes en 0, 1, 7, 30, 60, 90, 365, 400 y 810 días. Incluye Buenos Aires, Nueva York y Kiritimati. `tests/charts-view.test.mjs` prueba mensajes, referencias y presentación. `tests/habit-draft.test.mjs` verifica que leer no liquide borradores.

## Continuidad en macOS y Windows

1. Comprobar `git status -sb`, `git branch -vv`, `git worktree list` y `git fetch origin`. Verificar el SHA del Draft en GitHub y su padre #181. Para revisar sin alterar otras ramas usar `git worktree add --detach ../calori-ux3a origin/codex/ux3a-history-navigation`. Usar Node 24 y `npm ci` en el árbol aislado. No transferir sesiones, claves ni archivos de entorno.
2. Ejecutar `node --test tests/chart-navigation.test.mjs tests/chart-stats.test.mjs tests/charts-view.test.mjs tests/habit-draft.test.mjs`. Para todas las regresiones seguir [INT.1](int1.md) con PostgreSQL 17 y PostgREST descartables. En Mac usar `TZ=UTC node --test tests/*.test.mjs`. En PowerShell asignar `$env:TZ='UTC'` y ejecutar `node --test (Get-ChildItem tests/*.test.mjs).FullName`. Revisar cada tsconfig de API, `npm run lint`, `npm run build`, `node scripts/int2/verify.mjs` y el [build móvil de laboratorio](mobile-foundation-8a.md).
3. Probar lunes vacío, salto al domingo previo, 10 de noviembre → Mes → Año → Semana, pestaña Inicio y regreso, calendario con teclado y Hoy. Revisar semanas entre años, febrero bisiesto, selección de barras, scroll anual y cambio de titular. Comprobar que el tráfico y los registros permanezcan intactos.
4. La matriz privada cubre Chrome y WebKit, español claro e inglés oscuro en diez tamaños más 740 × 360 y 683 × 384. Esta última representa el espacio CSS de 1366 × 768 al 200 %. Áreas seguras simuladas y movimiento reducido. No acredita lectores de pantalla físicos, zoom nativo, Windows real ni Betas instaladas. Los perfiles sintéticos y capturas quedan fuera de Git.
5. Para volver a la base basta abrir el árbol de #181. La instalación o actualización de Preview requiere autorización independiente. No avanzar a UX.3B.
