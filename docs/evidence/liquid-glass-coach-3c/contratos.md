# Qué puede proponer y acreditar el Coach

La auditoría parte de `250c6d0d2a569e3f4e05b387f5cc2f5079cd6a08`, el merge de 3B. Una propuesta de comida o entrenamiento ya tenía dos etapas independientes. El Coach preparaba el borrador en la conversación y la persona lo confirmaba mediante una escritura del día. En la base, el recibo mostraba el texto de los valores confirmados y guardaba internamente las identidades de las entradas. La acción «Ver registro» existía en el recibo de Inicio. En Coach faltaba un acceso al registro desde esa identidad. [Controlador de la conversación](../../../src/lib/coachConversation.ts) · [Identidad de los recibos](../../../src/lib/coachActionReview.ts) · [Recibo de Inicio](../../../src/components/DailyPanel.tsx)

## Datos disponibles

| Acción | Datos utilizables | Comportamiento de guardado |
| --- | --- | --- |
| Comida | Nombre, categoría, kcal, hora, fecha y detalles opcionales. La marca `estimated` pertenece a la propuesta. | La confirmación utiliza los valores revisados. Un nombre genérico sugerido puede recuperarse de los detalles de esa misma comida. Si faltan alimentos identificables, el editor pide completarlo. Un nombre escrito por la persona se conserva, aunque coincida con una categoría. |
| Entrenamiento | Actividad, duración, kcal, hora, fecha y detalles. Distancia y ritmo son opcionales. | La confirmación utiliza los valores revisados. El registro recibe los campos del entrenamiento de esa propuesta. |
| Agua | Mililitros a sumar al día de hoy. | Acción directa existente. El resultado se comunica al volver el guardado. |
| Pasos | Total de pasos del día de hoy, entero y no negativo. | Acción directa existente que asigna ese total. |
| Peso | Peso positivo en kg del día de hoy. | Acción directa existente que asigna la medición. |

Comidas y entrenamientos admiten varios registros de una misma fecha en un lote. El día del registro puede ser anterior al de la conversación. El borrador y sus IDs están ligados a esa fecha. La validación rechaza fechas futuras. Los hábitos tienen valores diarios y sus mensajes carecen de identidad individual de comida o entrenamiento. Los objetivos siguen su confirmación específica. [Acciones y validación](../../../src/services/aiService.ts) · [Aplicación de acciones y confirmación](../../../src/components/ChatView.tsx)

Las kcal son la única magnitud nutricional cuantitativa de la propuesta. El registro diario conserva las kcal finalmente aceptadas. El contrato carece de gramos de macronutrientes, porcentajes de reparto y una serie «estimación original → valor editado». El historial de la conversación conserva el texto del recibo escrito al confirmar. Si después se modifica la entrada en Inicio, se puede leer qué se confirmó entonces y consultar por separado el registro vigente. [Tipos de registros diarios](../../../src/types/index.ts) · [Preparación de nombres](../../../src/lib/coachMealNames.ts)

Una foto enviada en la consulta se analiza como adjunto. Una foto sola puede motivar una pregunta de aclaración. La API marca como estimadas las comidas que propone en respuesta a una foto. La imagen del compositor no acredita una foto almacenada en el registro. Esta etapa utiliza la imagen de esa petición en memoria cuando corresponde a una sola propuesta de comida. En un lote ambiguo se evita adjudicar la misma imagen a varias comidas. El registro manual de Inicio sí dispone de un campo opcional `photo_path`. [Entrada de imagen y salida de la API](../../../api/ai/chat.ts)

## Identidad, recuperación y alcance

El borrador recibe un UUID por acción antes de confirmar. El mismo UUID acompaña los cambios de campos y los intentos de guardar esa propuesta. La escritura devuelve el reconocimiento antes de presentar el recibo. Cada registro confirmado de comida o ejercicio queda vinculado a la cuenta de la conversación, el tipo, la fecha y el UUID. Esto permite que dos comidas iguales se abran por separado aunque tengan el mismo nombre, la misma hora y las mismas kcal. Si la entrada fue eliminada, el texto histórico del guardado sigue disponible. [Confirmación y recibo](../../../src/components/ChatView.tsx) · [Revisión de registros anteriores](../../../src/lib/coachActionReview.ts)

El controlador de la sesión conserva en memoria la propuesta pendiente y las ediciones al salir a otra pestaña. Una operación tardía sólo puede comunicar su resultado en la sesión y conversación que la originaron. El historial de mensajes y las referencias ya confirmadas tienen su mecanismo de almacenamiento anterior. Recargar no recupera una propuesta sin confirmar de la sesión anterior. Los controles de 3C tampoco añaden escrituras de perfil, persistencia de fotos o recuperaciones automáticas de borradores tras una recarga.

