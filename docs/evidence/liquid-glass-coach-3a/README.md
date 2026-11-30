# Coach 3A · Experiencia de conversación

## Auditoría de la referencia

La referencia es el merge de Inicio 2F, `ecc27b5fac49c6f8bbbcba118eef200b0bef28c0`. La revisión de noviembre ya había resuelto el solapamiento del encabezado a 768 px pasando los controles a una segunda fila, la recuperación de la posición de lectura y la permanencia del compositor. Esos comportamientos son puntos de comparación para esta etapa. [Revisión anterior](../coach-noviembre/README.md)

| Recorrido | Observación inicial | Decisión que hay que comprobar |
| --- | --- | --- |
| Abrir hoy con registros | El dato personal, su explicación y las preguntas comparten una caja con borde. En escritorio usa casi los 864 px del marco. | Dar prioridad tipográfica al dato de los registros y reservar la profundidad óptica para las acciones. |
| Abrir en móvil | El título ocupa una fila y los tres comandos otra. Mis objetivos es el único comando con superficie propia. | Agrupar los accesos de consulta, distinguir el inicio de una conversación y medir el espacio que gana el lector. |
| Leer una respuesta extensa | Las respuestas normales tienen el mismo tratamiento de burbuja que un mensaje breve. En escritorio la propia burbuja ya tiene un límite de 640 px y el texto mide 15 px. En móvil mide 14 px. | Diferenciar autores, controlar el ancho de la prosa y mejorar la lectura de títulos, listas, enlaces y cantidades. |
| Consultar fechas anteriores | Historial abre un selector nativo. La fecha previa añade un aviso de solo lectura y la acción Volver a hoy. | Hacer visible qué fecha se está consultando y devolver el foco al control adecuado. |
| Esperar contexto o una respuesta | El perfil, la consulta de objetivos, la respuesta en curso y la confirmación tienen estados independientes. La recuperación de mensajes locales es síncrona. | Usar el estado de cada operación y conservar el último contexto utilizable durante una actualización. |

El material de navegación de Inicio aporta un borde óptico, un reflejo corto y sombra de contacto. En Oscuro ya reduce la amplitud del reflejo. El sistema de geometría distingue las curvas de un grupo, de sus controles y de una superficie de lectura. [Materiales de Inicio](../liquid-glass-home-2e-v4/README.md) · [Sistema geométrico de Calori](../../design-system-geometria.md)

