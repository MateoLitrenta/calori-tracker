# Cómo recuperar la lectura energética del calendario

Se compararon tres tratamientos con las mismas treinta fechas de septiembre de 2026. El ciclo de seis balances se repite cinco veces y cubre las tres intensidades de déficit y de superávit que ya distingue Calori. Los saldos son −180, +210, −380, +420, −1.360 y +1.240 kcal. El 23, seleccionado en las tres imágenes, tiene un déficit de 1.360 kcal. Las láminas son prototipos estáticos renderizados en Chrome. Las capturas de las tres versiones de la aplicación se encuentran en el [informe de la iteración](README.md).

## Color, forma y selección

| Tratamiento | Qué se ve en un mes lleno |
| --- | --- |
| A · Superficie completa y uniforme | Se distinguen los quince días verdes y los quince rojos al mirar la hoja completa. Con treinta registros, las fechas de mayor intensidad parecen una serie de botones independientes. |
| B · Tinte alrededor de la cifra | El signo y la cifra quedan bien agrupados. A escala móvil, las áreas de color de tres cifras resultan pequeñas y las cuatro cifras ocupan más superficie aunque pertenezcan a la misma categoría. |
| C · Superficie con más tono cerca del saldo | La base de cada celda permite leer una secuencia alternada aun al alejar la imagen. La parte superior más clara en Claro y menos iluminada en Oscuro conserva una zona tranquila para las fechas. El 23 mantiene el mismo verde que los demás déficits altos bajo el contorno naranja. |

[Comparación en Claro](exploracion-claro.png) · [Comparación en Oscuro](exploracion-oscuro.png)

Se eligió C. El candidato incrementa ligeramente el pigmento respecto del boceto, especialmente en la intensidad baja. La superficie y el signo indican el balance. El contorno indica selección y deja visible su centro. El punto de Hoy puede coexistir con ambos. La separación del vidrio interactivo y la superficie de lectura sigue el uso funcional del material que describe Apple. [Materiales](https://developer.apple.com/design/human-interface-guidelines/materials) · [Diseño para plataformas Apple](https://developer.apple.com/design/) · [Meet Liquid Glass, adaptabilidad y principios](https://developer.apple.com/videos/play/wwdc2025/219/)

## Tipografía a densidad móvil

Se comparó Barlow Condensed con la tipografía del sistema a igual tamaño. En la celda de 46,14 px del estudio, «−1.360» ocupó 31,84 px con Barlow y 39,36 px con la fuente del sistema. El espacio adicional separa los dígitos del signo y hace más visible el separador de miles. Para la cuadrícula mensual se prefirieron los números tabulares del sistema. Barlow conserva el protagonismo en títulos y métricas de mayor tamaño. La medida corresponde a Chrome en este entorno y la fuente del sistema varía según el dispositivo.

[Tipografía en Claro](exploracion-tipo-claro.png) · [Tipografía en Oscuro](exploracion-tipo-oscuro.png)

## Un mapa pequeño para Año

Las láminas aíslan la franja de actividad con los registros del escenario abundante. Febrero tiene seis días con actividad, septiembre tiene treinta y noviembre tiene cinco hasta el día 13. La propuesta anterior comunica cobertura. La franja con un lugar por fecha también permite reconocer la alternancia de septiembre. En febrero se aprecian los intervalos entre registros y en noviembre se ve dónde termina el tramo transcurrido.

Se eligió la franja única. El superávit aparece arriba y el déficit abajo, de modo que su posición aporta información además del color. En el candidato, la altura refuerza la intensidad, el balance cero ocupa el centro y el registro parcial tiene doble trazo. La franja sirve para comparar meses. El promedio y el recuento siguen siendo texto legible, y abrir el mes permite consultar el día exacto. En un ancho pequeño, las marcas individuales de intensidad cercana siguen siendo difíciles de comparar. [Prototipo anual en Claro](exploracion-anual-claro.png) · [Prototipo anual en Oscuro](exploracion-anual-oscuro.png)

El uso de signos, posición y marcas específicas para datos incompletos sigue la recomendación de acompañar el color con otra señal. La activación de una fecha y la lectura del saldo deben seguir siendo inmediatas aunque se reduzca el movimiento. [Color](https://developer.apple.com/design/human-interface-guidelines/color) · [Movimiento](https://developer.apple.com/design/human-interface-guidelines/motion)

## Límite de la comparación

La valoración de la rapidez de lectura es una inspección de diseño con una muestra controlada. Un estudio cronometrado con usuarios y la revisión en Safari de un iPhone físico siguen pendientes. La iluminación ambiental, True Tone y el tamaño real de los caracteres pueden modificar la percepción de los tonos más suaves.
