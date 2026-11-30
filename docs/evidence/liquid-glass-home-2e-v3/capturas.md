# Comparativa de las tres iteraciones

La fecha de la app está fija en el 13 de noviembre de 2026, en Buenos Aires. Las tres columnas usan el mismo perfil sintético, los mismos registros y la misma selección. Se cargó la aplicación React en Chrome de escritorio, a 375 × 812 y 1440 × 900, en Claro y Oscuro. Cada versión tiene 36 capturas. En móvil se incluye un segundo encuadre del año para ver los últimos meses.

| Septiembre a 375 px | Primera · `bc34cbb` | Segunda · `7f96651` | Tercera · candidato |
| --- | --- | --- | --- |
| Oscuro | ![Primera, septiembre oscuro](primera/375-dark-completo-mes.jpg) | ![Segunda, septiembre oscuro](segunda/375-dark-completo-mes.jpg) | ![Tercera, septiembre oscuro](tercera/375-dark-completo-mes.jpg) |
| Claro | ![Primera, septiembre claro](primera/375-light-completo-mes.jpg) | ![Segunda, septiembre claro](segunda/375-light-completo-mes.jpg) | ![Tercera, septiembre claro](tercera/375-light-completo-mes.jpg) |

| Escenario y encuadre | Primera | Segunda | Tercera |
| --- | --- | --- | --- |
| A · Septiembre completo, 1440 px claro | [Mes](primera/1440-light-completo-mes.jpg) | [Mes](segunda/1440-light-completo-mes.jpg) | [Mes](tercera/1440-light-completo-mes.jpg) |
| A · Semana con comida y ejercicio, 375 px oscuro | [Semana](primera/375-dark-completo-semana.jpg) | [Semana](segunda/375-dark-completo-semana.jpg) | [Semana](tercera/375-dark-completo-semana.jpg) |
| A · Detalle del 23, 375 px claro | [Detalle](primera/375-light-completo-detalle.jpg) | [Detalle](segunda/375-light-completo-detalle.jpg) | [Detalle](tercera/375-light-completo-detalle.jpg) |
| B · Hoy y estados mixtos en noviembre, 375 px claro | [Mes](primera/375-light-mixto-mes.jpg) | [Mes](segunda/375-light-mixto-mes.jpg) | [Mes](tercera/375-light-mixto-mes.jpg) |
| C · Dos días con actividad, 1440 px oscuro | [Año](primera/1440-dark-nuevo-ano.jpg) | [Año](segunda/1440-dark-nuevo-ano.jpg) | [Año](tercera/1440-dark-nuevo-ano.jpg) |
| D · Once meses con actividad, 1440 px claro | [Año](primera/1440-light-abundante-ano.jpg) | [Año](segunda/1440-light-abundante-ano.jpg) | [Año](tercera/1440-light-abundante-ano.jpg) |
| D · Últimos meses, 375 px oscuro | [Año](primera/375-dark-abundante-ano-final.jpg) | [Año](segunda/375-dark-abundante-ano-final.jpg) | [Año](tercera/375-dark-abundante-ano-final.jpg) |

La carpeta de cada iteración incluye los dos temas y ambos tamaños para cada encuadre. [Primera](primera) · [Segunda](segunda) · [Tercera](tercera)

## Registros y comprobaciones

- **A · Mes completo.** Septiembre tiene 30 días con comidas. Los saldos diarios siguen la secuencia −180, +210, −380, +420, −1.360 y +1.240 kcal cinco veces. Se comprueban las 30 cifras renderizadas y la categoría de intensidad de cada una. El miércoles 23 está seleccionado en las tres versiones. El gimnasio y el fútbol permiten comprobar las marcas de Semana.
- **B · Estados mixtos.** El 8 y el 13 de noviembre tienen déficit, el 9 tiene superávit, el 10 tiene un balance de cero, el 11 tiene pasos y agua, y el 12 está vacío. El día consultado coincide con Hoy, 13. El 17 contiene una comida futura. La prueba comprueba el estado parcial, el cero calculado, los atributos de Hoy y selección y la fecha futura deshabilitada con evidencia en su nombre accesible.
- **C · Usuario nuevo.** Hay una jornada de pasos y otra con comidas. Noviembre es el único mes con registros.
- **D · Historial abundante.** Los primeros diez meses tienen entre 6 y 30 días registrados por mes. Noviembre reúne fechas de ambos signos, balance cero, registro parcial, vacío y futuro. Diciembre es completamente futuro. Se comprueba que las doce tarjetas estén presentes.

Los datos se inyectan en la frontera sintética antes de consultar el historial. Al cerrar cada combinación de ancho y tema se comprueba que los contadores de escrituras, llamadas de IA y solicitudes externas sean cero. La comparación visual de rapidez de lectura es cualitativa.

## Reproducción

Los scripts usan las dependencias instaladas del proyecto y Playwright. `PLAYWRIGHT_MODULE` permite indicar otra instalación local y `PLAYWRIGHT_BROWSERS_PATH` permite usar el grabador de Playwright. Para cada referencia, iniciar su servidor local y ejecutar el comando de capturas en otra terminal. Detenerlo antes de pasar a la siguiente referencia.

```sh
node scripts/home-mobile/serve-qa.mjs --history-data --glass-home-2e-v3=first --port=5193
node scripts/fitness-global/liquid-glass-home-2e-v2-captures.mjs --before --v3 --iteration=first

node scripts/home-mobile/serve-qa.mjs --history-data --glass-home-2e-v3=second --port=5193
node scripts/fitness-global/liquid-glass-home-2e-v2-captures.mjs --before --v3 --iteration=second

node scripts/home-mobile/serve-qa.mjs --history-data --glass-home-2e-v3=third --port=5194
node scripts/fitness-global/liquid-glass-home-2e-v2-captures.mjs --v3 --iteration=third --video --results=../home-2e-v3-motion.json
```

Para la primera y segunda iteración, el servidor obtiene `src`, los recursos públicos y la configuración de sus respectivos commits con `git archive`. Para la tercera, sirve el árbol del candidato. El informe contiene únicamente datos generados por la [fixture](../../../scripts/fitness-global/liquid-glass-home-2e-v3-fixtures.mjs).

## Movimiento observado

Los videos recorren la selección entre el 22 y el 23 de septiembre, el avance de mes, Hoy, Semana con teclado, Año, el regreso a octubre desde su tarjeta y la leyenda. El recorrido a 375 px termina en el detalle diario. [375 × 812 · Oscuro](tercera/movimiento-375-dark.webm) · [1024 × 768 · Claro](tercera/movimiento-1024-light.webm)

Los archivos VP8 a 25 fps duran 18,80 s y 18,64 s. El codificador redondeó el ancho impar de 375 px a 374 px en el video. Las capturas JPG conservan los 375 px del viewport.

En Chrome de escritorio, con grabación activa y datos sintéticos abundantes, 18 de las 19 acciones tuvieron un intervalo p95 entre fotogramas de 17 ms. El avance de mes a 375 px llegó a 33 ms. El intervalo individual más largo fue de 267 ms a 375 px al abrir octubre y de 250 ms a 1024 px al abrir Año u octubre. Los intervalos incluyen el trabajo de la aplicación en desarrollo y la captura de video. La fluidez percibida con Safari, el compositor y las barras dinámicas de un iPhone físico requieren revisión en dispositivo.
