# Liquid Glass · Datos

Los registros son sintéticos. La vista ejecuta los componentes de Calori y las pruebas usan el servidor local de QA con Auth, datos e IA simulados. La fecha de referencia es el 13 de noviembre de 2026 en Buenos Aires.

## Recorrido de revisión

1. En **Semana**, leé el balance promedio y abrí **Cómo se calculan**. La muestra incluye comidas, días con actividad sin comidas y una fecha futura. Revisá las bases de consumo y gasto. [Móvil Claro](01-movil-claro-semana.jpg) · [Escritorio Claro](05-escritorio-claro-semana.jpg)
2. Seleccioná lunes a sábado. La ficha conserva fecha, unidades y cobertura. Martes muestra una ingesta registrada de 0 kcal, miércoles tiene actividad sin comidas y sábado es futuro. Cerrá la ficha con Escape o con **Quitar selección** para volver a la barra seleccionada. [Semana en Oscuro](02-movil-oscuro-semana-detalle.jpg)
3. Cambiá a **Mes** y elegí el segundo grupo. En **Año**, recorré los doce meses con el carril y las flechas en móvil. La unidad pasa a kcal/día en ambas escalas. [Mes en móvil](03-movil-claro-mes-detalle.jpg) · [Mes en escritorio](06-escritorio-oscuro-mes.jpg) · [Año en Chrome](04-movil-oscuro-año.jpg) · [Año en WebKit](10-webkit-oscuro-año.jpg)
4. Bajá a **Actividad** y **Comparado con el período anterior**. Revisá las cuatro métricas de actividad y las diferencias firmadas con ambos intervalos y coberturas. [Actividad y comparación](07-escritorio-claro-actividad-comparacion.jpg)
5. Probá sin registros, con texto ampliado y durante la carga. [Estado vacío](08-movil-claro-vacio.jpg) · [320 px y texto al 200 %](09-movil-oscuro-320-texto-200.jpg) · [Carga](11-movil-claro-carga.jpg)

[Recorrido de 17 segundos](recorrido.webm)

## Validación de navegador

- Chrome 158 y WebKit 26 en Windows. Seis configuraciones por motor, con Claro y Oscuro a 320, 390 y 1440 px. Cada configuración recorrió los tres períodos y comparó medias, diferencias y alturas de barra con el cálculo oficial.
- La muestra incluye historial abundante, cero registros, un registro, déficit, superávit, equilibrio, actividad sin comidas y fechas futuras. Se comprobaron el desplazamiento anual tras redimensionar, el retorno de foco al cerrar, el movimiento reducido, el contraste de texto y controles con áreas de al menos 44 × 44 px.
- A 320 px y texto al 200 %, el detalle crece para mostrar las etiquetas y unidades completas. En la muestra de actividad sin comidas midió 547 px al seleccionar en Chrome, desde una reserva inicial de 371 px. El desplazamiento vertical se conservó y no hubo desborde horizontal de página en ninguno de los motores.

El servidor de revisión se inicia con `node scripts/home-mobile/serve-qa.mjs --history-data --data-november --port=5194`. En `http://127.0.0.1:5194/qa` se puede cambiar de cuenta y editar los registros de la sesión local. Los estados históricos del recorrido se prepararon con el fixture del navegador. WebKit se ejecutó en Windows. Quedan pendientes Safari en un dispositivo físico y lectores de pantalla.
