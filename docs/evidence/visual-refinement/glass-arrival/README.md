# PR #124 · Llegada de Liquid Glass

El candidato aprobado fue `89886a12b662ffeca800b3c242962c729587826e`, sobre la base `a47c15f40ba397706b35b3fe7c6bdece1f5943c7`. Los videos muestran Datos, navegación inferior y calendario superior con el mismo tamaño de viewport de 390 px y la misma cuenta sintética. Cada grabación recorre la ida y la vuelta en oscuro y claro en unos 17 segundos. [Antes](antes.webm) · [Después](despues.webm)

## Llegada y reposo

En la base, la barra ya crecía durante el trayecto. La apertura empezaba a caer con la distancia restante y la deformación geométrica se recortaba a valores positivos. Ese recorte eliminaba la compresión cuando el resorte pasaba por debajo del reposo. `BottomNav` delegaba el asentamiento en GlassLens al terminar el gesto.

Ambos controles mantienen la apertura hasta el umbral de proximidad original de GlassLens. El mismo resorte produce el apoyo y la recuperación de ancho y altura, con el rango geométrico acotado de la biblioteca. El brillo y la refracción se mantienen acotados durante la compresión. Cuando la posición, la velocidad y la deformación se asientan, el indicador CSS retoma la pintura naranja.

En Inicio, GlassLens lee el botón de fecha aceptado mediante `aria-pressed`. La capa óptica comparte el cargador y la pintura de reposo de la barra. La franja deja espacio vertical para la lente y conserva el desplazamiento horizontal. Los botones, números, estados de fecha y foco siguen en el DOM. Los botones y los manejadores de fecha existentes conservan la selección del día, los límites de fechas futuras y el cambio de semana.

## Medición y regresiones

- **Chromium 158 en la Mac.** En un salto a la opción contigua, la barra base mostraba 60 px de altura óptica al llegar sobre su reposo de 48 px. En el candidato, la barra y el calendario llegaron a 66 px, se comprimieron hasta 46 px y volvieron a 48 px. La referencia de Datos conservó 58 px sobre sus 44 px de reposo. La traza mide el contorno en el canvas y comprueba que el área visible conserva la altura. En ambos temas registró cero cuadros dobles, cero cuadros sin indicador y una sola posición para cada etiqueta medida. [Base](chromium-base.json) · [Candidato](chromium.json)
- **Pintura y selectores.** La pintura calculada del día en reposo coincide con la base. En los píxeles muestreados, la diferencia máxima por canal fue 1 en claro y 0 en oscuro. En el paso del último cuadro óptico al CSS, la diferencia máxima muestreada fue de 1 unidad por canal en la barra y 4 en el calendario. Actividad, Datos y Apariencia pasaron 12 combinaciones de tema, tamaño y control. [Continuidad de color](continuidad-color.json) · [Selectores](selectores-chromium.json)
- **Interacciones de la barra.** Los toques rápidos, el arrastre, la inversión, la cancelación, el regreso, el foco y las seis alternativas opacas conservaron la selección. [Traza de navegación](gestos-navegacion.json)

- **Safari para iOS.** En iPhone 17 Pro simulado con iOS 26.5, los gestos táctiles confirmaron los dos temas, el cambio de semana, Hoy, las fechas futuras deshabilitadas, la cancelación vertical del calendario y la inversión y cancelación de la barra. Se registraron 660 cuadros ópticos con un solo contorno. La automatización de Safari recalibró las coordenadas al desplazarse su barra del navegador. [Traza de Safari](safari-arrival.json)
- **Calori Lab instalado.** En el mismo modelo y runtime simulado, WKWebView dibujó 674 cuadros ópticos con un solo contorno. Los controles volvieron a su tamaño de reposo y mantuvieron los objetivos táctiles de 48 px y la reserva inferior de 56 px. Aumentar contraste del sistema activó la pintura opaca y conservó la selección. [Traza de WKWebView](wkwebview-arrival.json)

Pasaron 164 pruebas enfocadas, el build y el linter. El linter informó avisos preexistentes. El ensayo de ventas permanece desactivado.

En Chromium, el calendario pasó la selección rápida, el regreso, el teclado, la cancelación táctil, el cambio de semana y la sincronización con los registros sin escrituras. También se probó el desplazamiento horizontal con texto ampliado en un viewport de 320 px. Los modos de movimiento o transparencia reducidos, aumento de contraste, colores forzados, WebGL2 indisponible y módulo bloqueado mantuvieron los botones operativos. [Traza del calendario](calendario-chromium.json)

## Reproducción

Levantar el laboratorio sintético con `node scripts/home-mobile/serve-qa.mjs --i18n-internal --port=4303` desde la base y el mismo comando en el puerto 4298 desde el candidato. Las comprobaciones usan Playwright y Chrome. El video utiliza el grabador de Playwright.

```sh
node scripts/fitness-global/measure-glass-arrival.mjs base http://127.0.0.1:4303
node scripts/fitness-global/measure-glass-arrival.mjs candidate http://127.0.0.1:4298
node scripts/fitness-global/check-week-glass.mjs http://127.0.0.1:4298 http://127.0.0.1:4303
node scripts/fitness-global/record-glass-arrival.mjs antes http://127.0.0.1:4303 /tmp/calori-llegada
node scripts/fitness-global/record-glass-arrival.mjs despues http://127.0.0.1:4298 /tmp/calori-llegada
```

[Abrir el laboratorio sintético](http://127.0.0.1:4298/qa?controls=0&theme=dark)
