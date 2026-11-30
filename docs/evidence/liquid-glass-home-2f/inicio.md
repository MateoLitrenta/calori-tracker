# Geometría del calendario, el balance y el diario

## Auditoría inicial

Referencia de producción integrada en `35b34307f15f7907cf457cc7843f4fbecb85a26d`. Las medidas siguientes corresponden a la fixture local con registros sintéticos. Se obtuvieron con `getComputedStyle` y con la diferencia entre los rectángulos exteriores del control y de su contenedor. Las unidades son píxeles CSS.

| Superficie en la referencia | Radio computado | Observación |
| --- | ---: | --- |
| Calendario y balance diario | 26 en los extremos, 0 en la junta | Comparten ancho a 320, 375 y 1440. Una regla de escritorio propone 10 para el balance genérico, pero la regla específica del día prevalece. |
| Carril semanal, día, lente y controles del encabezado | 14 | El día y su lente ocupan la altura del carril. La distancia perpendicular al borde es 0. El reflejo y el fondo usan el mismo contorno. |
| Desglose y categoría del balance | 4 | El resumen transparente solo pinta la forma cuando recibe foco. Su área tiene 44 de alto y queda a 8 del pie. La categoría es una etiqueta compacta. |
| Agregar comida y ejercicio | 14 | El primer botón mide 139 × 61 a 320 y 166,5 × 48 a 375. El cambio de altura proviene del ajuste del texto. |
| Tarjetas de hábitos y controles | 18 y 10 | A 375 cada tarjeta mide alrededor de 111,7 × 126,2. Los botones de Agua y Pasos distan 8 del borde inferior y 8,8 del lateral más próximo. El botón Editar de Peso dista 32,7 del lateral. |
| Lista de registros y filas | 19 y 14 | Hay 5 de distancia al borde exterior (4 de relleno y 1 de borde). Todas las filas redondean sus cuatro esquinas, incluso junto a los separadores rectos. |
| Miniatura de registro | 10 | Ocupa 36 × 36. Está a 8 del borde lateral de la fila y, a 375, a 15 del borde superior. Las fotos ya se recortan con el contorno de la miniatura. |
| Lista vacía | 14 | Ocupa el mismo lugar que la lista con registros. El borde exterior cambia de familia al pasar de un estado al otro. |
| Recibo de guardado y acciones | 26 y 999 | El cierre de 44 × 44 se dibuja como círculo. La acción de abrir mide 117 × 44. El borde grueso de acento produce un inset izquierdo real de 20 en Abrir, frente a 13 abajo. El cierre dista 13 del borde superior y derecho. |
| Aviso flotante de error de guardado | 26 | El estilo en línea de `recordErrorAppearance` tomaba el radio de la barra lateral. Se usa, por ejemplo, cuando falla Guardar ejercicio. |

En la distribución horizontal de Hábitos a 320, el último botón de Agua queda a 21,25 del lateral y a 8 del pie. A 1440 su distancia al lateral aumenta hasta 30,06 mientras el inset inferior sigue en 8. La cuadrícula centra los controles según su contenido. El eje vertical es la referencia estable para derivar su curva. En Peso, Registrar ocupa más ancho que Editar y su distancia lateral también cambia.

