# Inicio 2F · Auditoría de geometría

Base integrada de #110: `35b34307f15f7907cf457cc7843f4fbecb85a26d`. Las comparaciones usan dos copias de la aplicación con la misma cuenta, fechas y registros sintéticos. La referencia se sirve a partir del árbol Git del merge. La rama nueva adopta las formas únicamente en Inicio y en la confirmación compartida de salida.

## Evidencia visual

| Para revisar | Evidencia |
| --- | --- |
| Elegir entre formas fijas, cápsulas y curvas concéntricas | [Las tres propuestas a 375 y 1440 px](visual.md#tres-direcciones-antes-de-implementar) |
| Recorrer Inicio, los tres períodos y el detalle diario | [Galería completa, con móvil y escritorio en ambos temas](visual.md) |
| Medir calendario, balance, acciones, hábitos, registros y recibos | [Auditoría previa, radios finales y excepciones](inicio.md) |
| Medir formularios y selector de fecha, foto, descarte, eliminación y salida | [Auditoría de hojas y confirmaciones](formularios.md) |
| Aplicar la regla en otro componente | [Sistema geométrico y ejemplos CSS](../../design-system-geometria.md) |

La dirección C conserva la lectura de los botones de incremento y permite que el extremo de Agregar comida acompañe una o dos líneas. A hacía demasiado parecidos esos dos tipos de acción. En B los incrementos cuadrados de 44 px se convertían en círculos aunque la tarjeta tuviese lados largos. Pasar de la muestra C al producto requirió medir cada separación: el inset inferior de Hábitos es estable en 8 px y la distancia lateral cambia con el ancho. Con la tarjeta final de 20 px resultó un control de 12 px.

## Tu actividad · Auditoría previa y medidas finales

Lecturas en píxeles CSS sobre la misma fecha de noviembre. La columna interior muestra primero el valor previo. Para radios elípticos, el primer número corresponde al eje horizontal. Una sombra interior del tablero dibuja su trazo sin sumar un píxel a su caja. El calendario incluye los encabezados de días, por lo que la relación se toma de las celdas contiguas a los extremos del tablero y se repite en la grilla para que ninguna fecha tenga una prioridad visual distinta al mover la selección.

| Elemento | Radio exterior previo → final | Separación real (x, y) | Radio interior previo → final |
| --- | --- | --- | --- |
| Mes y Semana a 375 | 14 → 14 | Tablero a celda 2, 4 | Celda 10 → 12 × 10 |
| Mes y Semana a 1440 | 14 → 14 | Tablero a celda 4, 4 | Celda 15 → 10 × 10 |
| Pigmento y contorno de selección | Caja táctil anterior | 0, 2 dentro de la celda | A 375, 10 → 12 × 8; a 1440, 15 → 10 × 8. Las dos capas ocupan los mismos bordes. |
| Mes seleccionado de Año | 14 → 20 | 4 en ambos ejes | 14 → 16. Al enfocar o apuntar a otro mes, su contorno también usa 16; en reposo quedan los separadores rectos. |
| Detalle y placa del balance diario | 26 → 28 | Relleno del detalle 16 lateral en móvil y 28 en escritorio | Placa 14 → 14. Hay texto antes y registros o acciones después. Esta pieza necesita un contorno fijo propio. |
| Ver y editar y resumen | Control 14; resumen integrado | No forman una pareja de esquinas exteriores | Control fijo 14. El resumen utiliza los separadores y las marcas existentes. |
| Selector Semana / Mes / Año y Hoy | Cápsula → cápsula | El selector de períodos mide 54 de alto | Radio exterior utilizado 27. La transición de 100vmax al token de cápsula conserva el arco pintado. |

## Qué mirar en la Preview

1. En Inicio a 375 px, comparar los extremos de Agregar comida y Agregar ejercicio con los de −250 y +250. Abrir el desglose. La junta horizontal entre calendario y balance debe seguir recta. [Antes](antes/375-dark-inicio.jpg) · [Después](despues/375-dark-inicio.jpg)
2. Expandir Registros del día y recorrer con Tab hasta su última fila. Probar una lista corta y otra plegada. El foco de la primera y última fila debe seguir el contorno exterior. [Detalle previo](antes/375-light-arco-registro.png) · [Detalle final](despues/375-light-arco-registro.png)
3. En Tu actividad, pasar de Semana a Mes y a Año. Seleccionar un día de déficit y otro de superávit. El pigmento continúa debajo del anillo naranja y los doce meses siguen disponibles. [Semana](despues/375-dark-semana.jpg) · [Año](despues/1440-light-ano.jpg)
4. Abrir una comida, desplegar la foto, escribir un borrador y cancelar. Recorrer la confirmación con Tab y Escape. Repetir desde Cerrar sesión y elegir Cancelar. Cambiar a escritorio para comparar las esquinas inferiores del formulario con el remate recto del editor móvil. [Móvil](despues/375-dark-confirmacion.jpg) · [Escritorio](despues/1440-light-formulario.jpg)
5. Repetir con texto grande y el tema del sistema. En un teléfono físico, comprobar el borde inferior de la hoja con el teclado visible y tocar los extremos de los controles de Hábitos y las fechas junto al borde. En pantalla de alta densidad, observar las esquinas en ambos temas.

## Revisión óptica y límites

En la comparación de 375 px, el cambio perceptible a distancia de lectura está en los extremos de las dos acciones de alta. El beneficio más sutil está en el margen de Agua y en la primera y última fila. En escritorio, los controles secundarios conservan lados rectos que permiten seguir leyendo una columna. En las ampliaciones del calendario, el detalle y las confirmaciones, borde y reflejo terminan en el mismo arco. Una ampliación de una captura rasterizada sirve para ver la alineación; el antialiasing final depende de la pantalla y del motor. [Ampliaciones de las esquinas](visual.md)

La evidencia usa Chrome y WebKit de escritorio controlados mediante Playwright, datos en memoria y tacto emulado. La revisión personal en Safari de iPhone y la percepción del material en una pantalla física permanecen pendientes.

## Reproducir las comprobaciones

| Comprobación | Resultado observado |
| --- | --- |
| Semana, Mes y Año, siete anchos, dos temas, dos tamaños de texto | 84 configuraciones en Chrome 158 y 84 en WebKit 26.0. Desborde horizontal global máximo de 0 px en ambos. El desplazamiento local de la grilla sigue disponible a 320. |
| Contraste y foco | La matriz evaluó 566 muestras en Chrome y 554 en WebKit. Mínimo de texto habilitado medido en la matriz: 5,56:1 y 5,62:1 respectivamente. Se comprobó también el foco de un mes sin seleccionar y el retorno del foco al cerrar los diálogos. |
| Geometría de otras pantallas | Coincidieron las huellas de 12 elementos de Coach, 15 de Datos, 14 de Perfil y 21 de Landing por combinación, en los dos motores, a 375 y 1440, en Claro y Oscuro. Se compararon radios, tipografía, rellenos, fondos, bordes, sombras y color. |
| Guardar y reintentar | Error y reintento en la fixture de registros, aviso flotante de ejercicio de 28 px y borrador conservado en las cuatro comparaciones visuales. |
| Comportamiento nativo | Teclado, movimiento reducido y tacto emulado probados. El navegador de prueba no reproduce las barras dinámicas, el teclado nativo ni la pantalla de un iPhone físico. |

Arrancar las dos fixtures en terminales separadas con `node scripts/home-mobile/serve-qa.mjs --history-data --liquid-glass --glass-home-2f=before --port=5193` y `node scripts/home-mobile/serve-qa.mjs --history-data --liquid-glass --glass-home-2f=after --port=5194`. Para WebKit añadir `--webkit` a los comandos de navegador y guardar sus referencias con nombres distintos. El navegador de la prueba sólo puede solicitar recursos del servidor local.

```sh
node scripts/fitness-global/liquid-glass-home-2f-geometry.mjs --before --results=../geometria-base.json
node scripts/fitness-global/liquid-glass-home-2f-geometry.mjs --reference=../geometria-base.json
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=2f --section=matriz --before --results=../matriz-base.json
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=2f --section=matriz --reference=../matriz-base.json
node scripts/fitness-global/liquid-glass-home-2e-v5-appearance.mjs --2f
node --test --test-concurrency=1 tests/home-shapes.test.mjs tests/navigation-glass.test.mjs tests/history-experience.test.mjs tests/precision-layout.test.mjs tests/public-entry.test.mjs
```

La matriz verifica 320, 375, 390, 430, 768, 1024 y 1440 px en Semana, Mes y Año, con los dos temas y texto a 100 y 200 %. El cotejo con la referencia integrada exige conservar el material, las dimensiones y el texto de Inicio y de la navegación compartida. La prueba focalizada compara también controles visibles de Coach, Datos, Perfil y Landing a 375 y 1440. Los recorridos de apariencia comprueban Sistema, foco, Escape y tamaño de los controles de confirmación.

La regresión completa y la comprobación de esquema se ejecutan en Linux mediante `Calori staging schema rehearsal`, en el SHA que señala el PR. El workflow restaura PostgreSQL y PostgREST desechables y comprueba tipos de frontend y APIs, lint, compilación y diff. El workflow histórico `integration-v9-1` permanece omitido. Los enlaces a la ejecución final y a la Preview están en el PR.
