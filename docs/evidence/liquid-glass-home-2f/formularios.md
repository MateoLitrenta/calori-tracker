# Hojas de Inicio y confirmación de salida

## Inspección previa

Referencia `35b34307f15f7907cf457cc7843f4fbecb85a26d`. Las medidas son píxeles CSS de la aplicación con la fixture local. Se midió cada caja con `getBoundingClientRect()` desde la cara exterior del borde. Los radios son los cuatro valores de `getComputedStyle()`, en orden superior izquierda, superior derecha, inferior derecha e inferior izquierda. Claro y Oscuro dieron las mismas coordenadas en Chrome con texto al 100 %.

| Superficie o control | Geometría previa | Distancia o ubicación comprobada |
| --- | --- | --- |
| Comida, ejercicio y peso en móvil | Hoja y cabecera 0 en las cuatro esquinas | Ocupan todo el ancho. Los botones comienzan a 71,69 del borde superior en 320 y 375. El contenido con campos se desplaza debajo de ellos. |
| Comida y ejercicio en escritorio | Hoja 26, cabecera 25 / 25 / 0 / 0 | 1 de borde entre ambas curvas. El extremo de Guardar queda a 19 del lado y 13 del fondo en 1440. |
| Peso en escritorio | Hoja 26, cabecera 25 / 25 / 0 / 0 | Guardar queda a 17 del lado y 17 del fondo. El campo comienza a 25 del lateral. |
| Detalle del registro | Hoja 26 / 26 / 0 / 0 en móvil, 26 en escritorio. Cabecera 25 / 25 / 0 / 0 | 1 de borde. El botón Eliminar está a 17 del costado tanto en 375 como en 1440. |
| Calendario mensual | Hoja 26 / 26 / 0 / 0 en móvil, 26 en escritorio. Cabecera 26 / 26 / 0 / 0 | La cabecera arranca a 1 de la hoja. Ambas curvas tenían el mismo radio a pesar del desplazamiento. |
| Grilla de fechas y días | Grilla 18, días 14 | La grilla comienza a 126 del borde superior, con 5 de margen lateral a 320 y 17 a 375 o 1440. El borde propio de la grilla mide 1. |
| Descarte, eliminación y salida | Diálogo 26 y botones 14 | Los extremos inferiores de las acciones se separan del borde por 17 en móvil y 25 en escritorio. A 320, los botones de descarte se apilan. |
| Descripción, tipo, hora, actividad y peso | 14 | Están alejados de las esquinas del diálogo y deben ser legibles en la columna móvil y la disposición de escritorio. |
| Cámara, galería y chips de actividad | 999, ajustado por el navegador a la mitad de la altura | Botones de al menos 44 de alto. El cierre de cabecera es circular. |

Las hojas heredaban su radio de la barra lateral y los controles lo calculaban restando un espaciado de 12 aun en posiciones donde esa distancia era distinta. La prueba contrasta dimensiones, posición, fuente y pintura con la referencia y permite detectar cambios de distribución durante la migración.

