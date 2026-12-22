# UX.4A · Perfil

Base [Draft #185](https://github.com/MateoLitrenta/calori-tracker/pull/185), rama `codex/ux3d-data-refinement`, SHA `54072d283097e773d541b6edc587102cb2327a4a`. Candidato `codex/ux4a-profile`. El PR compara con esa rama. No hay migraciones ni cambios en la Preview.

## Flujo y límites

- La identidad y la última medición forman una tarjeta. La edición conserva sexo, foto, campos personales y peso base con su advertencia histórica. El valor destacado sale de `latestWeightMeasurement` y excluye fechas futuras. Un perfil sin mediciones ofrece el primer registro.
- Inicio y Perfil montan el mismo `WeightEditor` con `EntryFormShell`, validación decimal, `reviewEntryBase`, el escritor de AppStore y `HabitDraftController.weightConfirmation`. Perfil toma la fecha civil local al abrir. Inicio conserva el día seleccionado. El borrador sigue en la fecha rotulada aunque pase medianoche. Deshacer se habilita por cinco segundos después de la confirmación y comprueba versión y generación. Un conflicto de Agua o Pasos se revisa en Inicio. Cambiar de titular desmonta Perfil.
- Mis objetivos agrupa la orientación energética, las siete metas personales y la gestión deportiva. Se reutilizan `dailyEnergy`, `targetsOn`, el historial NUT.2 y las validaciones de versión y día. Limpiar campos vacía el borrador. Cancelar lo descarta. Guardar desde hoy confirma el cambio. Una meta manual válida prima sobre la automática. Una inválida invita a revisar.
- El resumen deportivo muestra hasta dos objetivos activos dentro de su período con `buildGoalHistory` y `evaluateCoachGoal`. Indica cobertura insuficiente o sincronización pendiente cuando corresponde. La gestión completa usa `CoachGoalsPanel`, las capacidades comerciales y la autorización del servidor. Logros conserva el destacado y los filtros. El filtro Todos incluye cancelados e insuficientes.
- Los desplegables secundarios son independientes. El resumen mensual de consumo se oculta durante una actualización o ante error de refresco. Se preservan las acciones comerciales y los controles separados de eliminación de cuenta y borrado de registros.
- La consulta de objetivos pasa por /api/coach/goals. El servidor existente puede regularizar objetivos vencidos. La memoria utiliza el transporte de chat, pero la rama body.memory devuelve el resultado de memoryRPC antes de la inferencia y la reserva de IA. Abrir Perfil, registrar peso, cambiar metas y consultar preferencias no requieren Gemini ni una solicitud comercial. No interpretar ausencia de generación como ausencia de tráfico autenticado.

## Persistencia de preferencias

Auditoría estática de `src/lib/onbDraft.ts`, `onboardingHandoff.ts`, `RegistrationGate.tsx`, `useAppStore.ts`, `App.tsx`, `ChatView.tsx`, `coachStarters.ts` y `supabase/proposals/onb1_registration.sql`. La verificación local no certifica una instalación remota.

| Datos | Persistencia y recuperación | Uso comprobado |
| --- | --- | --- |
| Borrador previo a confirmar | IndexedDB local con vencimiento y nonce. Se limpia al confirmar. No viaja a otro equipo. | Reanudar alta local. El comprobante de cierre de la pantalla comercial tampoco habilita permisos. |
| Objetivo, actividad cotidiana y peso deseado opcional | La finalización de ONB.1 guarda las respuestas iniciales por titular y traduce el modo y la actividad al perfil. El peso deseado también inicializa metas. | El producto usa el perfil y los objetivos vigentes. El resumen inicial puede diferir después de editarlos. |
| Frecuencia, deportes, alimentación, extras, dificultades, ritmo y recordatorios | Quedan en preferences de onb1_private.registrations al finalizar, junto a las respuestas anteriores. | Resumen de solo lectura. No hay evidencia de inyección directa al prompt, de una restricción médica o de una notificación habilitada. |
| Apoyo del Coach | Mismo objeto de preferencias confirmado. | orderCoachStarters prioriza sugerencias ya elegibles según motivación, comidas, progreso, entrenamiento y objetivos. No modifica la observación principal ni crea memoria. |
| Nombre, sexo, edad, altura y peso base | Se aplican al perfil. Nacimiento y consentimiento quedan excluidos del objeto de preferencias junto con los datos personales. | Son independientes de la última medición diaria. |

Las respuestas confirmadas sobreviven al cierre de sesión en el esquema ONB.1. La sesión siguiente o un segundo dispositivo las recuperan al resolver el alta mediante calori_onboarding_v1 y la identidad autenticada. El store filtra por owner. La lectura depende de la marca de alta y el estado del servidor. No hay sincronización en vivo de un editor de preferencias. Las cuentas anteriores sin esas respuestas ven un estado sin datos disponibles. Quedan pendientes la edición posterior y cualquier uso adicional consentido.

## Reproducción en Mac y Windows

1. Comprobar cambios, worktrees y upstream. Usar `git fetch origin` y comparar el SHA del Draft. Para un árbol nuevo, `git worktree add --detach ../calori-ux4a-review origin/codex/ux4a-profile`. Usar Node 24 y `npm ci` en ese árbol. No copiar secretos ni sesiones.
2. Ejecutar `node --test tests/public-entry.test.mjs tests/daily-panel.test.mjs tests/habit-draft.test.mjs tests/profile-weight.test.mjs`. Para la suite completa usar el entorno descartable de [INT.1](int1.md). En Mac, `TZ=UTC node --test tests/*.test.mjs`. En PowerShell definir `$env:TZ='UTC'` y ejecutar `node --test (Get-ChildItem tests/*.test.mjs).FullName`.
3. Ejecutar `npm run lint`, `npm run build`, tsc --noEmit por cada api/*/tsconfig.json y `node scripts/int2/verify.mjs`. Seguir [Lab](mobile-foundation-8a.md) y [distribución](mobile-distribution-8b1.md) con servicios sintéticos locales. Revisar por SHA los cinco trabajos en GitHub. La elegibilidad de la base #185 se añadió a los workflows y el despliegue automático de la nueva rama está excluido.
4. El ZIP de laboratorio se distribuye fuera de Git. Extraerlo en una carpeta privada y ejecutar `python3 server.py` en Mac o `py -3 server.py` en Windows. Abrir http://127.0.0.1:48947/ y comparar los mismos parámetros. No usar una cuenta real. Los datos sintéticos del navegador se aíslan por escenario. Probar también teclado, foco, zoom equivalente, rotación y un nombre largo.
5. Para volver al candidato anterior abrir el árbol de #185. No hace falta restaurar datos ni alias. Detenerse para revisión antes de cualquier despliegue.

## Evidencia local

1.831 pruebas aprobadas con PostgreSQL 17 y PostgREST descartables. Contratos móviles 73/73 y grupo iOS Beta con entrada pública 79/79, incluidos en la regresión. TypeScript, web, Lab e INT.2 correctos. Lint sin errores, 20 avisos existentes. Chrome y WebKit en macOS con datos simulados, 12 tamaños, ambos idiomas y temas. No se certifican Windows nativo, teclado o áreas seguras de hardware ni una sesión remota. El informe privado conserva las capturas y el detalle de la muestra.

## UX.4A.1 · Ajustes en el mismo Draft

[Draft #186](https://github.com/MateoLitrenta/calori-tracker/pull/186) conserva la rama y la base #185. Para recuperar UX.4A usar en otro directorio `git worktree add --detach ../calori-ux4a-original 1f9c047596e5f876f7407be728671bd31378cfce`. El procedimiento anterior con origin/codex/ux4a-profile abre el candidato actualizado, tanto en Mac como en Windows. No hace falta SQL, restaurar datos ni cambiar el alias de Preview.

- El conjunto de fecha, valor y acción de peso se centra en contenedores de escritorio. Solo los nombres largos en contenedores angostos ajustan el avatar y la tipografía. Se muestra el nombre completo y se conserva el editor.
- Las metas diarias y de peso tienen la misma denominación en el panel y en Perfil. El resumen usa evaluateCoachGoal y las traducciones de estado del panel. Solo compara las unidades de las dos metas acumulativas vigentes, sesiones y días sobre el umbral. No usa el excedente de pasos de un día para sumar otro día. Si falta evidencia o hay sincronización pendiente se muestra la meta sin atribuir progreso. El período abierto nunca se presenta como incumplido.
- El aviso de Gratis consulta commercialFeatureIssue y nextCommercialPlan con el catálogo del titular. Abre el comparador existente y le devuelve el foco al cerrarse. Los objetivos previos, el historial y las metas personales mantienen sus accesos. No hay cambios en las autorizaciones del servidor ni en el consumo de IA.
- El pesaje de 80 kg del 23/10/2026 se reprodujo con UX.3D y UX.4A. En la fecha fija del laboratorio, 22/12/2026, la carga creaba 60 fechas de ayer hacia atrás. El escenario quitaba los pesos de hoy a 59 días atrás. Sobrevivía el día 60 con peso explícito. El selector y latestWeightMeasurement mostraban el dato que recibían. La nueva copia limpia todas las fechas generadas del escenario antes de recuperar ediciones locales. No se alteró el lector ni el escritor de mediciones. El perfil completo requiere peso base. Las filas técnicas no cuentan como mediciones.
- Ejecutar también `node --test tests/profile-goal-summary.test.mjs tests/commercial-plans.test.mjs`. Para comparar, abrir las vistas del paquete privado, elegir Solo peso base y pulsar Nueva copia. Revisar además el caso de un pesaje igual al peso base y la edición con Deshacer. Los paquetes de laboratorio son sintéticos y no se deben desplegar.
- Los trabajos iOS del SHA de UX.4A fueron cancelados sin pasos. Las anotaciones de GitHub en los trabajos 157905987730 y 157905987826 informan que no se asignó ejecutor alojado y que había restricciones de capacidad de macOS ARM64. Revisar los trabajos del último SHA por separado.
