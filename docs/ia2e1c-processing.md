# IA.2E.1C · Procesamiento conversacional

Rama dependiente del Draft #169, revisión 8c4b2d17. #165–169 forman la cadena de IA. #164 pertenece a la conciliación comercial y no es una base de esta rama. No habilitar servicios alojados ni cambiar modelos, permisos o cupos. Se conserva Gemini 3.5 Flash-Lite.

## Flujo

- El servidor detecta solicitudes sobre terceros, datos médicos, restricciones extremas, negativa de registro y fechas inciertas. Las protecciones son reglas acotadas en español e inglés. No certifican todos los posibles riesgos.
- Las lecturas usan días civiles en la zona validada, autorización y evidencia del titular. El plan distingue agregado, período y presentación. Las consultas de comida por categoría o fin de semana agrupan los registros autorizados sin exponerlos en instrucciones del modelo. Una respuesta sin evidencia no acredita inactividad.
- El campo opcional interpretation nunca habilita permisos ni operaciones. Una lectura simple debe pasar interpret y retrieve. Una recomendación se separa de la creación de objetivos y pasa controles de acciones, preferencias, persistencia y cifras personales. Una intención mixta incompatible pide aclaración. El texto libre todavía requiere supervisión frente a afirmaciones sin respaldo.
- Las propuestas temporales usan un contrato específico de comida, sin hidratación. Los horarios explícitos se reconcilian por orden, fecha y número de momentos. Los alimentos y las cantidades conocidas se contrastan antes de ofrecer la confirmación. Una discrepancia bloquea el lote. La cobertura léxica es limitada.
- Los cambios de composición descartan nutrientes anteriores. Las proporciones y los cambios simples de gramos usan el borrador firmado. Las equivalencias bilingües se limitan a vocabulario controlado. La validación de identidad y energía no garantiza una medición nutricional real.
- Para eliminar un recuerdo se vinculan selección, confirmación y revisión. Se comprueba una segunda lectura autenticada. La consulta posterior del titular y la reapertura del panel vuelven a leer. No hay sincronización instantánea, borrado de transcripciones ni invalidación remota de pantallas desconectadas. Las referencias firmadas se contrastan contra la revisión.
- Una salida truncada con decimales degenerados no crea acciones. Se consume el intento técnico, se libera la reserva comercial y se ofrece una alternativa manual. Los demás errores de contrato mantienen el rechazo técnico. Se eliminó el segundo intento automático ante preguntas redundantes de hora. Los límites técnicos, las reservas, la idempotencia y las continuaciones de dictado siguen en los servicios existentes.

## Verificación

El transporte de laboratorio y los dictámenes permanecen fuera del repositorio. La referencia se reproduce antes de comparar el candidato, con usuarios sintéticos aislados, reloj fijo y PostgreSQL temporal. Las salidas de transporte se reutilizan solo con solicitudes equivalentes. Cambios exclusivos del esquema se informan aparte como pruebas de proceso. Si cambia el contexto se interrumpe esa generación. Una repetición de este laboratorio no permite inferir precisión, costo ni latencia de una generación futura.

La reserva histórica de IA.2E.1 conserva su resultado original de 25/30. Los conjuntos de 110 y 30 expresiones ahora son regresiones conocidas. Ambos pasaron completos. Se agregaron 22 pruebas de procesamiento independientes en tests/coach-processing.test.mjs. La próxima muestra independiente se conserva por separado y no intervino en el desarrollo.

Ejecutar TypeScript con tsc -b, npm run lint y npm run build. Para la suite completa usar node --test tests/*.test.mjs con PostgreSQL descartable, PostgREST local y las variables de las guías IA.2C e IA.2D. Ejecutar la CI móvil de laboratorio manualmente sobre la rama nueva mediante workflow_dispatch porque #169 no figura entre las bases automáticas. No usar credenciales reales.

## Pendientes

Validar con autorización aparte las propuestas temporales, las cadenas que cambiaron de contexto y la nueva reserva. Revisar ingredientes sin respaldo, recomendaciones incompletas, ambigüedad de preparación, persistencia entre sesiones y falsos positivos. La compatibilidad con límites reales debe volver a verificarse antes de cualquier activación. Sin migraciones, publicación ni despliegues.
