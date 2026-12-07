# PR #124 · Material de la fecha y lente en navegación

Esta revisión compara `4ae697188014e89671f5e43e08e36fa721121248` con `a47c15f40ba397706b35b3fe7c6bdece1f5943c7`. La revisión aprobada completó el asentamiento de la barra e incorporó la lente al calendario de Inicio. [Comportamiento aprobado](../glass-arrival/README.md) Las comparativas usan la misma cuenta sintética, el mismo día de Inicio y los mismos tamaños en ambas versiones. La fixture muestra «MAR 1» y permite cambiar el día para comprobar el material de referencia. La grabación usa dos vistas de 390 px y reproduce pulsación, arrastre con inversión y reposo a velocidad normal en diez segundos. [Oscuro](material-dark.png) · [Claro](material-light.png) · [Video](lentes-a-velocidad-normal.webm)

## Pintura de reposo

La sidebar y el menú móvil oscuros reutilizan el degradado naranja al 96–78 %, el reflejo superior de 7 px y el borde translúcido de la fecha seleccionada. Cada control conserva su radio y una sola línea exterior. En Chromium, el parche central de la fecha midió RGB `221,137,76`. En la sidebar fue `215,134,74` y en el menú móvil `220,136,76`, sobre sus respectivos fondos. El mínimo de contraste muestreado en la zona inferior y central de ambos indicadores oscuros fue 5,80:1 con su texto oscuro. La fecha y el naranja claro conservaron la pintura y las muestras antes/después. [Muestras y estilos calculados](material.json)

## Movimiento y selección

`BottomNav` conserva la captura del puntero, el cálculo del destino y la activación de cada botón. `CaloriNavGlass` usa el modo visual de `GlassLens` para dibujar el resorte, la deformación y la refracción. La selección conserva `aria-current="page"`. El indicador CSS mantiene su posición hasta el primer cuadro de la lente y recupera el contorno al asentarse al destino confirmado, también al cancelar. Los botones mantienen visibles los iconos, las etiquetas y el foco encima del canvas.

La navegación conserva una superficie de selección opaca con movimiento o transparencia reducidos, contraste aumentado, colores forzados o cuando el motor óptico carece de soporte. Las comprobaciones de Chromium incluyeron el módulo bloqueado y WebGL2 indisponible.

## Entornos y pruebas

- **Chromium 158 en la Mac.** En claro y oscuro se verificaron pulsaciones normales y rápidas, inversión, arrastre retomado durante el asentamiento, cancelación, regreso y foco de teclado. El canvas dibujó 989 cuadros muestreados, con cero cuadros dobles o vacíos. La lente se desplazó 282 px y varió 12 px de ancho. Cada cambio quedó registrado una vez en el estado de la pantalla, con un `aria-current` y objetivos táctiles de 48 px. Seis alternativas de accesibilidad y soporte conservaron la selección. En oscuro, el cuadro final de la lente difirió de la pintura CSS en hasta 3 unidades por canal RGB en tres puntos interiores. [Traza de la barra](chromium.json)
- **Selectores aprobados.** Actividad, Datos y Apariencia conservaron su respuesta en 12 combinaciones de tema, tamaño y control en Chromium. Pasaron la alternancia, el arrastre, la cancelación y el teclado, con cero cuadros dobles entre 1719 muestras. [Traza de selectores](selectores-chromium.json)

- **Safari en iPhone 17 Pro simulado con iOS 26.5.** En los dos temas se comprobaron las cuatro secciones, los toques sucesivos, el arrastre con inversión, la cancelación al soltar fuera y el retorno a la selección anterior. Se observaron 369 cuadros con lente en claro y 372 en oscuro, con un solo contorno. Los intervalos de la secuencia de toques de XCUITest fueron de 465–517 ms. Pasaron los controles de Actividad, Datos y Apariencia en ambos temas. [Traza de Safari](safari.json) · [Captura en oscuro](safari-oscuro.png)
- **Calori Lab instalado en el simulador.** El bundle web del candidato se ejecutó dentro de WKWebView, con una cuenta de Supabase local. Pasaron el arrastre con inversión, la cancelación, el retorno, los toques sucesivos, la selección de Actividad y Datos y el cambio de Apariencia. En los dos temas se observaron 1049 cuadros con lente activa y cero contornos dobles. Los botones midieron 48 px en alto y quedaron 56 px debajo en el marco medido. Aumentar contraste del sistema activó la selección sólida. Las capturas muestran la fecha del lunes 7 comparada con la selección inferior. [Capturas de Calori Lab](wkwebview-material.webp) · [Traza y muestras](wkwebview.json)

Pasaron 164 pruebas enfocadas de navegación, fecha, gráficos, entrada y geometría de Coach. El build y el linter terminaron correctamente con avisos preexistentes. El cambio se limita a la navegación y a compartir la definición de pintura de la fecha. Las ventas siguen desactivadas.

## Reproducir

Iniciar `node scripts/home-mobile/serve-qa.mjs --i18n-internal --port=4302` desde la base y el mismo comando con el puerto 4298 desde el candidato. Los scripts usan Playwright con Chrome instalado. El video necesita el grabador de Playwright.

```sh
node scripts/fitness-global/check-nav-lens.mjs http://127.0.0.1:4298
node scripts/fitness-global/check-glass-handoff.mjs http://127.0.0.1:4298 chrome
node scripts/fitness-global/capture-nav-finish.mjs http://127.0.0.1:4302 http://127.0.0.1:4298 /tmp/calori-nav
```

[Abrir el laboratorio sintético](http://127.0.0.1:4298/qa?controls=0&theme=dark)
