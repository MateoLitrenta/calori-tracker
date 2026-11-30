# Coach 3B · Compositor y dictado

## Punto de partida y exploración

La referencia es el merge de Coach 3A, `e3d51bc374cc1a13b878ec3ae0bd1a065f4aa882`. En la aplicación de referencia el texto, la foto y los controles de grabación ocupaban cajas separadas. Durante el dictado en escritorio seguía a la vista la fila de escritura inhabilitada. A 320 px con texto al 200 %, incluso «Mi consulta» necesitaba desplazamiento interno. Al salir a Datos y volver, el borrador sin enviar perdía texto, selección y foto. Los gestos de Enviar con teclado abierto y el anclaje al recibir mensajes ya funcionaban. [Punto de partida de 3A](../liquid-glass-coach-3a/README.md)

Las tres exploraciones se renderizaron en la aplicación real antes de cambiar el producto. A reúne los controles en una cápsula muy discreta, aunque el envío resulta difícil de distinguir de la herramienta de voz. B define bien la acción naranja, pero aplicar un reflejo a cada herramienta y otro a la miniatura fragmenta la consulta. C reúne la imagen con su consulta y transforma la superficie durante la grabación. Elegimos **la acción de B y la composición adaptativa de C**. [Comparaciones de A, B y C, antes/después y videos](visual.md)

Apple sitúa el material interactivo en controles y navegación. Para el dictado tomamos como referencia la posibilidad de editar antes de enviar que documenta ChatGPT. Claude distingue cómo se activa la entrada de voz y Gemini permite elegir entre cámara y fototeca. En Calori esas decisiones se traducen en un foco común para la escritura, una finalización explícita de la toma y un menú de foto con dos destinos. [Apple, Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/liquid-glass) · [ChatGPT, dictado](https://help.openai.com/en/articles/12168547-voice-dictation-faq) · [Claude, voz](https://support.claude.com/en/articles/11101966-use-voice-mode) · [Gemini, adjuntar desde iOS](https://support.google.com/gemini/answer/14903178?co=GENIE.Platform%3DiOS)

## Composición y comportamiento

| Situación | Qué hace el compositor |
| --- | --- |
| Escribir | Una consulta breve comparte fila con foto, micrófono y Enviar. Si el borrador necesita más espacio, las herramientas pasan debajo. La decisión usa el alto del texto a su ancho compacto. La caja mantiene el mismo nodo, crece hasta el límite disponible y permite recorrer el texto largo. En horizontal con poco alto y teclado abierto se conserva una fila de herramientas junto al campo. |
| Enfocar y enviar | El foco del campo dibuja un anillo sobre el borde de la superficie. Cada botón mantiene su propio foco por teclado. Enviar se distingue por su naranja cuando hay una consulta disponible y muestra actividad durante una respuesta. El envío por toque conserva la gestión del foco de WebKit. |
| Adjuntar | La miniatura forma parte de la consulta y tiene un control para quitarla. Cámara y galería siguen siendo accesibles desde el menú. Un reemplazo inválido conserva la imagen anterior. Si falla el transporte de un envío manual, el texto y la foto vuelven al editor de la conversación activa. El reintento requiere otro envío explícito. |
| Dictar | La misma superficie indica permiso, grabación o transcripción. Durante la toma se muestran el tiempo real y las acciones Cancelar y Finalizar. Los segundos se calculan desde el comienzo efectivo de la grabación. El lector de pantalla recibe el estado y puede recorrer los controles sin anuncios de cada segundo. El texto transcrito queda disponible para revisar y enviar. [Recorrido, fallos reproducidos y límites](audio.md) |
| Salir y volver | El borrador sin enviar conserva texto, selección y foto preparada al volver a Coach en la misma cuenta y fecha. Al salir se libera la URL de la miniatura. El archivo queda en memoria de esa sesión y, al volver, se crea una URL nueva. Recargar, cambiar de cuenta o iniciar una conversación nueva descarta el borrador. |
| Consultar sugerencias | El acceso plegable conserva las preguntas completas. Elegir una sugerencia envía esa pregunta y respeta el texto que la persona dejó en el editor. Las conversaciones anteriores se mantienen en solo lectura. |

Con una petición de foto retenida, el primer candidato recuperaba el borrador sólo si el compositor seguía montado. La regresión sobre App comprobó las dos secuencias de navegación: volver antes del error y volver después. En ambas se recuperaron el texto y los mismos bytes de la imagen, con una sola petición adicional al reintentar explícitamente. Una segunda cuenta quedó aislada del borrador y del error de la primera.

La envolvente usa `--shape-surface` (28 px). Al restar 1 px de borde y 5 px de separación, el radio interior de 22 px coincide con los controles de 44 × 44 px. La superficie de escritura toma los tokens de borde, reflejo superior y sombra de contacto de la navegación. El texto descansa sobre una base estable en los dos temas. En contraste elevado o transparencia reducida se usa un acabado sólido. Las microinteracciones respetan movimiento reducido. [Geometría de Calori](../../design-system-geometria.md) · [Materiales de Inicio](../liquid-glass-home-2e-v4/README.md)

## Revisar el candidato

1. En Perfil, comprobá el código corto publicado en el PR. En Coach, compará una pregunta de una línea con otra de varios párrafos. Seleccioná algunas palabras y cambiá de ancho o tema.
2. En la galería de pruebas, compará una consulta con foto en Claro y Oscuro. En la Preview podés seleccionar una imagen de prueba, añadir texto, ir a Datos y volver antes de enviar. Quitá la foto y verificá que el texto y el acceso a las herramientas sigan disponibles.
3. En el video de dictado, seguí la toma hasta «Transcribiendo…» y el texto editable. El informe de audio documenta por separado cancelación, pérdida del micrófono y fallo del transporte.
4. En la conversación sintética extensa, leé más arriba, adjuntá y quitá la imagen y dejá llegar una respuesta tardía. En el historial, abrí una conversación de ayer y volvé a hoy. [Resultados por navegador](pruebas.md)
5. En Safari de iPhone físico, comprobá el teclado nativo en ambas orientaciones, el cursor, Enviar y la cápsula de navegación. Para revisar el incidente de voz, anotá qué etapa era visible al desconectar la entrada. Una prueba con transcripción real requiere una cuenta y un entorno de prueba autorizados.

## Cambios y límites

La vista y sus estados están en `src/components/ChatView.tsx`, el material en `src/components/CoachComposer.css`, la medición del campo en `src/lib/coachComposerLayout.ts` y el ciclo de captura en `src/lib/coachDictation.ts`. `src/App.tsx` conserva el borrador transitorio al cambiar de pestaña. Las pruebas de interacción utilizan el harness de Coach y el de App, y las capturas y medidas utilizan los scripts de la fixture local.

Las cuentas, fotos, pistas, respuestas y fallos de la evidencia son sintéticos. El diagnóstico del incidente personal sigue abierto. La prueba con hardware de audio real, Safari de iPhone, VoiceOver y servicios de IA reales requiere una revisión separada. Propuestas y recibos corresponden a 3C y objetivos a 3D.
