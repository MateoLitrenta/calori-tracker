# Tu actividad · Pruebas de navegador de la iteración 3

La app React/Vite se ejecutó con un reloj local fijo y registros sintéticos. El servidor aisló las solicitudes al origen de pruebas. En cada motor se recorrieron 320, 375, 390, 430, 768, 1024 y 1440 px, en Claro y Oscuro, con Semana, Mes y Año al 100 y al 200 % del tamaño de texto.

## Layout, interacción y contraste

| Motor | Configuraciones aprobadas | Comparaciones de Inicio con 2E.2 | Menor espacio sobre la barra móvil | Muestras de contraste general | Mínimo texto / iconos activos |
| --- | ---: | ---: | ---: | ---: | --- |
| Chrome 158.0.8127.37 | 84/84 | 14/14 | 12 px | 566 | 5,39:1 / 5,91:1 |
| WebKit 26.0 | 84/84 | 14/14 | 11 px | 554 | 5,39:1 / 5,91:1 |

Los 168 casos conservaron blancos de al menos 44 × 44 px, texto dentro de sus controles y ancho de página dentro del viewport. Las 28 comparaciones verificaron contenido y geometría del calendario superior, balance, acciones, Hábitos, registros y navegación respecto del candidato `7f966511`.

El control de geometría midió los botones activos, el recorte de cada texto visible dentro de su control y el ancho desplazable del documento y de la aplicación. Verificó el último control de edición y el resumen energético por hit-test sobre el centro de cada control. A 320 px «Hoy» reveló el domingo con 28 px de scroll dentro del calendario. El foco permaneció en «Hoy» al repetir con Enter y el desplazamiento vertical fue de 0 px.

Se comprobaron Tab, flechas, Espacio, Enter, selección táctil emulada y retorno al detalle. Cerrar y reabrir «Tu actividad» conservó el acceso por teclado. El día editable cambió al pulsar «Ver y editar». Los casos de cambio de período abarcaron meses de cinco y seis filas, año bisiesto, cruce de año y una fecha UTC distinta del día local. Con movimiento reducido se comprobó la cancelación de la transición en curso y el siguiente cambio de vista. Hubo cero escrituras, llamadas de IA y peticiones externas en la matriz.

Para el contraste se retiró la tinta del texto y de los iconos durante una captura y se calculó la luminancia sobre el fondo efectivo, incluidas transparencias y reflejos. Se midieron los controles y textos activos a 375 y 1440 px. Se aplicó 4,5:1 al texto pequeño y 3:1 al texto grande y a los iconos. Las fechas deshabilitadas se registraron por separado.

## Diferenciación del balance

Septiembre tuvo treinta días registrados, quince en déficit y quince en superávit, con tres intensidades de cada signo. El recorrido táctil tomó el 5 y el 6 de septiembre, con **−1.360** y **+1.240 kcal**, en Semana y Mes. El guion comparó cada celda antes y después de tocarla, midió el contraste de su número y fecha, y comprobó que los cuatro dígitos y el signo cupieran en una línea a 375 px con texto normal. Al ampliar el texto al 200 %, ambas vistas conservaron las cifras, las áreas táctiles y el ancho de página.

En los dos motores, ambos tonos ocuparon el 100 % del interior muestreado en reposo. Con la fecha seleccionada, el mismo tono cubrió entre 99,7 y 100 % en Chrome y 100 % en WebKit. El naranja pasó de 0 % en reposo a 11,2–13,2 % de toda la celda. Las 16 lecturas adicionales por motor verificaron los números de día y energía con el contorno activo. El contraste mínimo de esos textos en ambos motores fue **5,62:1**.

La prueba cromática toma el 80 % central de la altura y del ancho de la celda, con tinta e iconos retirados. Cuenta píxeles con predominio verde o rojo mediante diferencias de canales. El contorno se mide sobre toda la captura por su predominio naranja. Estos porcentajes describen la superficie dibujada. La identificación por personas con distintas visiones del color requiere revisión de uso.

En Año se cotejaron las marcas una a una con las celdas de septiembre y noviembre al abrir el mes: cada uno de los 60 días conservó su categoría. Noviembre distinguió balance cero, registro parcial, día vacío y fecha futura incluso cuando esta última tenía una comida. El botón anual conserva su nombre accesible y sus cifras de resumen. Las marcas no añaden tabulaciones individuales.

## Cadencia y límites

Se ejecutó el mismo recorrido táctil emulado a 375 × 812 px, en Oscuro, con datos abundantes, movimiento normal y sin grabación de pantalla. Se descartó una vuelta de calentamiento y se midieron tres vueltas de seis acciones por versión y motor. Cada celda de la tabla indica la mediana en milisegundos entre el evento `click` y el primer `requestAnimationFrame` en el que ya estaba el contenido solicitado.

| Acción | Chrome 2E.2 | Chrome 2E.3 | WebKit 2E.2 | WebKit 2E.3 |
| --- | ---: | ---: | ---: | ---: |
| Seleccionar fecha | 130 | 121 | 89 | 91 |
| Cambiar a Semana | 110 | 97 | 116 | 100 |
| Cambiar a Año | 124 | 178 | 151 | 160 |
| Abrir octubre desde Año | 153 | 168 | 141 | 174 |
| Mes anterior | 161 | 142 | 185 | 185 |
| Hoy | 141 | 136 | 152 | 144 |
| **Mediana de las 18 acciones** | **144** | **142** | **143** | **154** |

El paso a Año y el paso de Año a octubre tardaron más en los dos motores. El mayor aumento fue el paso a Año en Chrome, de 124 a 178 ms. La mediana de los p95 individuales de los intervalos entre callbacks fue 19,7 → 21,5 ms en Chrome y 73 → 73 ms en WebKit. El peor intervalo individual pasó de 40 a 87 ms y de 93 a 104 ms, respectivamente. Son tres repeticiones en una compilación de desarrollo local, sin garantía de frecuencia ni de presentación física de los fotogramas. Para la revisión personal conviene repetir los cambios de Año a un mes denso y de vuelta en el iPhone. Las [grabaciones y sus mediciones](capturas.md) corresponden a una ejecución independiente.

WebKit de escritorio volvió a emitir el aviso `ResizeObserver loop completed with undelivered notifications.` a 1440 px en ambos temas, igual que en 2E.2. Las comprobaciones posteriores mantuvieron el foco, la geometría y la posición de lectura. Quedan pendientes Safari en iPhone físico, sus barras dinámicas, VoiceOver y la percepción del material y del movimiento en una pantalla real.

## Reproducir

Los comandos se ejecutan desde la raíz del repositorio. Iniciar la referencia y el candidato en terminales separadas. Para WebKit, configurar `PLAYWRIGHT_BROWSERS_PATH` para el binario instalado.

```sh
node scripts/home-mobile/serve-qa.mjs --history-data --glass-home-2e-v3=second --port=5193
node scripts/home-mobile/serve-qa.mjs --history-data --glass-home-2e-v3=third --port=5194
```

En otra terminal, ejecutar los runners secuencialmente. La referencia del layout también puede regenerarse desde el archivo inmutable de la segunda iteración. Repetir cada comando con `--webkit` y rutas de resultados propias para ese motor.

```sh
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=second --before --section=matriz --results=../referencia-2e2.json
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=third --section=matriz --reference=../referencia-2e2.json --results=../candidato-2e3.json
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=third --section=balances
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=second --before --section=cadencia --results=../cadencia-2e2.json
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=third --section=cadencia --results=../cadencia-2e3.json
```