El reintento que se ofrece en pantalla requiere otra pulsación. En el nivel de transporte, el protocolo existente puede repetir una llamada ambigua **con el mismo identificador de operación** para averiguar su resultado. La UI no crea una segunda intención con otra identidad. Los ensayos de ambigüedad y concurrencia del repositorio se ejecutan sobre una base descartable. [Pruebas del cliente transaccional](../../../tests/atomic-record-client.test.mjs) · [Pruebas de integración PostgreSQL](../../../tests/transactional-records-postgres.test.mjs)

## Reproducción sintética

El harness monta la aplicación React, su navegación y el controlador de Coach. Una fixture sustituye Auth, IA y escritura remota. Para la foto utiliza un archivo local sintético, el selector real y tres bytes identificables producidos por un codificador simulado. En las pruebas de guardado, la fixture permite retener la respuesta, rechazarla una vez y contar los intentos, los registros y sus identificadores.

```sh
node --test --test-concurrency=1 --test-name-pattern="^record review " tests/coach-store-sync.test.mjs
node --test --test-concurrency=1 tests/chat-view.test.mjs tests/coach-store-sync.test.mjs tests/coach-action-review.test.mjs tests/coach-confirmation-viewport.test.mjs tests/coach-meal-names.test.mjs tests/atomic-record-client.test.mjs
```

| Regresión específica de 3C | Qué comprueba |
| --- | --- |
| Dos campos inválidos en un lote | El aviso accesible se ubica en la región de la propuesta. Cada campo describe su error y el primero recibe el foco. Tanto la cifra vacía como el cero se conservan tras pulsar Confirmar, sin escrituras. Corregir y confirmar guarda el lote una vez con las dos cifras revisadas. |
| Volver de edición a lectura | «Revisar cambios» vuelve a la propuesta y marca la fila editada. El nombre y las kcal revisadas llegan al registro tras una confirmación explícita. El entrenamiento expone su distancia y su ritmo. Una respuesta con campos adicionales de proteína, distancia y ritmo en una comida sólo muestra y guarda los campos avalados para esa comida. |
| Dos comidas de igual nombre, categoría, hora y kcal | Se retiene y rechaza el primer guardado. Una doble pulsación de reintento crea un solo guardado exitoso. Cada «Ver registro» revela las notas del UUID seleccionado, incluso con el error anterior presente. Editar en Inicio la segunda comida cambia sus 475 kcal a 590. El recibo conserva el texto de la confirmación y el detalle muestra el valor actualizado. Cambiar de cuenta cierra ese detalle. |
| Recibos anteriores y entradas que faltan | El registro del mismo UUID en otra fecha, una referencia de entrenamiento con el UUID de una comida y un UUID eliminado dejan legible el texto original. Ninguno permite abrir una entrada ajena a su referencia. |
| Una consulta con foto y una o dos comidas propuestas | La propuesta inequívoca muestra su propia foto al volver desde Perfil. El lote ambiguo conserva ambas comidas. Una confirmación por lote. Los bytes y URLs de prueba no aparecen en el historial ni en la escritura del día. |

En la base se ejecutaron los cinco primeros casos preparados. Tres detectaron diferencias. Faltaban las explicaciones junto a dos números inválidos, los accesos del recibo y la foto dentro de la propuesta inequívoca. Las comprobaciones de referencias ausentes y del lote ambiguo ya pasaban. Se añadió después el caso de vuelta a lectura con campos editados.

En el candidato pasaron **134/134 pruebas focalizadas** de componente, integración de App, revisión de acciones, anclaje de recibos, nombres de comida y cliente transaccional. Tras acotar la presentación de distancia y ritmo al entrenamiento se repitieron **6/6 casos de 3C**, con cero omisiones. La cobertura anterior de doble pulsación, fallo y reintento, cambio de cuenta, medianoche, consulta histórica, acciones directas y edición manual sigue en el mismo harness. [Regresiones de integración de Coach](../../../tests/coach-store-sync.test.mjs) · [Regresiones del componente](../../../tests/chat-view.test.mjs)

Tras trasladar la validación al interior de la propuesta se repitieron **12/12 casos** de 3C y foco. Incluyen la transferencia de foco tras confirmar, su retorno a la acción tras un fallo y la visibilidad del campo de calorías y de detalles al abrir el teclado. La prueba de validación inspecciona el aviso de la región y el foco del DOM después del siguiente fotograma. La comprobación geométrica del botón Cancelar a 375 px corresponde al recorrido de navegador.
