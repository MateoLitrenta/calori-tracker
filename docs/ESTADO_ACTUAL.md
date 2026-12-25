# Estado actual de Calori

## V1.0 · IA.2A.3C.2 · Candidato local para revisión

[Diseño técnico, resultados y continuidad Mac y Windows](v1-ia2a3c2.md). Copia aislada sobre el candidato de IA.2A.3C y el Draft #189 en `c7a199a3c6e0162a1e585cbfd45bc6f33148f75a`. Atribución de porciones, conservación de cuotas y control de contradicciones del comparador. Pasaron 2.398 pruebas locales. Muestra independiente de 72 mensajes por cuatro vías, 266/288 en la primera evaluación y 286/288 en la repetición. Dos denegaciones preventivas locales quedan fuera del protocolo comercial simulado. Sin commit, publicación, IA real ni cambios remotos. Las 37 intervenciones reservadas siguen intactas.

## V1.0 · IA.2A.3C · Revisión local previa

[Informe técnico, validación y continuidad Mac y Windows](v1-ia2a3c.md). Copia aislada sobre el Draft #189 en `c7a199a3c6e0162a1e585cbfd45bc6f33148f75a`. Porciones parciales y trazabilidad de la modalidad visual. Suite local 2.385/2.385. Primeras mediciones independientes 35/40 y 15/16. Repeticiones finales 40/40 y 16/16. El candidato sigue local sin commit ni publicación. Reserva de 37 intacta, sin IA real ni cambios remotos.

## V1.0 · IA.2A.3B · Consolidación para el Draft #189