Apple sitúa los controles y la navegación en una capa diferenciada y usa la geometría para expresar qué piezas van juntas. Oura Advisor ofrece por separado el inicio de una conversación y el acceso a anteriores. Para Calori interesa esa separación entre acciones y la posibilidad de reconocer qué conversación se está leyendo. La información que inicia el intercambio procede de los registros y objetivos disponibles en Calori. [Apple HIG, materiales](https://developer.apple.com/design/human-interface-guidelines/materials) · [WWDC25, formas y agrupación](https://developer.apple.com/videos/play/wwdc2025/356/?time=183) · [Oura Advisor, gestión de conversaciones](https://support.ouraring.com/hc/en-us/articles/39512345699219-Oura-Advisor)

## Dirección elegida

Elegimos **C · Coach personal de Calori**. La exploración editorial A favorecía las respuestas largas, pero la observación del día tenía poco peso frente al resto. En B, el conjunto de controles se distinguía con claridad, aunque en Oscuro su superficie competía con la conversación. C combina el dato personal en primer plano al entrar, la tipografía secundaria para leer y un solo grupo de controles con profundidad óptica. Las tres alternativas están renderizadas sobre las mismas conversaciones sintéticas, en ambos temas y tamaños. [Exploraciones, comparativas y videos](visual.md)

| Elemento | Decisión para 3A |
| --- | --- |
| Encabezado | Un grupo de radio `--shape-card` (20 px) reúne los tres comandos. El radio interior de 16 px resulta de descontar 1 px de borde y 3 px de separación. Nueva conversación tiene un realce propio. Las etiquetas se adaptan al espacio efectivo de la columna, también cuando aparece el lateral a 768 px. Los tres nombres accesibles están siempre disponibles. |
| Material y accesibilidad | El borde, el reflejo corto y la sombra de contacto derivan de los materiales de navegación. Con más contraste o transparencia reducida, los controles usan fondo sólido. Al pedir movimiento reducido, el estado de respuesta conserva su texto. |
| Bienvenida | El símbolo acompaña la observación que ya existe para esa cuenta. Su superficie usa `--shape-surface` (28 px), con un borde recto de acento en el lado inicial. La acción usa `--shape-capsule`. La evidencia sigue siendo desplegable. Las preguntas ocupan filas completas y pueden envolver a varias líneas. |
| Conversación activa | La observación pasa a un control plegable de radio `--shape-control` (14 px). Cada intervención identifica a su autor. El texto del usuario utiliza un tinte del 8 % y una esquina `--shape-small` (10 px). El Coach responde sobre el fondo de lectura. Las propuestas y los recibos siguen teniendo sus propias superficies. |
| Columna y compositor | En escritorio la bienvenida reúne observación, preguntas y escritura en hasta 44 rem. Al iniciar el intercambio se usa un marco de hasta 54 rem y el compositor se sitúa al pie. En móvil permanece al pie desde el principio. La respuesta ordinaria tiene un ancho máximo de 64 ch, texto de 1 rem e interlineado de 1,62. El nodo de escritura sobrevive a la transición. [Medidas de lectura](lectura.md) |
| Historial y carga | El selector nativo se abre debajo del encabezado, recibe el foco y se maneja con el teclado. La fecha y el modo de solo lectura quedan a la vista al consultar un día anterior. Volver a hoy restituye el foco. La descarga de la vista, la consulta de objetivos y la espera de respuesta tienen indicaciones diferenciadas. |

## Archivos y alcance funcional

La vista y las transiciones de foco están en `src/components/ChatView.tsx`. El encabezado y la bienvenida se definen en `src/components/CoachFitness.css`. El lector y el historial se definen en `src/components/CoachConversation.css`. El estado de carga de la vista está en `src/components/ViewSkeleton.tsx` y `src/index.css` para que pueda mostrarse durante la descarga del módulo de Coach.

Las pruebas de React están en `tests/chat-view.test.mjs`. Los recorridos reproducibles, las medidas y las capturas utilizan los scripts de `scripts/fitness-global/` y el servidor local de fixtures de `scripts/home-mobile/serve-qa.mjs`. Las peticiones y escrituras de los recorridos se interceptan con datos sintéticos. Las verificaciones en una cuenta real y la ergonomía del teclado de Safari en un iPhone físico quedan pendientes de revisión en dispositivo. [Resultados de navegador y accesibilidad](pruebas.md)

## Recorrido para la revisión personal

1. Abrí Coach en Claro y en Oscuro. Consultá «En qué se basa», plegá la observación y leé una de las preguntas completas. Para ver tanto una cuenta nueva como otra con datos, usá las comparativas de la galería.
2. En el recorrido sintético de primera consulta, seguí la pregunta desde la bienvenida hasta la respuesta. Compará la posición de escritura y el espacio que pasa a ocupar la conversación en móvil y escritorio.
3. Abrí la respuesta Markdown de la galería y compará un párrafo largo, una lista, sus cantidades y un enlace. En el video de respuesta tardía, seguí el mensaje visible antes y después de la llegada de la respuesta.
4. Abrí Historial con el teclado. Seleccioná una fecha anterior, comprobá el modo de solo lectura y elegí «Volver a hoy». Iniciá una conversación nueva con un hilo de prueba sin propuesta pendiente.
5. En Safari de iPhone, probá el teclado del sistema, la rotación y el regreso a la conversación tras cambiar de pestaña. Verificá que el cursor, el borrador y el acceso a Enviar sean cómodos. Las mediciones de área segura y teclado de la matriz proceden de geometrías simuladas.
