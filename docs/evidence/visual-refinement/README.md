# Segunda entrega visual de Calori

La revisión aprobada del PR #124 es `89886a12b662ffeca800b3c242962c729587826e`. Compara Datos, la barra inferior y la fecha de Inicio. [Videos y comprobaciones](glass-arrival/README.md)

La revisión anterior compara el acabado de la fecha con la sidebar y el menú inferior. [Capturas, video y comprobaciones](navigation-lens/README.md)

## Comparativas de la primera revisión

La comparación parte de `3b7570faa2499d8f4f01390c31f2e74a91419d88`. El laboratorio web ejecuta las pantallas de Calori con una cuenta inventada, fecha fija y servicios simulados en la Mac. Cada pareja conserva los mismos datos, tema, idioma y tamaño.

| Tamaño e idioma | Claro | Oscuro |
| --- | --- | --- |
| 1440 × 900 · Español | [Comparativa](1440-es-light.jpg) | [Comparativa](1440-es-dark.jpg) |
| 320 × 680 · English | [Comparativa](320-en-light.jpg) | [Comparativa](320-en-dark.jpg) |

## Recorridos de la comparativa

- **Inicio.** Día vacío, acción para agregar una comida y explicación de cómo se obtiene el balance. Día con comidas, hábitos y registros. Los dos estados se miden entre las mismas coordenadas de inicio y fin del panel.
- **Coach.** Bienvenida con registros y preguntas sugeridas, seguida de una conversación con respuesta sintética. La prueba mide la posición vertical del campo en los dos estados.
- **Datos.** Gráfico antes de seleccionar y con el detalle desplegado, foco y Enter para quitar la selección, y espacio al final de la vista. La muestra contiene un día con actividad sin comidas. La semana expresa el detalle por día y las agrupaciones identifican sus promedios y cobertura.
- **Perfil.** Identidad, peso registrado, peso base y objetivo. La cuenta cambia a un estado sin objetivo y se comprueba su texto en ambos idiomas. Apariencia muestra el idioma elegido junto al icono.
- **Actividad.** Se comprueba que un toque o clic elija el período y que Inicio y las flechas seleccionen la opción correspondiente. Se registran el foco visible, los objetivos táctiles de 44 px, la selección opaca con movimiento reducido y la lente activa con WebGL2. Las capturas usan movimiento reducido.

## Resultados web

| Medida en claro y oscuro | Base | Candidato |
| --- | ---: | ---: |
| Inicio sin registros · 1440 px en español | 386 px | 330 px |
| Inicio sin registros · 320 px en inglés | 588 px | 479 px |
| Resumen de Coach · 1440 px | 229 px | 187 px |
| Detalle de Datos sin selección · 1440 px | 144 px | 37 px |
| Detalle de Datos sin selección · 320 px | 248 px | 58 px |

El final de Datos conservó la reserva del PR #123. Las capturas de esta revisión histórica muestran el déficit en azul, el superávit en ámbar y el balance neutro con el color del texto. El candidato aprobado usa verde para el déficit y rojizo para el superávit. [Revisión de la paleta](user-feedback.md) Con un día comparable, Inicio y Datos mostraron la misma cifra y color en ambos temas. En las dos cuentas sintéticas, las cifras por período y las etiquetas numéricas de las barras coincidieron entre ambos checkouts. El campo de Coach quedó a la misma altura durante la bienvenida en escritorio y bajó de 649 a 811 px al empezar la conversación. [Medidas y paridad numérica](web.json)

A 320 px con texto al 200 %, la ayuda del día vacío usó todo el ancho y pasó a medir 73 px de alto, frente a 218–255 px durante la primera revisión del diseño. Las notas de peso en Perfil dispusieron de 198 px de ancho. Ambas comprobaciones se repitieron en español e inglés.

### Chromium del emulador Android

En Pixel 8 con Android 16, el período Mes respondió a un toque en Actividad y su opción midió 44 px de alto. En Datos, los toques abrieron y quitaron la selección del gráfico. Al final del scroll, la última tarjeta quedó visible por encima de la barra inferior. El recorrido se ejecutó en el navegador Chromium a 411 px. Las comprobaciones de la app instalada de iOS se registran aparte. [Teclado de la app iOS](ios.md)

## Cómo revisar

Desde los checkouts de la base y del candidato con sus dependencias instaladas, levantar la fixture bilingüe en puertos distintos.

```sh
# Base
node scripts/home-mobile/serve-qa.mjs --i18n-internal --port=4297
# Candidato
node scripts/home-mobile/serve-qa.mjs --i18n-internal --port=4298
# Desde el candidato, con Playwright disponible
node scripts/fitness-global/visual-refinement.mjs http://127.0.0.1:4297 http://127.0.0.1:4298 /tmp/calori-comparativas
```

Se puede recorrer el candidato con datos sintéticos desde la Mac. [Laboratorio claro](http://127.0.0.1:4298/qa?controls=0&theme=light) · [Laboratorio oscuro](http://127.0.0.1:4298/qa?controls=0&theme=dark)