El carril, el indicador y las áreas activas del calendario admiten una curva común. En la lista, una fila que toca la primera o la última esquina puede heredar la distancia real al borde, mientras que las filas intermedias se apoyan en separadores rectos. En las acciones principales una cápsula calculada por el navegador permite que los extremos sigan la altura cuando el texto ocupa dos líneas. Estas decisiones aplican los criterios de forma, separación y función de Apple a las dimensiones observadas en Calori. [WWDC25, geometría a partir de 3:03](https://developer.apple.com/videos/play/wwdc2025/356/?time=183) · [ConcentricRectangle](https://developer.apple.com/documentation/swiftui/concentricrectangle) · [Controles de AppKit](https://developer.apple.com/videos/play/wwdc2025/310/)

## Aplicación de la dirección C

| Componente | Antes (px) | Después (px) | Relación |
| --- | --- | --- | --- |
| Calendario / balance | 26 / 26 | 28 / 28 | Las cuatro esquinas exteriores comparten el token de superficie. La junta central conserva radio cero. |
| Carril / día / lente | 14 / 14 / 14 | 14 / 14 / 14 | La lente tiene la misma altura del día y el mismo radio que el carril, con cero de separación vertical. Las flechas de 44 × 44 conservan el radio fijo de control. |
| Desglose cerrado | 4 | Arriba 10. Abajo 15 × 20 a 320, 12 × 20 a 375 y 6 × 20 a 1440 | En cada esquina inferior del anillo de foco, el radio horizontal es 28 menos el inset lateral (13, 16 o 22) y el vertical es 28 menos 8. Al abrirse, el resumen queda por encima del contenido y pasa a radio fijo 10. |
| Agregar comida / ejercicio | 14 | 999 computado | El radio efectivamente dibujado sigue la mitad de la altura. A 320 mide 30,5 en Chrome y 30 en WebKit, según el ajuste del texto. A 375 y 1440 mide 24 en ambos. |
| Agua, Pasos y Peso | 18 / 10 | 20 / 12 | Radio de tarjeta 20 menos inset inferior estable 8. La alineación al centro determina el inset lateral según el ancho, la unidad y el texto de cada acción. Los campos de edición interiores usan el radio fijo 10. |
| Lista / filas | 19 / 14 | 20 / 15 | Radio de lista 20 menos 4 de relleno y 1 de borde. La primera fila redondea el inicio, la última visible el final. Las filas intermedias tienen esquinas rectas, tanto en la lista plegada como al desplegarla. |
| Lista vacía / miniatura | 14 / 10 | 20 / 10 | El estado vacío toma la silueta de la lista. La miniatura independiente comparte el token pequeño con la edición en línea. |
| Recibo / cierre / abrir | 26 / 999 / 999 | 28 / 999 / 999 | Cerrar es un control circular independiente y Abrir es una acción en cápsula. La excepción conserva su silueta al variar las dimensiones del recibo y el ancho del texto. |
| Aviso flotante de error de guardado | 26 | 28 | El aviso y el recibo comparten el radio de superficie. En `App.tsx`, `Toaster` se monta como hijo de `.app-shell`, fuera del diario. El estilo del aviso resuelve `--shape-surface` desde `:root`. El error de comida que aparece dentro del formulario conserva su presentación en línea. |

Las curvas se pintan con `border-radius`. El fondo, el borde y las sombras de cada elemento comparten esa geometría. El único recorte de la miniatura sigue contenido en su cuadrado de 36. En el carril desplazable, el anillo de foco se dibuja 2 hacia adentro del control. El grupo de acciones principales conserva el espacio que ya reservaba para el foco al desplazarse sobre la navegación móvil.

A 375, la cápsula de Agregar se distingue de los cuatro controles compactos de incrementos. En la parte inferior de cada tarjeta se aprecia la separación continua entre su borde, la sombra y el botón. El trazo del separador de Registros sigue recto. [Claro antes](antes/375-light-habitos.jpg) · [Claro después](despues/375-light-habitos.jpg) · [Oscuro antes](antes/375-dark-habitos.jpg) · [Oscuro después](despues/375-dark-habitos.jpg)

## Resultados del recorrido focalizado

| Motor local | Referencia | Candidato | Tamaños y temas |
| --- | ---: | ---: | --- |
| Chrome 158.0.8127.37 | 6/6 | 6/6 | 320, 375 y 1440 en Claro y Oscuro |
| WebKit 26.0 | 6/6 | 6/6 | Misma matriz |

Cada recorrido compara 21 elementos con la referencia del mismo motor, ancho y tema. Coincidieron el ancho, el alto, los insets, el color, el fondo y las sombras. El recorrido comprobó el foco por teclado en día y peso, abrió y cerró el desglose, guardó una comida sintética, abrió y plegó la lista, midió el recibo y pasó al estado sin registros. Se verificaron los radios de las esquinas en contacto y los objetivos interactivos de al menos 44 × 44.

Con los dos servidores de la fixture en 5193 y 5194 se puede reproducir la comparación con estos comandos. Para WebKit se agrega `--webkit` a ambas ejecuciones y se elige otro archivo de referencia. El navegador se ejecutó en Windows. La comprobación física en Safari de iPhone queda pendiente.

```sh
node scripts/fitness-global/liquid-glass-home-2f-journal.mjs --before --results=../diario-antes.json
node scripts/fitness-global/liquid-glass-home-2f-journal.mjs --reference=../diario-antes.json
```
