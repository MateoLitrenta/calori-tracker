# Tu actividad · Lectura del balance en Inicio 2E

La segunda iteración dejó el balance de cada fecha en una línea de 2 px. En un septiembre con treinta días registrados, costaba ver la secuencia de déficits y superávits. La tercera conserva la composición de `7f966511` y extiende el verde y el rojo al interior de cada fecha. Al tocar el 23 de septiembre, el contorno naranja rodea el mismo verde que identifica su déficit de 1.360 kcal.

[Septiembre en las tres iteraciones, en Claro y Oscuro](capturas.md) · [Estudio de las tres alternativas cromáticas y la tipografía](exploracion.md)

## Decisiones de diseño

- **Semana y Mes.** La superficie tiene menos pigmento cerca de la fecha y más cerca del saldo. Se mantienen las tres intensidades de cada signo. El signo y los números tabulares permiten leer las cifras independientemente del color. El cero tiene superficie neutra, el registro parcial lleva texto y trazo discontinuo, y el día vacío lleva un guion. El punto de Hoy puede coexistir con la selección.
- **Controles.** El selector de escala y la cápsula de anterior, Hoy y siguiente toman el reflejo, el borde y la sombra de la navegación de Calori. Las divisiones interiores son cortas. Pulsar un control da respuesta inmediata y el indicador de escala conserva su desplazamiento y el ajuste de movimiento reducido.
- **Año.** Una franja reserva un lugar para cada fecha real del mes. El superávit se eleva y el déficit desciende. La altura distingue tres intensidades. El cero ocupa el centro y el registro parcial tiene doble trazo. Los días futuros quedan fuera de la lectura energética. La cobertura y el promedio mensual se leen aparte.
- **Detalle diario.** El importe protagonista y un leve tinte de fondo retoman el signo del día consultado. La tipografía condensada se conserva en encabezados y métricas grandes. Ingesta y gasto estimado mantienen sus etiquetas y valores propios.

## Evidencia y límites

Las 108 capturas comparan la misma cuenta sintética y la misma fecha en las tres versiones. Hay un septiembre completo, un noviembre con estados mixtos, una cuenta con dos registros y un historial con actividad en once meses. Las grabaciones muestran la selección, el cambio de escala, la navegación temporal y el retorno al detalle. [Galería y grabaciones](capturas.md)

La matriz de Chrome y WebKit cruzó siete anchos, dos temas, tres escalas y texto al 100 y al 200 %. El contraste de las cifras seleccionadas llegó como mínimo a 5,62:1. La prueba de Año cotejó sesenta marcas diarias con su categoría en Mes. La CI del commit y la Preview correspondiente están enlazadas en el [PR #110](https://github.com/MateoLitrenta/calori-tracker/pull/110). [Matriz, mediciones y comandos](navegador.md)

En la comparación visual, los treinta balances se distinguen mejor que con la línea fina de la segunda iteración. La franja anual permite localizar patrones entre meses, aunque a 375 px sigue siendo más fácil comparar días individuales al abrir Mes. En desarrollo, abrir Año en Chrome pasó de 124 a 178 ms de mediana en tres repeticiones. La percepción de rapidez, VoiceOver y la interacción con las barras dinámicas requieren una revisión en iPhone físico.

## Recorrido para la revisión personal

1. Abrí **Inicio → Tu actividad → Mes**. Con la muestra sintética, mirá septiembre completo antes de abrir un día. Compará el 22 (+420) y el 23 (−1.360) y seguí el color desde la fecha seleccionada hasta su detalle.
2. En **Semana**, compará el signo y las marcas de comida y ejercicio. Volvé a **Hoy**. En el noviembre de la muestra, el 10 tiene balance cero, el 11 es parcial, el 12 está vacío y el 17 es futuro.
3. En **Año**, compará febrero con septiembre. Abrí un mes y comprobá el foco sobre la fecha. El calendario superior de Inicio conserva su día editable hasta que actives **Ver y editar**.
4. Repetí en Claro y Oscuro. En Safari de iPhone, probá el paso de Año a un mes con mucha actividad, el regreso a Hoy y el alcance del último control con la barra del navegador visible.

La galería y los videos permiten hacer el recorrido con las fechas indicadas sin cargar la muestra en una cuenta. En una Preview autenticada, los períodos disponibles dependen del historial de esa cuenta.
