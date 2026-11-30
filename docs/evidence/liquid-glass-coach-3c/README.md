# Coach 3C · De la propuesta al registro

El punto de partida es el merge de Coach 3B, `250c6d0d2a569e3f4e05b387f5cc2f5079cd6a08`. Las fotografías, comidas, entrenamientos, conversaciones y respuestas de esta evidencia proceden de fixtures. La galería compara la misma consulta en las dos versiones. [Exploraciones, comparativas y videos](visual.md)

## Qué cambió y por qué

| Hallazgo en 3B | Decisión en 3C | Cómo comprobarlo |
| --- | --- | --- |
| «Revisá tu registro» tenía mayor jerarquía que el nombre del plato. Hora y energía tenían el mismo peso visual. | El nombre encabeza cada entrada. La hora acompaña a la categoría y la cifra de energía aparece con su unidad. En entrenamientos la duración aparece primero. | Comparar la comida y el entrenamiento en ambos temas. |
| En el editor, «Editar» seguía visible incluso después de abrirlo. Salvo el nombre, los campos inválidos remitían a un aviso general. | «Revisar cambios» vuelve a la lectura y señala la fila editada. Cada valor inválido tiene una explicación asociada al campo. «Confirmar» usa los datos revisados incluso desde el editor. | Vaciar las kcal, corregirlas y revisar el lote antes de confirmar. |
| La foto salía del compositor al enviar, aunque motivara una propuesta inequívoca de comida. | La propuesta puede mostrar la imagen de esa consulta. El borrador de la operación conserva el Blob en memoria y cada vista libera su propia URL. | Ver la consulta con foto y volver desde Perfil. [Contrato de imagen y límites de atribución](contratos.md) |
| El recibo acreditaba el guardado en texto. El acceso por identidad existía en Inicio y faltaba en Coach. | La constancia y el detalle se leen en el mismo hilo. Cada acceso resuelve cuenta, tipo, fecha e ID. Un registro borrado deja su constancia legible. | Comparar dos comidas homónimas y editar una desde Inicio. |
| Reemplazar una propuesta alta por un recibo corto ya conservaba el punto de lectura. La desaparición del control activo podía dejar el foco en el documento. | Se conserva el anclaje existente. Cuando la persona sigue la operación con teclado, el foco puede pasar al recibo visible. Si está leyendo más arriba o enfocó otro control, conserva su posición. | Confirmar desde la edición, desde una conversación larga y tras volver a Coach con la petición en curso. [Pruebas de navegador](pruebas.md) |

Las tres alternativas se ensayaron sobre la aplicación de referencia antes de editar el producto. La composición A permitió leer el nombre con rapidez. En B se distinguía mejor la acción principal, aunque la bandeja añadía otro contorno. C reunía estado y fecha y sostenía la transición al editor. La solución combina el nombre y la cifra de A, los controles de B y una placa continua como en C. Se utiliza el radio de superficie de 28 px. Entre el borde y los botones hay 7 px, de modo que el radio de las acciones es de 21 px.

Las referencias de Apple Health y Fitness orientaron la selección de unas pocas métricas con acceso posterior al detalle. Para los botones se reutilizaron los tokens de borde, reflejo corto y sombra de Calori. El éxito usa un icono y texto verde después del acuse de guardado. El valor energético conserva el color de lectura. [Apple Health](https://support.apple.com/en-euro/guide/iphone/iphe3d379c32/ios) · [Apple Fitness](https://support.apple.com/en-euro/guide/iphone/ipha5dddb411/ios) · [Apple HIG, materiales](https://developer.apple.com/design/human-interface-guidelines/materials) · [Geometría de Calori](../../design-system-geometria.md) · [Materiales de Inicio](../liquid-glass-home-2e-v4/README.md)

## Datos y continuidad

Una comida puede mostrar kcal, categoría, hora, fecha y notas. Entrenamientos pueden incluir duración, energía, distancia y ritmo. Las propuestas distinguen estimaciones y filas editadas. Agua, pasos y peso conservan su recorrido directo para hoy. Sus confirmaciones de texto carecen de una identidad individual que permita ofrecer «Ver registro». Las propuestas de objetivos usan su superficie y sus acciones anteriores. [Auditoría de contratos, aislamiento y reintentos](contratos.md)

El recibo preserva el texto que se escribió al recibir el acuse de guardado. Cuando los registros resueltos por sus IDs reproducen ese texto completo, el nombre y las kcal reciben tratamientos tipográficos propios. Si una entrada se editó, se eliminó o proviene de otra versión, se conserva el texto histórico. «Ver registro» consulta los datos vigentes. Dos botones de un lote muestran su orden y anuncian también el nombre para lectores de pantalla.

## Revisión personal

1. Abrí Perfil en la Preview y compará el código de versión con el SHA corto publicado en el PR. Para recorrer el guardado sin acceder a una cuenta real, usá la fixture local indicada en las pruebas o los videos de la galería.
2. Compará el bowl con y sin foto, en Claro y Oscuro. En la captura de entrenamiento, localizá la duración antes de leer energía y ritmo.
3. En el recorrido filmado, abrí la edición y seguí el cambio de 490 a 525 kcal. «Revisar cambios» permite leer el resultado. El estado de procesamiento dura hasta que responde el escritor sintético. Después, «Ver registro» abre la entrada que se acaba de guardar.
4. Revisá el fallo y el reintento, las dos entradas de igual nombre y la consulta histórica. El error anterior y su recibo posterior siguen siendo accesibles. [Cobertura y reproducción](pruebas.md)
5. Para el control físico pendiente, usá Safari en iPhone con datos de prueba y observá el foco de un campo numérico, la fila de acciones al girar y el punto de lectura al cerrar el teclado. La Preview puede usar los datos de la cuenta iniciada. Una prueba con escritura remota o IA real requiere cuenta y entorno autorizados.

## Archivos y límites

La vista de la conversación y la edición están en [ChatView](../../../src/components/ChatView.tsx). [CoachRecordContent](../../../src/components/CoachRecordContent.tsx) presenta la propuesta, la constancia y el detalle. [CoachRecords.css](../../../src/components/CoachRecords.css) define su material. [coachRecordPresentation](../../../src/lib/coachRecordPresentation.ts) reúne el formato de fecha, las ayudas locales y la búsqueda de registros. [coachConversation](../../../src/lib/coachConversation.ts) contiene los campos transitorios de revisión y [coachConfirmationViewport](../../../src/lib/coachConfirmationViewport.ts) conserva el anclaje y el foco. Los informes enlazados describen las fixtures y sus pruebas.

Con texto al 200 %, un lote con varios registros sigue requiriendo desplazamiento. Numerar los accesos permitió acortar el recibo y mantener el nombre completo en su etiqueta accesible. El compositor conserva los límites de 3B en los estados extremos de una pantalla de 320 × 568 px. Las cifras exactas, las preferencias reconocidas por cada motor y los ensayos pendientes en iPhone se detallan en la [matriz de navegador](pruebas.md).