La regla concéntrica corresponde a las esquinas que comparten posición. El campo de peso, por ejemplo, está lejos de los remates de la hoja. Un radio fijo permite reutilizarlo en otras composiciones. Las fechas exteriores de la última fila sí tocan las esquinas de su propia grilla y se pueden calcular a partir de su borde. La explicación de Apple distingue rectángulo fijo, cápsula y rectángulo que toma la geometría de su contenedor. [WWDC25, minuto 3:03](https://developer.apple.com/videos/play/wwdc2025/356/?time=183) · [ConcentricRectangle](https://developer.apple.com/documentation/swiftui/concentricrectangle) · [WWDC25, diseño de controles de escritorio](https://developer.apple.com/videos/play/wwdc2025/310/)

## Aplicación de la dirección C

| Pieza | Radio anterior → radio del sistema | Regla y excepción |
| --- | --- | --- |
| Altas y edición de comida, ejercicio y peso | Móvil 0 → 0. Escritorio 26 → 28 | El editor móvil es de borde a borde. Los extremos pintados de cabecera y pie en escritorio siguen el contorno interior de 27 después del trazo de 1. La unión horizontal con el cuerpo conserva radio 0. |
| Detalle del registro y calendario | 26 → 28 en las esquinas libres. La cabecera del calendario pasa de 26 a 27 y la de detalle, de 25 a 27 | En móvil el borde inferior toca el extremo de pantalla y sigue recto. En escritorio el pie acompaña los remates inferiores de la hoja. |
| Grilla mensual y días | 18 → 20 en la grilla. Las dos esquinas inferiores exteriores de la última fila pasan de 14 a 19 | La grilla está lejos de las esquinas de la hoja y tiene su propio radio de tarjeta. Las fechas tangentes a su borde usan 20 − 1 únicamente en la esquina compartida. Los demás remates de cada día usan 14. |
| Descartar, eliminar y cerrar sesión | Diálogo 26 → 28. Botones 14 → 11 a 320 y 375, 14 → 10 a 1440 | La regla es el mayor valor entre 10 y el radio exterior menos la separación efectiva. En móvil, 28 − 17 = 11. A 1440, el inset de 25 dejaría 3. El mínimo de 10 evita reducir los botones a rectángulos casi rectos. Ambos usan ese radio también cuando el texto fuerza el apilado. |
| Campos, selectores y acciones de formulario | Campos y botones de pie 14 → 14, cierre de cabecera 50 % | Son controles independientes. La fila de acciones cambia de posición entre móvil y escritorio. La separación de Guardar respecto de ambos bordes de la hoja también varía por formulario. |
| Foto, actividad y acciones rápidas | Galería, cámara, «Ahora» y chips conservan la cápsula adaptada a su altura | El vídeo y la miniatura usan el radio fijo de control. El botón de captura y su cierre toman la familia cápsula. |

El contorno usa el mismo borde que delimita el material. La cabecera, el cuerpo y el pie dibujan sus respectivas esquinas con el radio interior de la hoja. La grilla tampoco necesita recortar o enmascarar sus hijos para obtener ese contorno. El CSS continúa usando arcos de `border-radius` en los dos motores.

## Método reproducible

Usar el perfil global de la fixture en las dos compilaciones. HMR puede cargar las hojas de estilos anteriores en distinto orden. En la exploración de Peso esto alternó el espacio entre etiqueta y campo entre 5 y 8 px. La comparación estricta emplea los paquetes de Vite optimizados, que fijan ese orden para todas las muestras.

```sh
node scripts/home-mobile/serve-qa.mjs --history-data --liquid-glass --glass-home-2f=before --build-qa
node scripts/home-mobile/serve-qa.mjs --history-data --liquid-glass --glass-home-2f=after --build-qa
node scripts/fitness-global/liquid-glass-home-2f-forms.mjs --before --results=../forms-chrome-before.json
node scripts/fitness-global/liquid-glass-home-2f-forms.mjs --reference=../forms-chrome-before.json
node scripts/fitness-global/liquid-glass-home-2f-forms.mjs --webkit --before --results=../forms-webkit-before.json
node scripts/fitness-global/liquid-glass-home-2f-forms.mjs --webkit --reference=../forms-webkit-before.json
```

Cada ejecución sirve la compilación desde loopback. En Chrome y WebKit se abre cada hoja desde su control real, se recorre el selector con flechas y se comprueba la devolución del foco al cancelar la salida. A 375 la prueba amplía el texto a 32 px y usa toques emulados para abrir y cerrar la cámara y descartar el borrador. La cámara se sustituye por una promesa local bajo control de la prueba. La medición del capturador corresponde a sus controles, sin usar imagen ni permiso de un dispositivo.

| Recorrido visual | Referencia | Candidata |
| --- | --- | --- |
| Calendario, borde de la grilla · 1440 oscuro | [Antes](antes/1440-dark-arco-grilla-de-fechas.png) | [Después](despues/1440-dark-arco-grilla-de-fechas.png) |
| Formulario de peso · 375 claro | [Antes](antes/375-light-peso.jpg) | [Después](despues/375-light-peso.jpg) |
| Detalle de un registro · 375 oscuro | [Antes](antes/375-dark-detalle-registro.jpg) | [Después](despues/375-dark-detalle-registro.jpg) |
| Confirmación, ampliación · 375 claro | [Antes](antes/375-light-arco-confirmacion.png) | [Después](despues/375-light-arco-confirmacion.png) |
| Salida, ampliación · 1440 oscuro | [Antes](antes/1440-dark-arco-cerrar-sesion.png) | [Después](despues/1440-dark-arco-cerrar-sesion.png) |