[Informe técnico y continuidad Mac y Windows](v1-ia2a3b.md). El consolidado reúne IA.2A.2A, IA.2A.3A e IA.2A.3B sobre `11f8880cf64ef5159adf4fefe4e9ace068c47eaf`. Para sincronizar, verificar el SHA del [Draft #189](https://github.com/MateoLitrenta/calori-tracker/pull/189) en `codex/v1-ia2a1-provider-readiness`. Evitar reaplicar los parches de los cortes anteriores. Con simulación, 144/144 y 112/112 tras verificar el criterio horario. La evaluación ciega y las repeticiones dirigidas se informan por separado. Los bancos privados y las 37 intervenciones reservadas quedan fuera del control de versiones. Sin cambios de infraestructura, despliegues ni llamadas externas de IA. IA.2B sigue pendiente.

## V1.0 · IA.2A.3A · Porciones en revisión local

[Informe y continuidad Mac y Windows](v1-ia2a3a.md). Copia local de IA.2A.2A preservada sobre el Draft #189 en `11f8880cf64ef5159adf4fefe4e9ace068c47eaf`. Suite 2.351/2.351 y segunda muestra independiente 102/112 con respuestas simuladas. Quedan siete aclaraciones innecesarias, cuatro de ellas regresiones, y una intermitencia en la prueba de autenticación. Sin commit, push ni publicación. CI móvil pendiente de una etapa autorizada. Se conservaron las 37 intervenciones reservadas.

## V1.0 · IA.2A.2A · Revisión local de porciones, peso y medición

Copia aislada `codex/v1-ia2a2a` del [Draft #189](https://github.com/MateoLitrenta/calori-tracker/pull/189) en `11f8880cf64ef5159adf4fefe4e9ace068c47eaf`. Se verificaron 98 decisiones de laboratorio, 2331 pruebas y 64 recorridos de navegador corregidos. Se reprodujo la estructura de 186 pares con entradas sintéticas independientes. Falta contrastar las huellas del lote privado original. [Criterios, resultados, limitaciones y continuidad Mac/Windows](v1-ia2a2a.md). Cambios sólo locales para revisión, sin publicar ni iniciar IA.2B. No se tocaron servicios remotos, proveedores ni la reserva de 37 intervenciones.

## V1.0 · IA.2A.1 · Preparación para comparar proveedores

Candidato de laboratorio sobre el [Draft #188](https://github.com/MateoLitrenta/calori-tracker/pull/188) en `505ce568111cd1265dd96835411d8e6f839b3934`. Evidencia de porciones en fotos, aclaración de ejercicio, pesaje personal y propuestas locales de objetivos completos. Se añadió medición por intento y un comparador de costos sin transporte. [Verificación, límites y continuidad](v1-ia2a1.md). No se realizaron llamadas reales, migraciones ni despliegues en esta etapa. Los estados de las fases previas son referencias históricas. Verificar el entorno efectivo por separado.

## V1.0 · IA.1A.2 · Cancelación por texto en el Coach

El [Draft #188](https://github.com/MateoLitrenta/calori-tracker/pull/188) continúa sobre IA.1A.1 `df387e001ca9bce4f3a39ab61490782628107a64`. Durante una aclaración de hábitos, «Cancelar», «No lo guardes» y «Mejor cancelalo» cierran el pedido sin consultar al proveedor ni reservar cuota. Un nuevo consumo de agua requiere su propia confirmación y queda libre de la fecha o la corrección del total anterior. Se conserva el tratamiento de operaciones con guardado incierto.

Para repetir los 14 casos desde Mac o Windows, ejecutar `node --test --test-name-pattern="IA[.]1A[.]2" tests/v1-ia1a1-dialogue.test.mjs tests/commercial-api.test.mjs`. Se mantienen la [guía de continuidad](v1-ia1a1-continuity.md) y la [propuesta SQL](v1-ia1-sql.md). La instalación en Staging y la actualización de la Preview siguen pendientes de autorización independiente.

## V1.0 · IA.1A.1 · Confiabilidad conversacional

El [Draft #188](https://github.com/MateoLitrenta/calori-tracker/pull/188) continúa sobre IA.1A `d3b3e8d39eb04e3b0e96d98d0b48fb4c4a012fe5`. El Coach conserva las restricciones del registro durante las aclaraciones, distingue sumar de reemplazar, requiere comprobante para confirmar y reconoce el peso personal con la fecha antes o después del verbo. [Causas, evidencia y continuidad Mac/Windows](v1-ia1a1-continuity.md). Se mantiene intacta la propuesta SQL de IA.1. Sólo laboratorio, sin despliegues ni instalación remota. Preview en UX.4B.3A. IA.2 pendiente de revisión independiente.

## V1.0 · IA.1A · Validación contextual del Coach

Actualización del [Draft #188](https://github.com/MateoLitrenta/calori-tracker/pull/188) sobre IA.1 `45838968773a2fc701652398114ee92b2bb6c623`. Las confirmaciones dependen del estado de guardado. El servidor y el cliente contrastan acción, cantidad, unidad, intención y fecha, y rechazan los lotes incompatibles. [Resultados, alcance y continuidad Mac/Windows](v1-ia1a-context.md). La [propuesta SQL de IA.1](v1-ia1-sql.md) se conserva sin cambios ni instalación remota. La Preview sigue en UX.4B.3A. Sin inicio de IA.2.

## V1.0 · IA.1 · Registros del Coach

Candidato de laboratorio en `codex/v1-ia1-record-reliability`, derivado del [Draft #187](https://github.com/MateoLitrenta/calori-tracker/pull/187) en `606c932a2dec050f1bc703449893fc3fd3fe35b2`. El controlador ya no usa un guardado nuevo para reenviar uno incierto. Las propuestas de hábitos permanecen en la conversación de origen. La verificación y el descarte requieren la [propuesta SQL independiente](v1-ia1-sql.md), ensayada sólo en bases locales descartables. No instalar en remoto ni publicar el cliente sin autorización independiente. Ver [recorrido, matriz, Mac y Windows](v1-ia1-record-reliability.md).

## Referencia de recuperación · UX.4B.3A

La [Preview privada](https://calori-int2-evaluacion.vercel.app/app) corresponde a UX.4B.3A, deployment `dpl_EPjDKU3eBjJyAEGjk9KxCAwjQdd6` del proyecto aislado `calori-int2`. Se conservan las preferencias de UX.4B.2 ya instaladas y la salvedad de iOS para la evaluación web anterior. La actualización de la Preview y la siguiente fase siguen fuera de alcance.

Las entradas que siguen reflejan el estado histórico de cada candidato.

## UX.4B.3 · Sincronización de Mis preferencias

Candidato de laboratorio en el [Draft #187](https://github.com/MateoLitrenta/calori-tracker/pull/187), rama `codex/ux4b-preferences`. Cada sesión agrupa señales de actualización. Si ya se envió la consulta o hay un guardado o una verificación en curso, al terminar se vuelve a consultar una vez por lote. La reproducción con dos clientes y tiempos controlados pasó de 0/100 a 100/100 resúmenes vigentes. El cliente que se sincroniza no escribe. [Pruebas y laboratorio para Mac y Windows](ux4b.md). Pendientes la revisión del candidato y la autorización para cambiar la Preview. Consultar Actions sobre el SHA actual del Draft.

### Referencia instalada de UX.4B.2

La Preview privada sigue en `3484338d643b6cacd333f3ed730142feaf441dbf`, deployment `dpl_ArbTf9BcGPjBEZjuJfhG2f78SaTx` de `calori-int2`. En Staging ya se instaló la [propuesta de preferencias](ux4b-sql.md) en UX.4B.2. No repetir la instalación. La excepción de iOS Lab en esa revisión fue exclusiva para la web privada. Confirmar las validaciones del candidato antes de cualquier decisión de distribución.

Las entradas siguientes describen el estado histórico al concluir cada etapa.

## UX.4B.1A · Verificación de guardado y aviso de preferencias

Continuar en el [Draft #187](https://github.com/MateoLitrenta/calori-tracker/pull/187), rama `codex/ux4b-preferences`. Referencia aprobada de UX.4B.1 en `a05df923f61660966d3d7cc49e07f76d205470d3`. El editor distingue un envío incierto de un borrador sin cambios. Verificar consulta el estado de la cuenta y Guardar permite confirmar una nueva elección. Al entrar en un editor se retira solo el aviso de éxito de preferencias. [Recorridos Mac y Windows](ux4b.md) · [Propuesta SQL intacta](ux4b-sql.md). Pendiente de revisión personal. La Preview sigue en UX.4A.2. Sin instalación remota.

## UX.4B.1 · Borradores y pausas deportivas

Continuar en el [Draft #187](https://github.com/MateoLitrenta/calori-tracker/pull/187), rama `codex/ux4b-preferences`. La versión visual aprobada de UX.4B se conserva en `3d1fe34ec49a62df473ef5df6017772644271854`. UX.4B.1 permite conciliar ediciones de categorías diferentes y revisar conflictos. Durante una pausa conserva únicamente deportes confirmados. [Guía y laboratorio Mac/Windows](ux4b.md) · [Contrato y recuperación de la propuesta SQL](ux4b-sql.md). Pasaron los ensayos descartables y las regresiones locales. Verificar Actions en el SHA de la rama. Pendiente de revisión personal. Sin instalación remota. La Preview continúa en UX.4A.2.

## UX.4B · Preferencias editables en laboratorio

Base del [Draft #186](https://github.com/MateoLitrenta/calori-tracker/pull/186) en `b9979b7ce0f41999309fc6e0a4b263b5ea71c707`. UX.4B incorporó la consulta y edición de cinco categorías para cuentas nuevas y anteriores al onboarding. Aprobada visualmente. Para trabajar sobre preferencias usar la revisión UX.4B.1 indicada arriba.

## UX.4A.2 · Preview privada anterior

El alias de evaluación conserva UX.4A.1 en el SHA de #186. Web verificada con la excepción de infraestructura de iOS. No implica validación nativa. Pendiente de comunicación para Gratis con objetivos anteriores, donde se puede ver Nuevo objetivo pero la creación está bloqueada.

## UX.4A.1 · Ajustes de Perfil

Continuar en [Draft #186](https://github.com/MateoLitrenta/calori-tracker/pull/186), rama `codex/ux4a-profile`. UX.4A original recuperable en `1f9c047596e5f876f7407be728671bd31378cfce`. [Cambios, diagnóstico de Solo peso base y reproducción en Mac y Windows](ux4a.md). Aprobada en UX.4A.2. Sin despliegue, migración ni edición de preferencias.

## UX.4A · Base aprobada

Continuar en `codex/ux4a-profile` sobre [Draft #185](https://github.com/MateoLitrenta/calori-tracker/pull/185), SHA `54072d283097e773d541b6edc587102cb2327a4a`. [Perfil, persistencia, pruebas y continuidad Mac/Windows](ux4a.md). Diseño general aprobado para realizar los ajustes de UX.4A.1.

## UX.3D.1 · Preview anterior

La [Preview privada](https://calori-int2-evaluacion.vercel.app/app) de calori-int2 quedó en #185 con deployment `dpl_8qhYP1578YH2nKjG6g6hmfJ51CgD`. La referencia de recuperación de UX.3C.1 es `dpl_63d1asTBGzeRp8tFBHFrKrygYpw9`.

## UX.3D · Histórico

Continuar en `codex/ux3d-data-refinement` sobre [Draft #184](https://github.com/MateoLitrenta/calori-tracker/pull/184), SHA `b7dc58e9e40d8a066f86b318708bf039242c0467`. [Decisiones, pruebas y continuidad Mac/Windows](ux3d.md). Accesos internos, peso anual por mes, cobertura coincidente y explicación del redondeo. Validar los cinco trabajos por SHA. Esperar revisión personal antes de cualquier despliegue.

## UX.3C.1 · Histórico

[Preview privada](https://calori-int2-evaluacion.vercel.app/app) en #184, deployment `dpl_63d1asTBGzeRp8tFBHFrKrygYpw9` de calori-int2. En #184 ios-simulator siguió cancelado por capacidad ARM64 sin pasos. No se actualiza el alias en UX.3D. Las referencias anteriores son históricas.

## UX.3C · Histórico

Continuar en `codex/ux3c-weight-evolution` sobre [#183](https://github.com/MateoLitrenta/calori-tracker/pull/183), SHA `55e9af2418a285643f27ec9faa067020ff0e4cb0`. [Auditoría, criterios provisionales y continuidad Mac/Windows](ux3c.md). Solo lectura en Datos. Sin migraciones, llamadas de IA, cambios comerciales ni despliegue. Cotejar HEAD del nuevo Draft y sus cinco trabajos en GitHub antes de continuar. Esperar la revisión de UX.3C.

## UX.3B.2 · Histórico

[Preview privada](https://calori-int2-evaluacion.vercel.app/app) en #183, deployment `dpl_3pBQ52JwGSHFxDRk6GHgnmXVQi4c` de calori-int2. Las referencias siguientes son históricas.

## UX.3B.1 · Histórico

Continuar en el [Draft #183](https://github.com/MateoLitrenta/calori-tracker/pull/183), rama `codex/ux3b-energy-insights`. Sobre `e41051b0eb1b487d2379829376e88fbd4330afb7` se separaron las medias descriptivas hasta hoy del color de cumplimiento en días cerrados. [Política, casos límite y verificación](ux3b.md#política-visual-provisional). La cobertura mínima provisional sigue en 50 % de los días cerrados, con metas verificables y sincronización por fecha. La comparación sigue usando tramos equivalentes. Sin cambio de fórmulas, infraestructura, CI ni diseño. Revisar los cinco trabajos del HEAD en GitHub, especialmente la disponibilidad del runner macOS de ios-simulator. La Preview sigue en #182. Requiere autorización independiente para actualizarla.

## UX.3A.2 y UX.3B · Base del candidato

Trabajar en `codex/ux3b-energy-insights` sobre el [Draft #182](https://github.com/MateoLitrenta/calori-tracker/pull/182) aprobado en `8212bfc84b190e175fa88ca0bd9caf213ef638ed`. [Auditoría, política visual provisional, verificaciones y continuidad](ux3b.md). 1778 pruebas locales aprobadas. Revisar el SHA y las Actions del Draft en GitHub. Sin cambios de fórmulas, migraciones, publicación ni UX.3C.

## UX.3A.1 · Histórico

La [Preview privada](https://calori-int2-evaluacion.vercel.app/app) sigue en #182, deployment `dpl_4pC5NaD9zyXjU3N6AQQn8vgwT2JC` de calori-int2. Las entradas siguientes son históricas. Conservar la protección y no actualizar sin autorización.

## UX.3A · Referencia histórica

Usar `codex/ux3a-history-navigation` sobre el [Draft #181](https://github.com/MateoLitrenta/calori-tracker/pull/181), base `091d9b2235545d08a139a700199bec703d407790`. [Auditoría, navegación histórica, cálculos y continuidad Mac/Windows](ux3a.md). Se aprobaron 1.724 pruebas locales sin omisiones. Confirmar el SHA del nuevo Draft y sus Actions en GitHub. Sin migraciones ni despliegue de UX.3A. UX.3B queda pendiente.

## UX.2D.1 · Preview histórica

La [Preview privada](https://calori-int2-evaluacion.vercel.app/app) quedó en #181, deployment `dpl_74bwsR4TiKer98vQ3xyET5CyFwDh` de calori-int2. UX.3A conserva ese entorno. Las referencias a candidatos anteriores que siguen son históricas.

## UX.2D · Hábitos (histórico)

Continuar desde `codex/ux2d-habits` sobre el [Draft #180](https://github.com/MateoLitrenta/calori-tracker/pull/180) aprobado en `d33d3d57a6f53081f3d97ab8ba45a05467b4a335`. [Operaciones de agua y pasos, peso, Deshacer y continuidad Mac/Windows](ux2d.md). Sin SQL pendiente para esta etapa. Verificar el HEAD del Draft en GitHub antes de continuar. Sin despliegue automático ni autorización para cambiar la Preview o Staging.

## UX.2C.1 · Estado de la Preview y Staging (histórico)

La instalación de UX.2C se completó en calori-staging con la migración `20261222012415 ux2c_quick_exercises_180`. [Preview privada](https://calori-int2-evaluacion.vercel.app/app) en calori-int2 con el SHA de #180. IA simulada, autenticación de Vercel y ventas desactivadas. La instalación descrita en [UX.2C](ux2c.md) es histórica. No repetirla. No hay merge ni despliegue de UX.2D.

## UX.2B · Registro rápido de comidas (histórico)

Continuar en `codex/ux2b-quick-meals`, sobre [#178](https://github.com/MateoLitrenta/calori-tracker/pull/178) aprobado en `95835922eef10d5ff518f7a429c0ecd1a81620e3`. [Flujos, aislamiento, validación, recuperación y continuidad Mac/Windows](ux2b.md). Favoritas requiere autorización independiente para instalar la propuesta SQL en Staging. Conservar la Preview privada en UX.2A. Sin merge ni inicio de UX.2C.

## UX.2A · Referencia aprobada (histórico)

En Mac y Windows continuar en `codex/ux2a-energy-macros`, sobre el Draft #177 aprobado visualmente en `b674dbcab2acb48571695e0973ea10cf25e25c27`. [Auditoría, decisiones históricas y validaciones](ux2a.md). Se conserva el motor de NUT.2 y se presentan metas de energía y macros por fecha. Solo Preview privada de calori-int2. Sin migraciones ni modificaciones a cuentas de evaluación. Esperar revisión antes de UX.2B.

## UX.1A · Referencia aprobada (histórico)

Continuar en el mismo [Draft #177](https://github.com/MateoLitrenta/calori-tracker/pull/177), rama `codex/ux1-visual-responsive`. La referencia anterior de UX.1 es `7b6298a6b3c821caf2023a717cba6f6e8712b2a7`. [Cuatro ajustes, reproducción y criterios de control](ux1.md#ux1a). Mantener la Preview de calori-int2 protegida y el origen de Staging existente. No repetir instalaciones, altas ni migraciones. Esperar revisión antes de UX.2.

## UX.1 · Revisión original (histórico)

Base integrada del Draft #176 (`8aa434e35053437f4747fcb8d80c7b56a3c9f258`). INT.2A ya instaló la Preview aislada. No repetir SQL, altas ni configuración de autenticación. Revisar [alcance, pruebas y reversión de UX.1](ux1.md) en `codex/ux1-visual-responsive`. Solo Preview privada en calori-int2, IA simulada y ventas cerradas. Esperar aprobación visual. Las instrucciones de preparación anteriores quedan como referencia histórica.

## INT.2 · Preview privada en preparación (histórico)

Candidato derivado de #175 en `codex/calori-v1-private-preview`. [Aislamiento, delta y procedimiento de revisión](int2.md). El proyecto independiente está bloqueado. Esperar aprobación explícita antes de SQL remoto, altas y despliegue. Sin Gemini ni ventas. Los apartados siguientes corresponden a etapas anteriores.

## INT.1 · Candidato único de laboratorio

Retomar en `codex/calori-v1-integration-mac` y verificar el HEAD y los checks del Draft antes de continuar. [Mapa, instalación descartable, validación y procedimiento futuro](int1.md). Reúne Android, producto hasta NUT.2, comercial hasta 2E.7 e iOS 8D.7B. Los apartados siguientes son históricos. IA.2E.4 sigue detenida con 37 casos pendientes. Sin habilitación para publicar, instalar SQL remoto, cobrar ni iniciar otra etapa.

## NUT.2 · Confiabilidad del motor nutricional

Sobre el Draft #173 en `668c0fc`. ONB.1 y su adaptación responsive cuentan con aprobación visual del propietario. [Correcciones y pruebas de NUT.2](nut2-reliability.md) unifican el cálculo diario, protegen la lectura de metas, distinguen datos incompletos y corrigen consultas deterministas del Coach. Las propuestas de perfil histórico, procedencia de macros y lectura por titular se ensayan únicamente en bases descartables. Antes de promoverlas falta revisión y autorización independiente. [Decisiones de fórmulas](nut2-decisions.md) pendientes, sin cambiar coeficientes, activar otros modelos ni desplegar.

## ONB.1A · Adaptación responsive en el Draft #173

La primera versión móvil de ONB.1 fue aprobada visualmente por el propietario. La [revisión de escritorio y tablet](onboarding-onb1.md) añade contexto ilustrado, adaptación de los controles y tres columnas de planes. El laboratorio de Windows permite probar anchos de 320 a 2560 px y ocupar toda la ventana conservando el paso actual. Pendiente la revisión visual de esta adaptación. Sin cambios de lógica de cuenta, nutrición, Coach, precios, cuotas ni esquema. Sin despliegues.

## ONB.1 · Registro personalizado y planes en revisión

Rama independiente sobre #172. [Auditoría, arquitectura, laboratorio Windows y validaciones](onboarding-onb1.md). Bienvenida, recorrido bilingüe, resumen calculado por IA.2B, borrador local de 48 h, alta por correo, propuesta SQL transaccional y presentación de planes con salida directa a Gratis. La Beta Android sigue cerrada. Las compras se simulan únicamente en el laboratorio. Pendientes la revisión visual, las decisiones de edad y seguridad nutricional, una autorización para el ensayo alojado y las comprobaciones físicas. Sin despliegue ni migración remota.

## IA.2E.3 · Interpretación y confiabilidad en laboratorio

Sobre #171. [Auditoría de rutas, decisiones y verificación](ia2e3-semantic.md). Se mantienen Flash-Lite, derechos y confirmaciones. Evidencia privada de IA.2E.2 como regresión, sin generaciones nuevas. Pendientes la evaluación independiente y una autorización posterior para la revalidación real. IA.3A no iniciada.

## IA.2E.1D · Confiabilidad local en revisión

Candidato sobre #170. [Procesamiento, validaciones y pendientes](ia2e1d-reliability.md). Se mantiene Gemini 3.5 Flash-Lite. La muestra anterior ya es conocida. Las pruebas con dobles no certifican el modelo ni la calidad independiente. Sin habilitación remota ni cambio comercial.

## IA.2E.1C · Procesamiento conversacional en revisión

Draft dependiente de #169. [Cambios, regresiones y límites de la reproducción](ia2e1c-processing.md). Se mantiene Flash-Lite. Evidencia y evaluación privadas, sin llamadas adicionales. El cambio de esquema y los contextos divergentes requieren validación real posterior. Mantener desactivadas las propuestas remotas.

## IA.2E.1 · Comprensión conversacional en laboratorio

Draft dependiente de #168. [Auditoría, diseño, pruebas y costos](ia2e1-conversation.md). Reserva de 25/30 en intención y respuesta verificable con dobles, por debajo de objetivos. Mantener desactivadas las propuestas remotas. Sin nuevas generaciones reales, cambios de modelo ni cambios comerciales.

## IA.2D · Memoria personal de CALORI en revisión

Draft dependiente de #167. [Arquitectura, laboratorio y límites](ia2d-memory.md). Uso Ultra y aprendizaje optativos. Gestión propia incluso sin Ultra. No desplegar ni instalar la propuesta SQL en servicios alojados. IA.1B sigue en la Mac. Revisar privacidad y compatibilidad comercial combinada antes de habilitar.

## IA.2C · Recuperación histórica en revisión

Rama codex/ia2c-history sobre el Draft #166. [Arquitectura, pruebas y límites](ia2c-history.md). CALORI interpreta períodos ES/EN, consulta por titular y calcula respuestas de solo lectura. Propuesta SQL ensayada únicamente en PostgreSQL descartable. La recuperación extendida está limitada al laboratorio, sin activar servicios alojados. IA.1B permanece en la Mac. Revisar compatibilidad comercial con #164 antes de activar.

## IA.2B · Métricas y metas personales en revisión

Rama independiente sobre #165. Se unifican los balances sobre días con comidas, las consultas deterministas y el editor bilingüe con historial por titular. [Contrato, pruebas y decisiones para continuar](ia2b-metrics.md). La propuesta SQL es exclusiva de laboratorio. No está instalada en entornos alojados. IA.1B continúa en la Mac. Falta ensayar la convergencia con #164.

## IA.1 · Confiabilidad en revisión

Sobre main con Android #154, IA.1 incorpora respuestas estructuradas, abstención en fotos, validación de propuestas, consultas deterministas y una continuación comercial del dictado ensayada localmente. La propuesta SQL requiere revisión antes de activar el flujo comercial. Se conservan la cadena hasta #164, iOS y los cupos vigentes. Sin nuevas llamadas reales ni despliegues. [Evidencia y matriz de revalidación](ia1-reliability.md)

## Etapa 8D.7B · iOS Beta comprobada en simulador el 15 de diciembre de 2026

La continuación local parte de main `b6d11ab825608547fce7660b6c4cde1a02e3014d` con Android #154 integrado. Conserva el código de [8D.7A, PR #153](https://github.com/MateoLitrenta/calori-tracker/pull/153) en `1785c1459aa201cae0d45e87ccf47a664e03ad66`. Desde la base del #153, main agregó el cierre documental de Android. Evitar integrar dos veces el empaquetado. [Contrato y guía de firma](mobile-beta-ios-packaging-8d7a.md).

- Xcode 26.6, SDK y runtime 26.5. Release sintética sin conexión instalada y abierta en iPhone 17 Pro y 17e simulados. El arranque descartable de `npm run mobile:ios:beta -- --verify-simulator` terminó en 19 s, sin reproducir el bloqueo previo de CoreLocationMigrator. [CI histórica #153](https://github.com/MateoLitrenta/calori-tracker/actions/runs/49332457944) con resultado global fallido y job específico de Beta cancelado.
- 179 pruebas locales aprobadas sin omisiones, lint, TypeScript y build correctos. XCTest local y revisión de capturas privadas de acceso, confirmación, recuperación y teclado. Repetir en el dispositivo el primer foco del correo, parcialmente oculto al aparecer el teclado y visible al escribir. El desplazamiento permite llegar al botón. La barra inferior autenticada requiere sesión.
- Release para iPhone compilada sin firmar, ventas desactivadas, ATS sin excepciones, permisos declarados y Associated Domains limitado al dominio Beta. Staging conserva los dos retornos y el alta pública cerrada. Sin envíos ni pruebas de sesión en iOS.
- Apple Developer ofrece continuar la inscripción mediante compra. Xcode sin cuenta configurada, identidad válida ni perfil disponible. Confirmar membresía, equipo, prefijo real del App ID y dispositivo accesible antes de autorizar aprovisionamiento y firma. AASA ausente (404). Revisar privacidad del retorno PKCE y solicitar autorización independiente antes de publicarlo. Quedan la matriz física de sesión, enlaces, permisos, captura, dictado y navegación, y posteriormente TestFlight.

## Etapa 8D.6B · App Links y correo PKCE de Android Beta integrados

El cierre físico de 8D.6B.3C fue aprobado para Android Beta interno. En el Samsung SM-A055M con Android 15, los enlaces originales de Mailtrap abrieron el APK de `a6c56a17151f72940ee34cf4f7cd96d224980831`. Los canjes PKCE de confirmación y recuperación devolvieron HTTP 200 en Supabase Staging. La contraseña anterior validada recibió HTTP 400 `invalid_credentials` después del cambio y la nueva recibió HTTP 200 para la misma cuenta. Reabrir el enlace consumido mostró el aviso de enlace no disponible, sin habilitar la recuperación ni crear otra sesión. Staging confirmó la persistencia de la sesión y la conservación del perfil y los datos. App Links conserva `verified` y la huella instalada coincide con la del APK firmado.

La única ejecución nueva aprobó Android, el contrato de distribución y la compilación iOS. El resultado global fue `failure` por el tiempo de arranque del simulador iOS en CoreLocationMigrator, antes de instalar la app. El responsable aceptó esa limitación para la integración interna mediante un único merge commit de #154, con el despliegue web automático habitual y todos los controles obligatorios vigentes. La matriz reserva pruebas en otra instalación y navegadores físicos antes de ampliar la Beta. [Ensayos y orden de integración](mobile-beta-android-auth-8d6b.md#cierre-físico-de-android-beta-interno) · [CI del candidato](https://github.com/MateoLitrenta/calori-tracker/actions/runs/49408315366)

## Etapa 8D.6A · Primera instalación Android Beta

El PR #142 se integró en `60599aa2a7240343602a5b8fc5ad05f3a7feb88e`. El despliegue automático de la web pública quedó READY para ese commit. Se comprobaron la landing, el formulario de acceso y las páginas legales. La referencia de recuperación corresponde a `66fa51ec9b498a928f5f6373fab802cc8d7cb2a0`. [PR #142](https://github.com/MateoLitrenta/calori-tracker/pull/142) · [Production](https://vercel.com/mateolitrenta-gmailcoms-projects/calori-tracker/67ZqnzLFRMmqGg7ijH5rWJNExm57) · [Despliegue anterior](https://vercel.com/mateolitrenta-gmailcoms-projects/calori-tracker/DuxdsL8keCWNUPu7jQpWegV1kJvq)

La prueba física aprobada en el Samsung SM-A055M con Android 15 utilizó el APK firmado de `206edb6746ca0738a024072dea9053cfdc3d99f6`. Se verificaron instalación y apertura, acceso y persistencia de sesión, comida manual y Datos, objetivos, Coach y código de barras sintéticos, cámara y galería, aislamiento A/B y estado comercial desactivado. La evidencia se conserva en el archivo privado del ensayo. En el HEAD aprobado `5b1dcd2d871c2f41b7b84c7ee820c29d1b59a203` aprobaron Android, iOS Simulator, el contrato de distribución y el ensayo de esquema. Los dos hallazgos de interfaz siguen pendientes para el lanzamiento. [CI móvil](https://github.com/MateoLitrenta/calori-tracker/actions/runs/49193348487) · [CI de esquema](https://github.com/MateoLitrenta/calori-tracker/actions/runs/49193348517) · [Lista de arreglos](plan-visual-y-nutricion.md#arreglos-previos-al-lanzamiento-en-android)

El canal Android Beta interno queda limitado a `app.caloritracker.beta`, `https://api-beta.caloritracker.app` y Supabase Staging `lydxhwudfbfpcgftvrkp`. El canal móvil de Production y las ventas siguen desactivados. App Links, confirmación de correo y recuperación con PKCE se mantienen pendientes de revisión y autorización independiente. [Retornos PKCE y controles](mobile-beta-auth-8d4c.md)

## 7C.3 · Upgrade mensual de Paddle Sandbox · 2E.7

El 15/12/2026 se completó un único cambio de Pro mensual v1 a Ultra mensual v2 en Sandbox. El proveedor capturó USD 4,41. La copia local liquidó mediante adaptación privada después del bloqueo de #162. Se mantuvieron dos pagos anteriores, UUID comercial, consumo y vencimiento del 05/01/2027 a las 18:47 UTC. El canal temporal quedó cerrado. No repetir la operación.

La regresión de 2E.7 reproduce automáticamente la evidencia saneada con precios de prueba y firmas locales, bandeja reiniciada, propuestas 001–016 en PGlite y transporte simulado. La corrección permanente no se ha ejecutado contra el proveedor. Ventas desactivadas. [Evidencia, controles e integración propuesta](commercial-convergence-7c3-7d.md#cierre-mensual-2e7)

## Convergencia comercial · 7C.3 y 7D

La línea de referencia es #155 → #156 → #157 → #158 → #160, verificada en `a82b7ae3910af4d891574e2886ae054cde0c090b` antes de la convergencia. La Terminal mensual recupera de #159 la aceptación explícita del importe y la consulta privada de estado mediante los handlers de #156/#157. Paddle conserva una sola reserva, un único PATCH y la propuesta 016 de #157. El catálogo sintético usa fechas reproducibles y los volúmenes y respaldos privados conservan su custodia. [Auditoría, dependencias y retoma entre equipos](commercial-convergence-7c3-7d.md)

## 7D.2 · Suscripciones nativas y derechos multiplataforma

La [propuesta 018](../supabase/proposals/commercial-v7-a/018_native_subscriptions.sql) ensaya con datos sintéticos los ocho mapeos Apple/Google, la continuidad de cobertura y consumo, la revisión de cobros incompatibles y el bloqueo de eliminación. El estado autenticado sigue usando el resolver de 001. No hay compras, productos publicados, SDK ni integración HTTP nativa. [Modelo, límites y retoma de RevenueCat](native-subscriptions-7d2.md)

## 7D.1 · Identidad comercial de Calori

La [propuesta 017](../supabase/proposals/commercial-v7-a/017_commercial_identity.sql) conserva los UUID históricos y permite resolver la identidad antes de vincular un proveedor. Sólo se ensayó con datos descartables. El endpoint de inscripción está restringido al laboratorio privado y el estado comercial sigue siendo de lectura. No se activaron compras nativas. [Diseño, pruebas y próxima etapa](commercial-identity-7d1.md)

Para el ensayo mensual en la Mac, usar el candidato de convergencia aprobado y una copia Paddle con propuestas hasta 016. Usar otra copia para los ensayos de 7D.1 y 7D.2. [Orden de propuestas](commercial-convergence-7c3-7d.md#resultado-de-la-comparación)

## 7C.3 · Fase 2D · Upgrade de Sandbox bajo autorización individual

El laboratorio local incorpora una reserva de envío único y liquidación por evidencia firmada. [016](../supabase/proposals/commercial-v7-a/016_paddle_sandbox_upgrades.sql) sólo se ensayó en bases descartables. El transporte se probó con HTTP simulado. La copia privada, la cotización integrada de 2C, la escritura mensual, el webhook alojado y RevenueCat requieren verificaciones y autorizaciones separadas en la Mac. [Procedimiento de 2D](paddle-sandbox-upgrades-7c3-fase2d.md)

## 7C.3 · Fase 2C · Cotizaciones en el laboratorio privado

El servicio ya puede seleccionar el transporte de preview de Paddle Sandbox con ventas cerradas. Se probó con HTTP simulado y datos descartables. Falta comprobar el mapeo Ultra mensual v2 y autorizar el ensayo integrado de la Mac. La confirmación y liquidación reales siguen bloqueadas. [Procedimiento y límites](paddle-sandbox-quotes-7c3-fase2c.md)

## Etapa 7C.3 · Compatibilidad local con el preview de Paddle Sandbox

La Fase 2A verificó un preview mensual real con dos GET canónicos idénticos. La Fase 2B prepara regresiones locales para validar la identidad del preview sin `data.id` y conciliar la línea de crédito con cantidad negativa. La API comercial desplegada conserva la simulación. El preview anual y la ejecución mensual real requieren decisiones y autorizaciones propias. [Evidencia, límites y continuidad](paddle-preview-compat-7c3-fase2b.md)

## Etapa 7C.3D.3 · Facturación y cobertura tras un upgrade

La propuesta 015 permite que la cotización lea el ciclo de Paddle junto con la cobertura efectiva y el historial de precios. Mi suscripción vuelve a proyectar un cambio al final del período tras un upgrade simulado asentado, incluso si ambos intervalos empezaron en fechas distintas. La ejecución de cambios diferidos sigue pendiente de certificar el comportamiento real de Paddle. La retoma en la Mac distingue la lectura histórica autorizada de previews y acciones que requieren aprobación propia. [Matriz y retoma comercial](paddle-billing-cycle-7c3d3.md) · [Hallazgo pendiente de Perfil](plan-visual-y-nutricion.md#arreglos-previos-al-lanzamiento-en-web)

## Etapa 7C.3D.2 · Confirmación y liquidación de upgrades simulados

La propuesta 014 registra una intención idempotente para pasar de Pro a Ultra en el mismo intervalo. La liquidación simulada pasa por el webhook firmado y conserva el vencimiento, el pago histórico, el UUID comercial y las cuotas ya usadas. Mi suscripción distingue procesamiento, pendiente, fallo, cotización cambiada y liquidación asentada. La ejecución permanece limitada al laboratorio. [Procedimiento y validación pendiente en Paddle Sandbox](paddle-upgrade-settlement-7c3d2.md)

## Etapa 7C.3D.1 · Cotización de cambios de suscripción

El laboratorio de cotizaciones resuelve el vínculo comercial y los precios versionados con la propuesta 013 de solo lectura. Mi suscripción distingue una vista previa simulada con prorrateo de una proyección de cambio al renovar. El consumo se conserva y la confirmación permanece deshabilitada. La verificación contra Paddle Sandbox real requiere autorización independiente. [Contrato, pruebas y retoma](paddle-subscription-quotes-7c3d1.md)

## Etapa 7C.3C · Disputas, contracargos y reversos de cobertura

La propuesta comercial 012 registra las decisiones sobre ajustes en el laboratorio Sandbox y permite restaurar el período original cuando se confirma un reverso y la cobertura conserva vigencia. El conciliador informa la evidencia y las razones que impiden una restauración. La validación en Windows utiliza datos sintéticos y bases descartables. La consulta en Paddle Sandbox real sigue reservada a la retoma autorizada desde macOS. [Matriz y procedimiento](paddle-disputes-7c3c.md)

## Etapa 7C.3B · Continuidad local de la conciliación Paddle Sandbox

El ejecutor de Windows y macOS conserva el progreso privado de una cuenta sintética, relee un tramo solapado y confirma cada ventana completa. Una lectura parcial conserva el punto confirmado y los hallazgos abiertos quedan disponibles para revisión manual. El ensayo real de dos cuentas y una hora en Paddle Sandbox está autorizado para la Mac una vez verificada la copia comercial y preparada la clave dedicada de sólo lectura. En Windows quedaron pendientes la ubicación de un respaldo comercial verificable y la inspección de los volúmenes de Docker. [Procedimiento de retoma y alcance del ensayo](paddle-reconciliation-continuity-7c3b.md)

## Etapa 7C.3A · Informe de conciliación Paddle Sandbox

El conciliador coteja el historial de una cuenta sintética en el laboratorio local con lecturas acotadas de Paddle Sandbox. Informa diferencias de eventos, pagos, cobertura, catálogo, ajustes y la asociación local con RevenueCat. La propuesta 011 agrega sólo una consulta de lectura. El informe no aplica reparaciones. La política de cambios de plan ya fue aprobada y queda para una entrega posterior, con los cambios diferidos sujetos al ensayo de fechas e importes en Paddle. [Guía de ejecución y continuidad](paddle-reconciliation-report-7c3a.md)

## Etapa 8D.5A · Firma interna Android

El PR #139 se integró en `6a2d7ce524d82f91d429b74cda143970eba2edd2`. El plan de Android Beta rechaza configuraciones de firma o depuración heredadas. Se puede revisar Digital Asset Links sin proporcionar un identificador de Apple. Esta etapa dejó pendiente la firma real. 8D.5E completó la firma Android Beta y verificó la recuperación de su respaldo cifrado. 8D.6A utilizó esa firma para la instalación interna. [Procedimiento de firma y comprobación](mobile-beta-android-signing-8d5a.md)

## Etapa 8D.4C · Retornos de autenticación y firma Beta

El PR #139 prepara Universal Links y Android App Links con PKCE para una Beta interna. El flujo previsto usa el enlace del correo y el verificador local. El paquete local permite revisar ambos retornos y mantiene bloqueadas las dos asociaciones. Para la entrega de correo quedan pendientes la revisión del riesgo de que el hosting reciba la URL, la publicación de la asociación Android con la firma verificada, Auth Staging y la prueba de enlaces en el teléfono. La asociación de Apple requiere su propia validación. [Procedimiento y controles](mobile-beta-auth-8d4c.md)

## Etapa 8D.4B · Ensayo de autenticación

GoTrue y Mailpit locales confirmaron que PKCE exige el verificador de la instalación original y que el OTP de seis dígitos también funciona en otra instalación. Se protegió el cambio de contraseña ante sesiones concurrentes. [Resultados del laboratorio](mobile-beta-auth-8d4b.md)

## Etapa 8D.4A · Preparación de distribución móvil Beta

El dominio HTTPS de la API Beta aprobó en 8D.3D autenticación, CORS, aislamiento, objetivos, Coach sintético y cuota de barras con Supabase Staging. 8D.4A deja contratos y configuración nativa de revisión para iOS y Android. La activación de los retornos de Auth requiere revisar la exposición del código en solicitudes web y validar las identidades de firma y las asociaciones en teléfonos físicos. Los destinos quedaron desactivados en la preparación de 8D.4A. La prueba interna Android de 8D.6A ya utiliza los destinos Beta autorizados. [Diseño y procedimiento](mobile-beta-distribution-8d4a.md)

## Etapa 8D.3B · Cuota distribuida de código de barras

Se prepara una reserva atómica de 5 consultas por usuario y 12 agregadas por minuto para el adaptador Beta. La propuesta y las regresiones se ensayan con PostgreSQL y PostgREST locales. Quedan pendientes la aplicación y el ensayo real en Staging antes de asociar el subdominio. [Diseño y activación](mobile-beta-barcode-quota-8d3b.md)

## Etapa 8D.3A · Dominio HTTPS de Beta

El PR #136 quedó integrado en `ec8e7fd3e8a99b4279b217e0d09e4e257112d353`. El candidato HTTPS generado por Vercel permanece bajo SSO. El ensayo A/B local aprobó con Auth, RLS, objetivos y cuotas de Supabase Staging reales y con proveedores sintéticos. La ejecución de A/B por Vercel sigue pendiente.

8D.3A prepara el origen exacto `https://api-beta.caloritracker.app` para el proyecto Beta. Antes de la asociación se debe aprobar y verificar una protección de código de barras que funcione entre instancias. La política de distribución Beta sigue deshabilitada y las compilaciones instalables existentes corresponden a Calori Lab. [Adaptador y procedimiento de apertura](mobile-beta-api-8d2b.md) · [Evidencia de Staging](mobile-beta-staging-8d2a.md) · [Auditoría 8D.1](mobile-beta-staging-8d1.md)

## Etapa 8C · Eliminación integral integrada para Calori Lab

El PR #132 se integró en `71fc939a22d3f20a04a11657626bdcf868851ed4`. Perfil incorpora la eliminación con confirmación y reautenticación en Calori Lab. El endpoint queda limitado al laboratorio aislado, y la propuesta elimina primero los archivos por Storage, limpia los registros y verifica al final la eliminación en Auth. Puede reanudarse si quedó pendiente. Las cuentas con vínculos comerciales requieren revisión separada. Las páginas públicas mantienen la solicitud por correo. [Arquitectura y alcance](account-deletion-8c.md)

## Etapa 8B.2B · Micrófono y dictado integrados

Calori Lab reutiliza el grabador y el medidor de voz del Coach en Capacitor. Finalizar añade texto editable al borrador. El transporte comprueba la identidad de quien inició la toma y el ciclo de vida nativo libera el micrófono al pasar a segundo plano. El PR #131 se integró en main como `e047f3ca5f8ebf9f1101f0af8e9d310f94c6c54e`. Las pruebas de dictado y cuotas permanecen en el laboratorio sintético. [Implementación y controles](mobile-dictation-8b2b.md)

## Etapa 8B.2A · Cámara, fotos y galería móvil

La rama de revisión de 8B.2A integra las acciones nativas de cámara y galería en el borrador de comida y en Coach, y la galería en Perfil. Preserva la revisión, el guardado atómico y las cuotas existentes. Las fotos privadas usan las políticas de Storage vigentes y el escáner conserva ZXing y la entrada manual. La comprobación de cámaras físicas y el dictado corresponden a sus recorridos posteriores. [Implementación y validación](mobile-media-8b2a.md)

## Etapa 8B.1 · Preparación de la distribución móvil

La propuesta reutiliza Capacitor, el cliente de acceso PKCE y el transporte nativo de 8A. Define bundles separados para Calori Lab, beta y producción. Beta y producción requieren destinos HTTPS revisados por entorno y permanecen desactivados. Los proyectos nativos existentes empaquetan Calori Lab. Los pasos para asociados de dominio, firma y pruebas en teléfonos están en la [guía de distribución](mobile-distribution-8b1.md).

## Páginas legales públicas integradas

El PR #128 se integró en `main` como `16748c5c36d4f477dad7a466f957bd189f5ca9b1`. Incluye Términos, Privacidad, Reembolsos, Arrepentimiento, Baja y solicitud de eliminación de cuenta en español e inglés. La solicitud por correo inicia la atención manual. [PR #128](https://github.com/MateoLitrenta/calori-tracker/pull/128) · [Revisión y procedimiento de atención](paddle-live-legal-review.md)

## Quinta entrega · Código de barras integrado

El PR #127 se integró en `main` como `f0513bde627da44939e04acd7afbeb16413154b8`. [PR #127](https://github.com/MateoLitrenta/calori-tracker/pull/127)

Agregar comida permite buscar un producto por código manual o cámara y calcular la cantidad consumida antes de revisar y guardar. Open Food Facts se consulta desde un endpoint autenticado de Calori. Se reutiliza el guardado atómico con macronutrientes y las ventas siguen desactivadas. Las comprobaciones con envases y cámaras de teléfonos físicos tienen su propio alcance. [Arquitectura y licencia](codigo-de-barras.md) · [Capturas y laboratorio](evidence/codigo-de-barras/README.md)

## Cuarta entrega · Macronutrientes integrados

El PR #126 se integró en main mediante `36d83a3ec554fc7b041cdd860630cbb22732adc0`. El cierre se verificó manualmente en Production antes de comenzar la quinta entrega. [PR #126](https://github.com/MateoLitrenta/calori-tracker/pull/126)

La etapa 4 incorporó proteínas, carbohidratos y grasas en el registro y edición de comidas, las estimaciones por texto y foto, las propuestas del Coach, el detalle, el resumen diario y Datos. El contexto del Coach y los gráficos distinguen cantidades conocidas, ceros y cobertura parcial. Las calorías y el historial conservan sus valores originales. El contrato de escritura se ensayó con la propuesta SQL 005 en el laboratorio local antes del despliegue. [Contrato y pruebas](macronutrientes.md)

La auditoría previa al despliegue confirmó que el protocolo de registros estaba en modo atómico antes de incorporar las columnas de macronutrientes. El cliente habilita su guardado sólo cuando el snapshot confirma el contrato completo. Los guardados compatibles conservan el formato anterior y una edición de gramos ya iniciada conserva el borrador si se cierra el contrato. La guía conserva el orden de verificación, el respaldo y la reversión del despliegue. La propuesta y los precios comerciales conservan su alcance. [Orden exacto y recuperación](macronutrientes-despliegue.md)

El contraste con Gemini real está pendiente de una clave autorizada de un proyecto de prueba. Texto, foto sintética y propuesta de Coach pasaron por el handler con respuestas simuladas. El ensayo de persistencia, revisión y cobertura usa cuentas sintéticas. [Validación y alcance de Gemini](evidence/macronutrientes/gemini-real.md)

## Tercera entrega de diseño · Mi suscripción y landing integradas

El PR #125 se integró en `main` mediante `fc83a93ec22c2726f85eac808a108f6260d68c0b`. Se verificó Vercel Production READY para ese commit, el acceso a la pantalla de inicio de sesión y que la landing mantiene la contratación desactivada. [PR #125](https://github.com/MateoLitrenta/calori-tracker/pull/125) · [Despliegue](https://vercel.com/mateolitrenta-gmailcoms-projects/calori-tracker/7jpJi86ispkdM4S6GrCUWYgbQkmY)

Perfil y la landing permiten comparar Gratis, Pro y Ultra en español e inglés, con selección mensual o anual. Pro tiene precios aprobados de USD 4,99 al mes y USD 35,93 al año. Ultra tiene precios aprobados de USD 9,99 al mes y USD 71,93 al año. El cobro anual es anticipado y ahorra aproximadamente 40 %. Gratis mantiene el registro manual ilimitado, dos solicitudes de IA diarias y acceso a Coach desactivado.

El catálogo Sandbox incorpora las nuevas versiones debajo de los productos vigentes. Calori conserva los vínculos de precios anteriores para suscripciones y cobros históricos. La propuesta SQL y el portal web permanecen limitados al laboratorio. Apple y Google siguen pendientes de integración nativa. Las ventas continúan desactivadas. [Precios, asociaciones y alcance](suscripciones-landing.md) · [Rentabilidad y costes](monetizacion-7a.md) · [Evidencia del PR #125](evidence/subscriptions-landing/README.md)

La conciliación de Paddle Sandbox distingue capturas de renovaciones cubiertas por crédito. La propuesta 010 recuperó el evento firmado de USD 0,00 que estaba pendiente y registró el crédito de USD 5,43 una sola vez. La captura original, la cancelación y el vínculo de RevenueCat conservaron su estado. [Conciliación y pruebas reales](evidence/subscriptions-landing/paddle-reconciliation.md)

El binario iOS de GitHub que agotó el tiempo de lanzamiento abrió la pantalla de acceso al instalarlo en un simulador local limpio. El control de CI ahora usa un dispositivo descartable específico y guarda el resultado de cada fase. Los precios y cuotas se mantienen. El informe proyecta pérdida en los anuales bajo consumo máximo y detalla cómo reducir el coste de IA con los cupos vigentes. [Diagnóstico de iOS](evidence/subscriptions-landing/README.md#investigación-de-ios) · [Riesgo y mitigaciones](monetizacion-7a.md#reducir-el-coste-de-ia-con-las-cuotas-vigentes)

## Retoques visuales · Segunda entrega integrada

El PR #124 se integró en `main` mediante `445c847b31e125605b4ae1979ae508f3a015920b`. Vercel registró el despliegue de Production como READY para ese commit y se comprobó la navegación autenticada por Datos, Perfil e Inicio. El merge conserva el código del candidato revisado `89886a12b662ffeca800b3c242962c729587826e`. El refinamiento parte de `3b7570faa2499d8f4f01390c31f2e74a91419d88`. Abarca el día vacío y con registros de Inicio, la bienvenida y el teclado de Coach, la lectura de cobertura y detalle en Datos y la jerarquía de Perfil. El período de Actividad usa el selector Liquid Glass con foco visible, teclado y objetivos táctiles de 44 px. En Calori Lab para iOS, Coach mantiene el campo por encima del teclado durante el desplazamiento de WebKit y conserva el borrador al cerrarlo. [PR #124](https://github.com/MateoLitrenta/calori-tracker/pull/124) · [Comparativas y laboratorio](evidence/visual-refinement/README.md) · [Despliegue](https://vercel.com/mateolitrenta-gmailcoms-projects/calori-tracker/wHPfHTFP639CKUJJCmAQ6kvqTssk)

La revisión de color del 6 de diciembre restaura verde para déficit y rojizo para superávit en Inicio, Actividad y Datos. Actividad, Datos y Apariencia conservan la continuidad y los controles de sus selectores Liquid Glass. [Revisión de color](evidence/visual-refinement/user-feedback.md) · [Validación de los selectores](evidence/visual-refinement/glass-polish/README.md)

En oscuro, la sidebar y el menú inferior en reposo comparten el degradado, el reflejo superior y el borde translúcido de la fecha seleccionada de Inicio. El menú inferior usa el mismo motor GlassLens de los selectores. BottomNav controla la pulsación, el arrastre, la cancelación y la activación de secciones. El contorno vuelve al material de reposo una vez que se asienta. [Comparativas y validación de la navegación](evidence/visual-refinement/navigation-lens/README.md)

La revisión de llegada de GlassLens mantiene abierta la lente de navegación hasta el contacto y usa la compresión del mismo resorte antes de devolver la pintura naranja de reposo. El calendario superior de Inicio usa esa lente sobre los siete botones existentes. Los selectores de Actividad, Datos y Apariencia conservan su recorrido. [Comparativas a velocidad normal y validación](evidence/visual-refinement/glass-arrival/README.md)

Los retoques estéticos menores quedan como deuda visual no bloqueante para revisar antes del lanzamiento. El cierre de la entrega permite avanzar a suscripciones y landing con las ventas desactivadas. [Plan de entregas](plan-visual-y-nutricion.md)

## Retoques visuales · Primera entrega integrada

El PR #123 se integró en `main` mediante `3b7570faa2499d8f4f01390c31f2e74a91419d88` y Vercel Production registró el despliegue READY para ese commit. [PR #123](https://github.com/MateoLitrenta/calori-tracker/pull/123) · [Despliegue](https://vercel.com/mateolitrenta-gmailcoms-projects/calori-tracker/2zt1CarxfBaXUDKuE8mJx41ZCCVt)

Las vistas de carga de Inicio, Coach, Datos y Perfil siguen la composición de la pantalla que se está abriendo. Datos conserva espacio después de su última tarjeta de Actividad o Comparación. La navegación y los selectores comparten colores de selección para fondo, texto y borde en cada tema. Semana/Mes/Año y Apariencia incorporan Liquid Glass UI 3.1.5 con selección por teclado y una alternativa opaca. [Comparativas y laboratorio](evidence/visual-foundation/README.md) · [Versión y licencia de la lente](../src/vendor/liquid-glass/README.md)

El plan separa el refinamiento de las cuatro pantallas, el teclado de Coach, el color y la cobertura del balance, la gestión de suscripciones y los precios públicos, los macronutrientes y el código de barras. Las ventas continúan desactivadas y la configuración móvil y SQL conserva su alcance local. [Plan de entregas](plan-visual-y-nutricion.md)

## Etapa 8A · Base móvil de laboratorio aprobada y cerrada

El PR #122 incorpora Calori Lab para Android e iOS con Capacitor, acceso directo, retornos PKCE y transporte hacia el laboratorio local. El gateway usa los handlers de Calori con Supabase local y respuestas de IA simuladas. El código aprobado es `9aed2d291e12aabadabe3ee2a089d65774170d52`. Las ventas permanecen desactivadas. [PR #122](https://github.com/MateoLitrenta/calori-tracker/pull/122) · [Guía del laboratorio](mobile-foundation-8a.md)

En el Pixel 8 y el iPhone 17 Pro se verificaron el acceso y el aislamiento entre cuentas sintéticas, los enlaces originales de confirmación y recuperación desde Mailpit con la app cerrada, y las correcciones de teclado, área segura y barra inferior. Android conservó la sesión en tres reaperturas tras el cierre inmediato y permaneció desconectado al reabrir después de cerrar sesión. Aprobaron la CI móvil y la de esquema del candidato revisado. [Informe final y capturas](evidence/mobile-8a/closeout-macos.md)

Quedan pendientes los dispositivos físicos, la entrega externa de correo, la integración nativa de fotos, avatares, cámara, galería y micrófono, y las compras de Apple y Google. La configuración móvil y las propuestas SQL conservan su alcance de laboratorio local. La publicación en tiendas corresponde a una entrega posterior.

## Etapa 7C.2 · Asociación de Paddle con RevenueCat en Sandbox

La etapa parte de `main` después de integrar el PR #120 en `b2ea4544bfa0809e5055ff6ecb2eabf72cbfd491`. Una cola privada asocia las suscripciones Paddle Sandbox confirmadas con el mismo UUID comercial y el precio vinculado a la compra. El ejecutor local toma un trabajo por suscripción y reintenta sobre la misma identidad hasta registrar la confirmación de RevenueCat. Calori conserva el cálculo de acceso y cuotas en el servidor. Las ventas siguen desactivadas. [Configuración, comandos y evidencia](paddle-revenuecat-7c2.md)

El 5 de diciembre RevenueCat Sandbox asoció la suscripción Pro mensual existente de G al UUID comercial correcto. La repetición produjo cero peticiones adicionales y conservó el intento original. En la copia local del respaldo 7C.1, G conservó su vigencia y consumo, F siguió excluida por reembolso y la cuenta de control E conservó Free. El PR #121 se integró en `main` como `90d20b94043f04095c177d165812fee7d1071fb9` y 7C.2 quedó cerrado. RevenueCat y la propuesta SQL `008` permanecen limitados al laboratorio; no se aplicó SQL al Supabase remoto. [Evidencia del ensayo real](paddle-revenuecat-7c2.md#evidencia-de-7c2) · [PR #121](https://github.com/MateoLitrenta/calori-tracker/pull/121)

## Etapa 7C.1 · Pagos web en Paddle Sandbox cerrado

El PR #120 quedó integrado en `main`. El checkout del laboratorio recibe una única línea recurrente, verifica el precio del catálogo y vincula la transacción a la cuenta autenticada. Perfil abre el portal de Paddle para la cuenta vinculada. La comparación y el panel vacío de Coach Free explican los beneficios disponibles en español e inglés. [PR #120](https://github.com/MateoLitrenta/calori-tracker/pull/120) · [Guía del laboratorio](paddle-sandbox-7c1.md)

El ensayo en la Mac del 4 de diciembre confirmó las cuatro compras, un rechazo, el aislamiento y las cancelaciones inmediata y programada. Una renovación adelantada se cobró en Sandbox y quedó ignorada por Calori. Paddle también aprobó una devolución de USD 6,52 por toda la compra con un ajuste identificado como `partial`. [Evidencia del ensayo](evidence/commercial-7c1/README.md)

El candidato separa el calendario de Paddle de los períodos pagados. Una renovación capturada puede sustituir la cobertura efectiva anterior del mismo vínculo y conservar sus fechas de pago y el consumo existente. Para reconocer una devolución completa, concilia los importes aprobados por línea, moneda e impuestos y revoca únicamente la cobertura del pago devuelto. Las propuestas `006` y `007` se aplican sobre el laboratorio desechable y permiten recuperar por ID un evento ignorado tras releer la API oficial, con auditoría separada del evento original. [Propuestas comerciales](../supabase/proposals/commercial-v7-a) · [Guía y comprobaciones pendientes](paddle-sandbox-7c1.md)

La CI del candidato corregido `e82606ced91accb0f2b7de3769edcca5d06659a4` pasó. El 5 de diciembre el laboratorio retenido releyó Paddle Sandbox y aplicó primero la renovación original y luego la devolución de USD 6,52. Ambas recuperaciones devolvieron `duplicate` al repetirlas. Se conservaron los eventos originales, una auditoría por evento y las cuotas. [CI del candidato](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47491425014) · [Evidencia de la retoma](evidence/commercial-7c1/README.md#retoma-del-respaldo-en-macos)

El ensayo concluyó con una renovación adelantada nueva aplicada por webhook y un ajuste `full` aprobado sobre otra compra sintética. Calori conservó una sola cobertura Pro y una unidad de cuota ya consumida, revocó únicamente el pago devuelto y verificó el aislamiento de la cuenta Free. Se revocó la clave temporal, se desactivó el destino y se cerró el túnel. El respaldo local conserva el ensayo. [Resultados del cierre](evidence/commercial-7c1/README.md#nuevas-entregas-de-paddle-sandbox)

Preview y Production conservan las ventas desactivadas. Quedan pendientes la política de prorrateo y la validación económica. Las compras de Apple y Google se reservan para entregas posteriores.

## Etapa 7B · Experiencia comercial Liquid Glass integrada

El PR #120 integró Mi suscripción en Perfil, con plan, facturación, vigencia y consumo diario, mensual, de fotografías y dictados. La comparación muestra Free, Pro y Ultra en español e inglés. El importe anual, el equivalente mensual y el ahorro se calculan desde los precios del catálogo autenticado. [PR #120](https://github.com/MateoLitrenta/calori-tracker/pull/120) · [Catálogo y transición](monetizacion-7a.md)

Los avisos aparecen al intentar usar una capacidad que el plan no incluye o al recibir un límite confirmado por el servidor. Se conserva el registro manual y la consulta de conversaciones, historial y objetivos previos. La capa compartida descarta lecturas de otra cuenta, agrupa actualizaciones y conserva el estado desactivado separado de Free. El catálogo de revisión se sirve en un laboratorio sintético. [Recorrido, capturas y video](evidence/commercial-7b/README.md)

Quedan pendientes la validación económica por plan y cohorte, la aprobación de la transición y la planificación avanzada estructurada de Ultra. La publicidad sigue en evaluación, sujeta a privacidad, rentabilidad y retención. [Modelo económico y roadmap](monetizacion-7a.md)

## Etapa 7A · Arquitectura comercial integrada

El PR #120 incorporó catálogo y suscripciones, permisos y reservas de cuotas, y telemetría de Gemini con un modelo económico. La monetización se entrega desactivada. Las migraciones de 7A están en propuestas para PostgreSQL aislado. [PR #120](https://github.com/MateoLitrenta/calori-tracker/pull/120) · [Especificación comercial y transición](monetizacion-7a.md) · [Propuestas SQL](../supabase/proposals/commercial-v7-a)

Las pruebas focalizadas cubren el esquema vigente con datos preexistentes, planes Free, Pro y Ultra, concurrencia, UTC, reintentos, devolución de cupo, expiración, acceso directo y conservación de registros y objetivos. El modelo económico estima margen positivo bajo los supuestos centrales y pérdidas con uso intensivo a cupo máximo. [Validación de 7A](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47339381218)

## Internacionalización · Coach bilingüe 6B.3 publicado

El Coach usa español e inglés en conversaciones nuevas, observaciones, tarjetas, dictado, propuestas de registro y gestión de objetivos. Cambiar el idioma desde Perfil conserva el hilo, la posición de lectura, los borradores y las confirmaciones pendientes de esa cuenta. Los mensajes anteriores conservan su texto. Los objetivos múltiples se revisan y confirman por separado. Las consultas de progreso usan la misma evidencia de actividad y fechas en ambos idiomas. El candidato de #119 aprobó el ensayo aislado con diez solicitudes reales a Gemini antes de su integración. [PR #119](https://github.com/MateoLitrenta/calori-tracker/pull/119) · [Contratos y pruebas](../tests/coach-language.test.mjs) · [Casos de objetivos](../tests/coach-goal-language.test.mjs)

La API admite `es` y `en` y conserva español al omitirse el campo. Las explicaciones de estimaciones de comidas, fotos y entrenamientos usan el idioma elegido al iniciar la solicitud. El dictado pide conservar las palabras y el idioma que se oyen. Las pruebas simularon Gemini para el balance, las propuestas, las estimaciones y la transcripción. Los recorridos de foto y dictado en Chrome y WebKit utilizaron una imagen sintética, un micrófono simulado y una transcripción suministrada en el otro idioma. [Casos del cliente](../tests/ai-transport.test.mjs) · [Ensayo con autenticación local](../scripts/staging/coach-goals-real-auth.mjs)

Las siete escenas de la landing inglesa se capturaron desde la interfaz en inglés. Hay 52 variantes WebP entre escenas y recortes, densidades y temas. El ensayo de primera carga comprobó una sola descarga del hero elegido en 24 combinaciones de Chrome y WebKit. [Rendimiento, dos capturas y recorrido en video](evidence/i18n-coach-6b-3/README.md)

Los objetivos siguen suspendidos en Preview. Su revisión funcional utiliza el laboratorio aislado. El entorno disponible usa un proveedor sintético. Quedan pendientes la calidad de las respuestas de Gemini real, la precisión de estimaciones visuales y dictados reales, la validación conversacional exhaustiva y las verificaciones internacionales de zona horaria, unidades, SEO y correos transaccionales, incluida la recuperación y sus destinos de retorno. [Seguimiento internacional](internacionalizacion-6b.md)

## Internacionalización · Pantallas internas 6B.2 aprobadas técnicamente

Inicio, Datos y Perfil están disponibles en español e inglés en el PR #119. Inicio traduce el balance, los hábitos, el calendario, el historial y el ciclo completo de comidas y entrenamientos. Datos traduce gráficos, ejes, comparativas y explicaciones de cobertura. Perfil incorpora datos personales, peso registrado y base, objetivo energético, logros, historial, cuenta y gestión de datos. [PR #119](https://github.com/MateoLitrenta/calori-tracker/pull/119) · [Catálogos](../src/i18n)

La interfaz traduce las categorías al mostrarlas. Por ejemplo, la opción «Lunch» guarda `Almuerzo`, «Gym» guarda `Gimnasio` y «Calorie deficit» guarda `Déficit`. Los nombres, las descripciones y las notas libres se conservan literalmente. Peso, altura y distancia admiten coma y punto decimal y se convierten a números al guardar. Las fechas de almacenamiento, unidades, cálculos y reglas de agrupación siguen usando los mismos contratos. [Registros](../src/i18n/records.ts) · [Formatos compartidos](../src/i18n/language.ts)

El laboratorio comprobó cambio de idioma durante la edición, equivalencia de métricas y aislamiento entre cuentas. En Datos, el período y el detalle seleccionado se recuperan al volver desde el selector de Perfil en la misma cuenta. Las comprobaciones de logros utilizaron objetivos sintéticos locales. [Recorridos y seis capturas](evidence/i18n-internal-6b-2/README.md)

Para 6B.3 quedan el Coach bilingüe, sus conversaciones, prompts e interpretación de objetivos en inglés y las capturas comerciales de la landing. Los textos libres devueltos por el estimador se muestran en su idioma original. Continúa pendiente comprobar un correo real de recuperación y los destinos de retorno autorizados del proveedor. [Inventario](internacionalizacion-6b.md)

## Internacionalización · Acceso y navegación 6B.1 aprobada técnicamente

El PR #119 incorpora registro, inicio de sesión, recuperación de contraseña y los cuatro pasos del onboarding en español e inglés. La navegación privada en escritorio y móvil, los estados de carga, los errores de acceso y la confirmación de cierre de sesión usan el idioma elegido. Perfil comparte con la landing el selector Automático, Español y English, junto a Apariencia. El atributo `lang` acompaña al idioma visible también en las rutas privadas. Las etiquetas del onboarding se traducen en pantalla y el perfil sigue guardando los valores originales. [PR #119](https://github.com/MateoLitrenta/calori-tracker/pull/119) · [Catálogos por dominio](../src/i18n)

El laboratorio completó ocho recorridos en Chrome y WebKit con cuentas sintéticas, en Claro y Oscuro, a 320, 390 y 1440 px. El cambio de idioma conservó la sesión y los campos en edición. La recuperación cubrió el retorno válido, el enlace vencido y el guardado de una nueva contraseña. Queda pendiente verificar la entrega real de correo y los destinos de retorno habilitados por el proveedor. [Resultados y tres capturas](evidence/i18n-access-6b-1/README.md)

La CI del candidato `e7eefcbd8edd5e5f79fe0790eb1926e280e7624a` aprobó 931 regresiones, 14 pruebas de esquema y 5 del ensayo autenticado. [CI de 6B.1](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47113441733)

## Internacionalización · Landing bilingüe de la etapa 6A

Calori incorpora una landing en español e inglés con diccionarios tipados y `Intl` para números, fechas y plurales. La navegación pública ofrece «Automático», «Español» y «English». En Automático usa español si el idioma principal del navegador empieza por `es` e inglés en los demás casos. La preferencia manual se guarda en el navegador. El HTML inicial y React usan el mismo idioma. Los llamados a la acción y las anclas funcionan mediante enlaces nativos desde el HTML inicial. El selector queda operativo al montar React. [Evidencia y rendimiento](evidence/i18n-landing-6a/README.md)

## Liquid Glass · Landing 1.1 integrada

El PR #118 se integró en `main` como `f1cebdae9fd65b4b85f35d5b2a7de2c55d0a3603`. La última CI de esa etapa aprobó 910 pruebas de regresión, 14 de esquema y 5 del ensayo autenticado. [PR #118](https://github.com/MateoLitrenta/calori-tracker/pull/118)

El refinamiento del PR #118 parte del candidato `47e33fc74bdac7c3239728298a685f6971d41a9d`. La página usa recortes de la aplicación capturados a DPR 2 con datos sintéticos y ajusta la composición del hero, el registro inteligente y las demostraciones del Coach. La navegación persistente marca la sección consultada y centra el contenido que entra en pantalla. En secciones largas alinea el título por debajo del menú. Las comparativas muestran la llegada de las anclas, los recortes a su tamaño real y el protocolo de rendimiento. [PR #118](https://github.com/MateoLitrenta/calori-tracker/pull/118) · [Comparativas y medición](evidence/liquid-glass-landing-1-1/README.md)

## Liquid Glass · Landing pública

La landing traslada los materiales de Calori a una página pública que muestra la aplicación actual con capturas de datos sintéticos. El recorrido conecta registro por texto, foto y voz, Coach, entrenamiento, objetivos y evolución. Las preguntas frecuentes explican cómo revisar las estimaciones antes de guardar. «Empezá gratis» abre `/register` e «Iniciar sesión» abre `/login`. [Sistema geométrico](design-system-geometria.md) · [Capturas, video y pruebas de la landing](evidence/liquid-glass-landing/README.md)

## Liquid Glass · Perfil 5.1 publicado

El PR #117 se integró en `main` como `f2e206f10241519903c1c45ccd24ae0532e0484f` y su despliegue Production está READY. La CI del candidato aprobado pasó 905 pruebas de regresión, 14 de esquema y 5 del ensayo autenticado. Navegación, Inicio, Coach, Datos y Perfil están publicados. [PR #117](https://github.com/MateoLitrenta/calori-tracker/pull/117) · [CI del candidato](https://github.com/MateoLitrenta/calori-tracker/actions/runs/46891288701) · [Despliegue de Perfil](https://vercel.com/mateolitrenta-gmailcoms-projects/calori-tracker/8CNLD1goBCesCdJKPzYyKYxp5mY4)

Perfil compacta la tarjeta personal en escritorio y reúne la explicación del gasto con las métricas. «Mi objetivo» permite consultar y editar la preferencia energética del perfil. Logros y objetivos acerca el total al título y destaca el objetivo cumplido cuya fecha de fin es la más reciente de la cuenta. [PR #117](https://github.com/MateoLitrenta/calori-tracker/pull/117) · [Orden del historial](../server/coachGoals.ts) · [Evidencia de Perfil 5.1](evidence/liquid-glass-perfil-5-1/README.md)

Cambiar la preferencia ajusta la recomendación diaria que ya calcula Calori. Déficit resta 400 kcal al gasto estimado, Mantenimiento usa el gasto y Superávit suma 300 kcal. El guardado actualiza el perfil de la cuenta y conserva sus registros. Coach recibe `profile.goal` y `today.target` actualizados en las consultas nuevas. Inicio recibe el perfil actualizado y su lectura sigue mostrando consumo, gasto y balance. [Cálculo de la recomendación](../src/utils/helpers.ts) · [Guardado del perfil](../src/hooks/useAppStore.ts) · [Contexto de Coach](../src/utils/coachContext.ts) · [Lectura de Inicio](../src/components/DailyPanel.tsx)

La preferencia energética reside en el perfil. Si se consulta el total `target` del agregador para fechas pasadas, la recomendación se recalcula con la preferencia vigente. Los paneles históricos de Inicio y Datos muestran consumo, gasto estimado y balance. Los resultados deportivos cerrados se guardan por separado con la meta vigente al cierre, el conteo final, la cobertura, el porcentaje y el estado. El cierre utiliza pasos o sesiones de entrenamiento del período. [Perfil y registros diarios](../src/types/index.ts) · [Agregación de fechas](../src/utils/helpers.ts) · [Cierres materializados](../supabase/migrations/20261201131600_coach_goal_lifecycle.sql)

### Pendientes de futuras etapas

- **Suscripciones.** Plan actual, gestión de la suscripción, beneficios y límites del Coach, cambio de plan y renovación.
- **Preparación para el lanzamiento.** Ayuda y soporte, preguntas frecuentes, política de privacidad, términos y condiciones, eliminación completa de cuenta y exportación de datos personales.
- **Aplicación móvil.** Recordatorios y notificaciones, Apple Health y Health Connect.
- **Internacionalización.** Idiomas, unidades de medida y adaptación regional.
- **Futuras mejoras.** Peso objetivo e integraciones deportivas adicionales.
- **Auditoría global.** Unificar la metodología energética entre Inicio, Datos y Coach. Las diferencias vigentes de cobertura y períodos se documentan en Datos 4.1.

## Liquid Glass · Etapa 5 de Perfil

Identidad y datos personales abren Perfil con el peso vigente y su fecha de medición. El peso base para estimaciones tiene su propia lectura. Logros y objetivos sigue en una superficie de ancho completo, con total e historial por mes y año. Apariencia y Cuenta y seguridad comparten una superficie. Gestión de datos conserva su acceso separado y su confirmación. La carga usa la misma composición. [Sistema geométrico](design-system-geometria.md) · [Evidencia y recorrido de Perfil](evidence/liquid-glass-perfil-5/README.md)

La etapa parte del PR #116, integrado en `main` como `9570031df24a70fdf1c6a9b4016b2025ce6c91a6` y publicado en Production con estado READY. Navegación, Inicio, Coach y Datos están publicados. La última CI de Datos aprobó 903 pruebas de regresión, 14 de esquema y 5 del ensayo autenticado. [PR #116](https://github.com/MateoLitrenta/calori-tracker/pull/116) · [Despliegue de Datos](https://vercel.com/mateolitrenta-gmailcoms-projects/calori-tracker/EdmDXSa8BQarbhdiFbCPcivCpFeF) · [CI de Datos](https://github.com/MateoLitrenta/calori-tracker/actions/runs/46877597260)

## Liquid Glass · Datos 4.1 y metodología energética

El gasto diario estima la TMB con el peso vigente en esa fecha, la altura y la edad. La TMB redondea `10 × peso en kg + 6,25 × altura en cm − 5 × edad`, con un ajuste de `+5` para Masculino y `−161` para Femenino. El gasto redondea la suma de esa TMB, `0,04 kcal × pasos` redondeadas y las calorías registradas en entrenamientos. Pasos y entrenamientos pueden solaparse. [Cálculo diario](../src/utils/helpers.ts) · [Peso por fecha](../src/utils/profileWeight.ts)

- **Datos 4.1.** El resumen principal, los grupos de Mes y Año y las diferencias entre períodos usan fechas con comidas para las tres medias. La vista semanal muestra por separado el gasto de los días con actividad y sin comidas. El gasto sobre todos los días energéticos queda como dato complementario. El cero de una comida registrada cuenta en la muestra. [Estadísticas de Datos](../src/utils/chartStats.ts)
- **Inicio.** Tu actividad informa un balance provisional del período cuando hay pasos o entrenamientos en fechas sin comidas. Esas fechas aportan gasto y cero calorías registradas al cálculo. Inicio divide el saldo acumulado ya redondeado por la cantidad de días energéticos hasta hoy y redondea el resultado. El detalle diario identifica la falta de comidas. [Resumen de Inicio](../src/utils/historyPresentation.ts) · [Detalle diario](../src/components/DailyPanel.tsx)
- **Coach.** Las tarjetas recientes consultan los últimos siete días locales, incluido hoy. El análisis de hábitos usa ventanas móviles de 7, 14 o 30 días. La ingesta media usa días con comidas. El detalle histórico por fecha muestra gasto si hay comidas, pasos positivos o un entrenamiento. En la tarjeta específica de hoy, el gasto puede limitarse a la TMB cuando el día está vacío. La ingesta y el balance de esa tarjeta quedan sin valor si faltan comidas. [Contexto por fecha](../src/utils/coachContext.ts) · [Tarjetas](../src/utils/coachCardMetrics.ts) · [Ventanas de hábitos](../src/utils/habitInsights.ts)

El contexto diario en texto de Coach todavía envía ingesta cero y un saldo numérico cuando no hay comidas. La API también envía las métricas oficiales, que deben prevalecer para las respuestas numéricas. La divergencia está en los datos enviados al modelo. Su efecto en una respuesta queda pendiente de verificación. [Contexto en texto](../src/utils/helpers.ts) · [Contrato de métricas de Coach](../api/ai/chat.ts)

El caso sintético del 2 de diciembre de 2026 da 2.380 consumidas, 2.626 de gasto comparable y −246 de balance en diciembre, en kcal/día. La semana del 30 de noviembre da 2.550, 2.846 y −296. El gasto complementario es de 2.206 kcal/día en diciembre y de 2.493 en la semana. Los registros del día actual pueden estar incompletos. Las diferencias frente al período anterior se obtienen de las medias redondeadas de cada período. [Caso de regresión](../tests/chart-stats.test.mjs) · [Capturas de Datos 4.1](evidence/datos-4-1/README.md)

## Liquid Glass · Etapa 4 de Datos

La primera entrega partió del merge del PR #115 y conservó las reglas de cálculo de esa base. El rediseño abarcó el selector Semana/Mes/Año, la lectura del balance y la cobertura, el gráfico de consumo y gasto con detalle seleccionable, la actividad física y la comparación con el período anterior. [Sistema geométrico](design-system-geometria.md) · [Evidencia y recorrido de Datos](evidence/liquid-glass-datos-4/README.md)

## Coach 3F.5 · Continuidad de decisiones publicada

Cuando una meta activa coincide con la actividad y el período solicitados, Coach mantiene una decisión pendiente con la meta solicitada y la versión vigente. La tarjeta y las respuestas escritas permiten elegir entre modificar, crear otra meta o cancelar. «Sí» conserva los datos y vuelve a preguntar cuál de las opciones elegís. La decisión se mantiene al navegar en la misma sesión del Coach. Una conversación nueva, el cambio de cuenta o la recarga completa empiezan sin decisiones pendientes.

La referencia de la decisión caduca en 30 minutos. El servidor verifica la cuenta y la conversación asociadas y vuelve a leer los objetivos antes de preparar la propuesta. La confirmación posterior usa la comprobación de propiedad, alcance y versión del guardado de objetivos. La resolución de la decisión no consulta a Gemini. [Protocolo de validación con Gemini real](coach-3f1-validation-and-rollout.md#ensayo-local-con-gemini-real)

## Coach 3F.4 · Ajustes finales publicados

Coach interpreta cantidades adicionales, expresiones personales de intención y plazos relativos. «Este mes» toma el mes calendario. «Antes de fin de mes» abarca desde hoy hasta el último día del mes, inclusive. Si ya hay una meta activa para la misma actividad y período con otra cantidad, Coach pide elegir entre una nueva y modificar la existente. La respuesta breve retoma esa aclaración inmediata. «Quiero crear un nuevo objetivo» inicia una solicitud con sus propios datos. Cada operación requiere confirmación. Las tarjetas conversacionales incorporan los controles concéntricos de Liquid Glass. [Protocolo de validación con Gemini real](coach-3f1-validation-and-rollout.md#ensayo-local-con-gemini-real)

## Coach 3F.3 · Interpretación y recuperación publicada

Coach distingue las solicitudes de preparar objetivos de los pedidos de registrar una actividad realizada. Resuelve lo inequívoco en el servidor y puede usar el JSON de la misma consulta a Gemini para interpretar otras formulaciones. Cada propuesta semántica requiere citas del usuario que respalden su actividad, cantidad y período. La confirmación la redacta el servidor a partir de las propuestas validadas. «Me los pasás» recupera las tarjetas que siguen abiertas en la conversación actual, sin pedir otra respuesta al proveedor.

## Coach 3F.2 · Creación conversacional publicada

Coach reconoce solicitudes de objetivos con la actividad, la cantidad y el período en distinto orden. Puede conservar los datos explícitos entre turnos de una misma solicitud y preguntar por el próximo dato faltante. Cada propuesta tiene su propia edición, descarte y confirmación. Al crear una meta, la conversación reserva las tarjetas de progreso para consultas que las piden.

## Coach 3F.1 · Verificación final

El PR #115 distingue un resultado por debajo de la meta según los registros de Calori de un cierre con evidencia insuficiente. Conserva la cobertura y el resultado materializado. [Política de cierre](coach-3f-goals-and-achievements.md) · [Validación y despliegue](coach-3f1-validation-and-rollout.md)

## Coach 3F · Objetivos y logros publicados en Production

El PR #115 se integró en `main` con el merge `4e50f6a45596b45c23fa0d68b2f7f515b976c446` y su despliegue Production está READY. La validación anterior a la publicación aprobó 899 pruebas de regresión, 14 de esquema y 5 del ensayo autenticado. Las Previews mantienen los objetivos suspendidos y la protección de acceso de Vercel. [PR #115](https://github.com/MateoLitrenta/calori-tracker/pull/115) · [CI del candidato aprobado](https://github.com/MateoLitrenta/calori-tracker/actions/runs/46765821262)

Coach 3F incorpora creación manual, objetivos deportivos específicos, propuestas independientes en Coach y un historial en Perfil. El cierre del período se calcula con los registros de la cuenta y preserva el resultado verificable. La migración se ensayó sobre un PostgreSQL aislado. [Calendario, alcance y plan de migración](coach-3f-goals-and-achievements.md)

## Liquid Glass · Coach 3E integrado

El PR #114 se integró en `59bb9b52`. El compositor de escritorio conserva su posición durante la carga inicial, la consulta de objetivos y la bienvenida. Al iniciar una conversación se desplaza al pie con el mismo campo de escritura. La observación de bienvenida adopta la geometría y los materiales de Inicio, con la métrica, el período y las acciones en la misma tarjeta. [Comparativa y pruebas](evidence/liquid-glass-coach-3e/README.md)

## Liquid Glass · Coach 3C.1 y objetivos integrados

El PR #114 incorpora objetivos con progreso real, menú de fotos y cámara de Calori, y un indicador de la señal del micrófono calculado en el dispositivo. Coach restaura su posición de lectura antes del primer pintado y reserva más alto para el hilo en los estados compactos del compositor. [Evidencia y recorrido de revisión](evidence/liquid-glass-coach-3c1/README.md)

## Liquid Glass · Coach 3C integrado

Las propuestas de comidas y entrenamientos permiten leer los valores, revisar los cambios y confirmar desde una misma tarjeta. El recibo llega tras el guardado y permite abrir cada registro por cuenta, fecha, tipo e identificador. La revisión incluye un lote de comidas homónimas, fallos y reintentos, teclado y fotografías sintéticas. [Auditoría, comparativas y recorrido de Coach 3C](evidence/liquid-glass-coach-3c/README.md)

## Liquid Glass · Coach 3B integrado

El compositor reúne escritura, foto y dictado. Las consultas breves comparten fila con los controles y los borradores extensos ganan ancho. El dictado distingue permiso, grabación, finalización y transcripción. Una toma interrumpida libera el micrófono y permite volver a grabar. El borrador sin enviar vuelve al navegar entre pestañas de la misma cuenta y fecha.

La integración de 3B corresponde a `250c6d0d` (PR #113). La revisión usó servicios sintéticos y partió del merge de Coach 3A, `e3d51bc3`. [Exploración, diagnóstico de audio, pruebas y recorrido personal](evidence/liquid-glass-coach-3b/README.md)

## Liquid Glass · Coach 3A integrado

La bienvenida da prioridad a la observación calculada para la cuenta, su evidencia y las preguntas completas. Durante una conversación, la observación se pliega y las respuestas ordinarias se leen en una columna editorial. El historial muestra la fecha consultada y permite regresar a hoy mediante teclado. La confirmación de registros y objetivos sigue su recorrido existente.

La propuesta parte del merge de Inicio 2F (`ecc27b5f`). La revisión incluye perfiles sintéticos, tres exploraciones visuales, comparativas y recorridos de lectura en Chrome y WebKit. Las siguientes etapas de Coach corresponden al compositor (3B), las respuestas estructuradas (3C) y los objetivos y observaciones (3D).

[Auditoría, pruebas y recorrido de Coach 3A](evidence/liquid-glass-coach-3a/README.md)

## Liquid Glass · Inicio 2F integrado

Inicio combina acciones principales en cápsula, controles compactos y curvas interiores derivadas de la separación al borde. La junta entre calendario y balance permanece recta. Registros, Hábitos, Tu actividad y los diálogos utilizan los mismos roles geométricos.

[Sistema geométrico](design-system-geometria.md) · [Auditoría, comparativas y recorrido de revisión](evidence/liquid-glass-home-2f/README.md)

## Liquid Glass · Inicio 2E.5 integrado

La fecha del calendario superior y el selector Semana/Mes/Año comparten una selección ámbar con un único contorno. El lateral conserva los destinos y reúne Tema visual y Cerrar sesión como controles secundarios. La salida manual desde lateral, Perfil, onboarding y recuperación de perfil pide confirmación. Cancelar devuelve el foco al disparador. Un fallo mantiene la cuenta abierta y ofrece el reintento en el mismo diálogo.

[Comparativas ampliadas, validación y recorrido de revisión](evidence/liquid-glass-home-2e-v5/README.md)

## Liquid Glass · Inicio 2E.4 en Draft

El ajuste final de Inicio concentra la luz en los bordes de los controles en Oscuro. El selector de escala, «Hoy» y la navegación comparten el mismo acabado neutro. El mes seleccionado en Año toma un tinte ligero que permite leer sus marcas sobre la misma base que sus vecinos. Las superficies de lectura y los formularios conservan fondos sólidos.

[Materiales, comparativas y recorrido de revisión](evidence/liquid-glass-home-2e-v4/README.md)

## Liquid Glass · Inicio 2E, tercera iteración

Semana y Mes vuelven a mostrar la intensidad del déficit y del superávit en la superficie de cada fecha. El contorno naranja permite seleccionar un día y seguir leyendo su balance. Año utiliza la posición y la altura de cada marca diaria para comparar meses y conserva las medias existentes. La revisión personal del #110 sigue pendiente.

[Comparativas de las tres iteraciones, pruebas y recorrido de revisión](evidence/liquid-glass-home-2e-v3/README.md)

## Liquid Glass · Inicio 2E, segunda iteración

El #110 reúne los períodos y el detalle diario bajo «Tu actividad». Las fechas se leen en una cuadrícula continua con balances firmados. El vidrio se concentra en el selector, la navegación temporal y la fecha consultada. Año muestra los días realmente registrados de cada mes y el balance diario toma una superficie neutra.

[Exploración, decisiones y recorrido de revisión](evidence/liquid-glass-home-2e-v2/README.md)

## Liquid Glass · Inicio 2E, primera iteración

La etapa partió del merge de #109, `fb104d6c30832997e85f5e8fa8b211a0fafb162a`. Tu actividad conserva el selector y la navegación de fechas. Las fechas sin registros y futuras tienen marcas distintas, y el naranja indica la selección sin cubrir el balance. En escritorio, el resumen de Semana y Mes se lee junto al calendario, con el detalle diario al lado.

[Decisiones, comparativas y recorrido de revisión](evidence/liquid-glass-home-2e/README.md)

## Liquid Glass · Inicio etapa 2D integrada en el PR #109

La rama parte del candidato de #108, `965334e8f008b23e5a3af8fb6af6f3da07a5b733`. Detalle, confirmaciones, peso y avisos de Inicio toman el material de 2C. Editar usa el naranja de Calori y las acciones destructivas conservan el rojo de peligro. Se mantiene la confirmación explícita y el peso aplicable por fecha.

[Decisiones, evidencia y recorrido de revisión](evidence/liquid-glass-home-2d/README.md)

## Liquid Glass · Inicio etapa 2C integrada en el PR #108

La rama parte de `5ff742305c9bb8b0fbc2ea5639aeea2dc0143370`, merge de #107 que incorpora el peso por fecha de #106. Las altas y ediciones de comida y ejercicio y el calendario «Elegir fecha» toman los radios, el borde óptico y el naranja de Inicio. Los campos se mantienen sólidos y la ubicación de las acciones en móvil conserva la protección del teclado.

[Decisiones, evidencia y recorrido de revisión](evidence/liquid-glass-home-2c/README.md)

## Liquid Glass · Inicio etapa 2B

La rama parte del merge de #104 en `bf7fe5515a5f27edb2686c088c0110994d58e5b9`. Registros agrupa las filas en una superficie sólida. Hábitos incorpora tarjetas compactas con blancos táctiles de 44 px. Tu actividad lleva las curvas y el borde de Inicio al selector, calendarios y superficies de detalle. La navegación y la composición superior de Inicio 2A se conservan.

[Decisiones, comparativas y recorrido de revisión](evidence/liquid-glass-home-2b/README.md)

## Liquid Glass · Inicio etapa 2A integrada en el PR #104

La etapa parte del merge de navegación Liquid Glass del PR #103, `cee76612a4352e82f626fc4eaf2951998f792e9c`. El encabezado de Inicio enlaza con un panel redondeado para el calendario semanal y el balance. La superficie de lectura es sólida y usa el borde óptico y la sombra de la navegación. La selección del día y el botón Agregar comida toman el naranja de Calori. Las dos acciones conservan su disposición responsive y sus formularios.

[Decisiones, comparativas y verificación](evidence/liquid-glass-home/README.md)

La revisión del candidato `27f20caffeb976e57c4beffaa79a606d0c993184` aprobó la composición de Inicio 2A. El mismo PR integró una separación inferior adicional de 12 a 16 px para la cápsula móvil. El área segura sigue a cargo del navegador. Las reservas de contenido y avisos toman la altura y el nuevo margen de la cápsula.

[Mediciones y recorrido de revisión en Safari](evidence/liquid-glass-home/ajuste-altura-nav/README.md)

## Liquid Glass · Ajuste de Perfil integrado en el PR #103

Sobre el candidato `397a5d258c39c1cfc4309d28626bbd93fe201d4f`, Perfil móvil incorpora la reserva inferior al área desplazable. El margen anterior recortaba las tarjetas justo antes de la cápsula. Ahora sus superficies pueden pasar detrás del vidrio y la reserva deja espacio para el último control y su foco.

[Diagnóstico, comparativas y regresiones](evidence/liquid-glass-navigation/ajuste-perfil/README.md)

## Liquid Glass · Refinamiento final de material integrado en el PR #103

La revisión de `3a61032d73b1bb674efb4f958bb909d4c246732f` aprobó el arrastre, los radios y la selección naranja. La última iteración deja pasar más fondo por el vidrio, en especial en la cápsula en Claro. Reduce el desenfoque y concentra el reflejo en el borde superior. El lateral sigue en su columna y el contenido de Inicio pasa por debajo de la cápsula durante el desplazamiento.

[Comparativas, alcance y recorrido de revisión](evidence/liquid-glass-navigation/iteracion-final/README.md)

## Liquid Glass · Iteración 2 de navegación integrada en el PR #103

Base del PR #102, `80c9a1500b68d877e1de5c57c4f6eae8f7a431fa`. La propuesta aplica material neutro translúcido y selección naranja a la cápsula inferior móvil y la barra lateral. El acabado parte de los colores de Fitness Moderno y se ajusta al teclado y las áreas seguras que ya usa la aplicación.

La dirección de la primera versión, `6edcba9252f5bb248b9cd98bbdddb276c16b17a2`, fue aprobada para seguir refinando. La iteración 2 añade borde óptico, tinte oscuro con tono y saturación de marca y arrastre directo de la selección móvil. La navegación se confirma al soltar y se prueba con ratón, tacto emulado y teclado.

[Primera versión](evidence/liquid-glass-navigation/README.md) · [Iteración 2 y recorrido de revisión](evidence/liquid-glass-navigation/iteracion-2/README.md)

## 26 de noviembre de 2026 · Pulido de confirmación y calorías del Coach integrado en el PR #102

Base: merge del PR #99, `21c2e90d9d1528d3af8a9389341b621164971b75`. El usuario aprobó la revisión real de nombres descriptivos en escritorio y pidió resolver los dos retoques registrados en el [issue #101](https://github.com/MateoLitrenta/calori-tracker/issues/101).

El candidato conserva una referencia de lectura antes de sustituir la propuesta por el recibo. Reserva únicamente el rango de desplazamiento que falta; el contenido nuevo y el desplazamiento hacia el inicio consumen ese espacio. Si la persona está leyendo mensajes anteriores, el guardado no la lleva al final. En una propuesta móvil que comienza fuera del lector, el recibo se sitúa dentro del área visible. La reserva pertenece a la vista montada, se libera al continuar la conversación y no altera datos ni persistencia. La entrada del recibo usa opacidad y respeta movimiento reducido.

Propuesta, recibo nuevo, lista, detalle y resumen de estimación usan el mismo formato de kcal en español argentino. Se conservan el valor numérico de los campos, los signos de cada contexto, las calorías almacenadas, la fecha y la categoría.

La reproducción y las comparativas usan App/React reales con datos y servicios sintéticos. Los resultados y límites se registran en [la evidencia de este bloque](evidence/coach-confirmation-polish/README.md). La Preview y la CI del candidato definitivo se identifican en el PR. El bloque quedó integrado en `main` con el merge `80c9a1500b68d877e1de5c57c4f6eae8f7a431fa`.

## 26 de noviembre de 2026 · Migración de Gemini y configuración común de Preview

El usuario solicitó cambiar el modelo a `gemini-3.5-flash-lite` en Preview y Production y habilitar la configuración de IA para las previews de todas las ramas del repositorio. El servidor resuelve un perfil explícito para Coach, estimación y transcripción, usa los parámetros compatibles del modelo y conserva los cupos y máximos de salida existentes. El lector de JSON excluye pensamientos y firmas; los logs identifican el modelo sin guardar conversaciones.

La configuración común de Preview utiliza las credenciales y cupos existentes. Las URLs anteriores no se actualizan: las ramas deben incorporar la migración y desplegarse de nuevo. Preview y Production siguen compartiendo datos y contadores de la cuenta. La protección de Vercel se conserva.

La migración se integró en el PR #100, merge `1023b0b3de1313c19fda181aa80ddfa9ca95ace5`. En su Preview se verificaron dos turnos reales de Coach y estimaciones de comida y ejercicio: cuatro respuestas HTTP 200 con `gemini-3.5-flash-lite` identificado en los logs. Se descartaron las propuestas y borradores de prueba sin guardar registros. Esta comprobación valida integración, no precisión nutricional ni las modalidades de foto y audio.

El PR #99 de nombres de comidas incorporó esta base y fue integrado tras la revisión real del usuario. La publicación efectiva y la evidencia de cada SHA se detallan en sus respectivos PR.

[Decisiones, fuentes oficiales, validación y recuperación](gemini-35-migration.md)

## Auditoría del 24 de noviembre de 2026 · Etapa 1 integrada en el PR #92

La rama parte del merge del PR #91. Inicio, Historial y Datos comparten la semana calendario de lunes a domingo. Las grillas mensuales y Home/End siguen ese mismo orden. Explorar una fecha conserva el día editable hasta abrir sus registros.

Con el ejemplo de la auditoría, el domingo 22 pertenece a la semana del 16 al 22 (−686 kcal) y el lunes 23 a la del 23 al 29 (+734 kcal). Las comparaciones mantienen sus bases: Historial incluye días con actividad energética aunque falten comidas; Datos calcula el balance sobre días con comidas. Los grupos internos de Datos mensual siguen siendo bloques del mes. Las ventanas móviles y los objetivos fechados conservan sus límites.

El resumen de estimación lee las calorías vigentes del formulario. Ante un ajuste, la estimación original queda como referencia secundaria. Una fecha futura se identifica como tal y sus registros quedan fuera de los promedios. Los ceros calculados siguen visibles.

[Comparativas y validación](evidence/coherencia-noviembre/README.md)

## Etapa 2 integrada en el PR #93 · Coach y Mis objetivos

La base es el merge `6842ae51e353c33386e261b1b4321c0766c7ef7e`. La conversación vacía agrupa la observación y preguntas complementarias junto al compositor. Las conversaciones existentes conservan su punto de lectura y los accesos plegables. Mis objetivos separa meta, período, avance registrado y acciones sujetas a confirmación.

[Comparativas y recorridos sintéticos](evidence/coach-noviembre/README.md)

## Etapa 3 integrada en el PR #94 · Datos e Historial

La rama parte de `5a6048c346ce4052a9b1df02078177f36e06551c`, el merge del PR #93. En Datos, el balance encabeza un resumen compacto con las bases de las medias visibles y la explicación dentro de «Cómo se calculan». Las barras muestran el detalle al activarlas. En Historial, el día consultado queda junto al calendario y los agregados tienen su propio bloque. El año presenta doce tarjetas con sus estados y unidades.

Las comparativas en Chrome con datos sintéticos cubren cuatro anchos, ambos temas, ampliación de texto, teclado, selección táctil emulada y la separación entre consultar y editar. La revisión en teléfono físico y con lector de pantalla queda pendiente.

[Mediciones, capturas y recorridos de la etapa 3](evidence/datos-noviembre/README.md)

## Etapa 4 integrada en el PR #95 · Perfil y formularios

La base es el merge del PR #94, `1fb0e34efd7a82bfd35913a462e77bb5de3f4cab`. Datos personales reúne la edición, el peso utilizado en estimaciones y la explicación del gasto. La foto tiene acciones independientes. Apariencia conserva el selector de tema y Gestión de datos requiere un despliegue explícito. Si falla el guardado personal, el formulario informa el error y conserva el borrador para reintentar.

Los formularios diarios de comida y ejercicio comparten el selector nativo de hora y la acción Ahora. Las comparativas usaron cuentas y registros sintéticos. La revisión en iPhone del 25 de noviembre identificó los ajustes registrados en el bloque siguiente.

[Comparativas, mediciones y recorrido de revisión](evidence/perfil-noviembre/README.md)

## Ajustes del 25 de noviembre integrados en el PR #96 · Coach y registros

La base es el merge del PR #95, `e76a468eb3f02a4ca30dfa4f92329df090088c19`. Coach recupera el espacio de navegación al abrir el teclado táctil. Las altas sugieren el tipo de comida según la hora local y respetan una elección manual. El detalle adapta su pie al tema y requiere confirmar la eliminación del registro identificado. El resumen y el recibo de comida conservan la categoría de la estimación original al reclasificar.

El cambio de los nombres genéricos de comidas creadas por Coach se integró en el PR #99.

[Comparativas, criterios y revisión en iPhone](evidence/iphone-noviembre/README.md)

## Seguimiento del 25 de noviembre integrado en el PR #97 · Editar una propuesta de Coach

Base: merge del PR #96, `c74bbe2656d041e2d82469b9a9163243f9b5895d`. El video posterior mostró que abrir el teclado directamente en la edición de una propuesta dejaba visible la navegación inferior y desplazaba el campo fuera del lector. La detección anterior solo reconocía el compositor de mensajes.

El candidato incluye los campos editables de la propuesta en la detección. Al escribir, recupera el espacio de navegación, compositor deshabilitado y observación; el lector desplaza únicamente lo necesario para mostrar el campo activo. La navegación vuelve cuando se cierra el teclado. Confirmar y Cancelar conservan el procesamiento mediante clic y la protección contra escrituras duplicadas.

Las regresiones de React y de viewport son sintéticas. Después del merge, el usuario confirmó en su revisión que el arreglo funciona. Esa aceptación corresponde al teclado de la propuesta, no a los cambios posteriores de persistencia al navegar.

[Causa, pruebas y recorrido de aceptación](evidence/coach-proposal-keyboard/README.md)

## Seguimiento del 25 de noviembre integrado en el PR #98 · Propuestas pendientes al navegar

Base: merge del PR #97, `79ce7d58da24e2df50f0124cdf27033b3a9eece4`. El video posterior muestra una tarjeta pendiente que desaparece al ir a Inicio y volver a Coach, mientras su mensaje permanece.

El candidato conserva la conversación, la propuesta, el modo edición y su intención de guardado en la sesión de la cuenta. Cambiar de sección permite retomar los valores, incluso cuando están incompletos. Confirmar espera el acuse; si falla, conserva el borrador y sus IDs. Cancelar retira la propuesta. Una respuesta o un guardado que termina fuera de Coach actualiza esa misma conversación sin repetir la petición. La vista que vuelve a montarse conserva el bloqueo de guardado y su propio punto de lectura.

El alcance es la navegación interna durante la sesión abierta. Una recarga completa o el cierre de sesión no recuperan propuestas pendientes. Las conversaciones anteriores mantienen su política de solo lectura y la fecha del registro no se cambia al llegar la medianoche.

[Causa, regresiones y recorrido de revisión](evidence/coach-pending-proposals/README.md)

## Bloque del 26 de noviembre integrado en el PR #99 · Nombres de comidas del Coach

Base inicial: merge del PR #98, `c4ed2f221121bec448e7aa08e161e4fa82c60bd5`; actualizada con el merge del PR #100, `1023b0b3de1313c19fda181aa80ddfa9ca95ace5`. El contrato de IA distingue el nombre de los alimentos de la categoría y conserva la descripción completa en detalles. Las propuestas nuevas con títulos genéricos recuperan un nombre compacto de su propia descripción. Si solo contienen notas, cantidades aisladas o supuestos, la propuesta conserva sus datos y abre la edición para completar el nombre.

La preparación del título se aplica una sola vez a la respuesta recibida. Los nombres editados por la persona se conservan en navegación, confirmación y reintentos. Los registros históricos respaldados por un recibo se reconocen antes de preparar títulos, manteniendo el aviso de ya registrado. El nombre confirmado es el mismo que llega a Inicio, Historial y la edición del registro.

Las pruebas automatizadas usan App/React y servicios sintéticos. La revisión posterior del usuario en la Preview `kqg68ox2h`, del HEAD `dd37bb20`, comprobó dos propuestas reales de comida, confirmación, recibos, Inicio y detalle con sus nombres y datos conservados. Esa grabación corresponde a escritorio y tema oscuro; no se extiende a edición manual del nombre ni a Safari en iPhone. El PR se integró en `main` como `21c2e90d9d1528d3af8a9389341b621164971b75` y Production quedó READY. El fixture reproducible conserva servicios sintéticos y red remota bloqueada.

[Decisiones, pruebas y recorrido de revisión](evidence/coach-meal-names/README.md)
