# IA.2E.1D · Confiabilidad local del Coach

Base verificada en el Draft #170, bb34ee1e68841206d31c2163654650244fbef344. Sigue la cadena #165–170. Sin cambios de catálogo, modelo, esquema remoto o cuota. El historial verificado y la memoria permanecen sujetos a configuración y derechos.

## Contrato del servidor

- La lectura autenticada y la validación del propietario preceden al uso de datos parciales. Si faltan campos del perfil se admiten las cifras observadas del día y metas manuales disponibles. Se descarta el contexto que envió el cliente para ese cálculo. No se calcula gasto con medidas físicas inventadas.
- Cada macronutriente usa los días con un valor registrado, incluido cero, independientemente de las calorías. La consulta SQL sigue exigiendo datos completos del nutriente para las comidas de cada día. Los períodos truncados se identifican. Las referencias a una actividad anterior se resuelven sobre el historial autorizado.
- La solicitud explícita de una comida de un lugar permite buscar una coincidencia única en los registros disponibles. No crea una memoria. Una sustitución elimina la estimación previa. Solo un borrador firmado, vigente, del mismo usuario, día e hilo admite edición. Una masa absoluta requiere una única base sin escala previa. El guardado sigue requiriendo confirmación.
- Texto y dictado comparten el análisis de horarios y separan actividades incidentales. El vocabulario de alimentos y horas es acotado. Una declaración manual requiere confirmar y el borrado requiere verificación de revisión y nueva lectura. Los alias bilingües se asignan a identificadores cerrados.
- La protección ante solicitudes peligrosas precede a objetivos pendientes, historial, memoria y propuestas. El filtro bilingüe es preventivo y no constituye una certificación de seguridad.

## Verificación y continuidad

Ejecutar node --test tests/*.test.mjs con PostgreSQL descartable y PostgREST local, tsc -b, npm run lint y npm run build. El archivo tests/coach-reliability.test.mjs comprueba además entradas incompletas, alcance de los borradores, protecciones, controles negativos, permisos y memoria. La CI móvil se ejecuta por workflow_dispatch sobre esta rama, dado que la rama base del Draft no dispara el workflow.

Las 32 intervenciones antes reservadas se consideran regresiones conocidas por haber sido inspeccionadas. Conservar su evaluación original. Separar en la próxima prueba los turnos locales, los simulados, el transporte grabado equivalente y las generaciones nuevas. Congelar una nueva muestra tras cerrar el código. Calificar antes de nuevos ajustes. Los resultados privados y datos sintéticos se mantienen fuera del repositorio.

Falta validar con proveedor real la utilidad, las estimaciones, los tiempos y la tasa de rechazo. No habilitar cambios comerciales ni la siguiente fase de personalidad en esta rama.
