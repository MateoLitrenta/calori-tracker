# Acabado visual de Liquid Glass en el PR #124

Esta revisión histórica compara `c9b028f4bafb3a3f49aaf9d3914dd42bb2feaa24` con `4ae697188014e89671f5e43e08e36fa721121248`. El candidato aprobado incorpora el cambio posterior a GlassLens en la barra inferior y el calendario. [Comportamiento aprobado](../glass-arrival/README.md) Ambos recorridos usan los datos sintéticos de la misma fixture. Las grabaciones de Chromium muestran escritorio a 1000 px y viewport móvil a 390 px. Se grabaron a velocidad normal con movimiento habilitado. Cada toma dura unos 17 segundos. [Antes](antes.webm) · [Después](despues.webm)

## Causas comprobadas y correcciones

- **Selectores.** El desvanecimiento de 140 ms empezaba mientras el resorte de la lente seguía pintando. La traza de Chromium registró 26 cuadros claros y 28 oscuros con las dos capas visibles durante un cambio. En WKWebView también se midieron opacidades simultáneas en ambas capas. Ahora la pastilla CSS conserva la posición anterior hasta que el canvas confirma su primer dibujo. La lente retoma el mismo resorte al invertir el destino y converge al relleno y el borde naranjas antes de devolver la pintura al indicador sólido. Se aplica a Actividad, Datos y Apariencia. El candidato pasó 12 combinaciones de control, ancho y tema en Chromium sin cuadros dobles en la muestra. [Traza por control](selector-handoff.json)
- **Barra inferior.** WebGL2 dibujaba un canvas activo. El tinte del 88 % y el fondo naranja opaco debajo reducían la diferencia con el reposo. La capa óptica ahora usa un tinte del 34 %, más reflejo de borde y refracción, y reemplaza la pintura del indicador sólo cuando el canvas está listo. BottomNav sigue determinando el destino y el regreso al cancelar. La selección sólida sigue disponible con preferencias de accesibilidad o si el recurso falla.
- **Sidebar oscura.** La franja venía de `inset 0 -1px` con negro al 32 %. En un recorte a DPR 2, el píxel bajo el cuerpo naranja pasó de RGB `173,105,56` a `255,154,83` al desactivar sólo esa sombra. El acabado final conserva el destello superior y suaviza el borde oscuro. En reposo el indicador conserva el radio de 14 px y queda alineado con el botón de Perfil. [Comparativa a escala normal y ampliada](sidebar.webp)

La versión de origen sigue siendo Liquid Glass UI 3.1.5. La adaptación de la lente está registrada junto a la fuente fijada y la licencia MIT. [Integración de la biblioteca](../../../../src/vendor/liquid-glass/README.md)

## Dónde se comprobó

- **Chromium en la Mac.** Capturas de la sidebar, grabaciones, alternancia rápida de períodos, inversión, arrastre y cancelación. Teclado y color final con el motor disponible y con la alternativa opaca. En oscuro, la tinta sigue al botón bajo el centro del indicador y cambia con el progreso del fondo. Las muestras centrales conservaron un contraste mínimo de 4,69:1 al pulsar y 5,07:1 al cambiar a Coach. Ocho recorridos de la barra comprobaron cancelación, cambio de dirección, activación única y fallback. [Mediciones de navegación](navigation.json)
- **Safari en el iPhone 17 Pro simulado, iOS 26.5.** Navegación inferior y selección de Semana, Mes y Año en Actividad y Datos. Apariencia aplicó ambos temas. WebGL2 disponible, objetivos de al menos 44 px y cero errores de página observados. La base mostró ambas capas en claro y oscuro. En el candidato se observaron 103 cuadros con la lente activa en claro y 74 en oscuro y cero cuadros con ambas capas visibles. [Registro de Safari](safari.json)
- **Calori Lab instalado en iOS.** Comparación independiente en WKWebView con gestos de XCUITest. [Ensayo de la app instalada](ios.md)

## Reproducción del video

Iniciar `node scripts/home-mobile/serve-qa.mjs --i18n-internal --port=4301` en el checkout de la base y usar el puerto 4298 para el candidato. Con Playwright y su grabador disponibles, ejecutar el mismo guion para cada revisión.

```sh
node scripts/fitness-global/record-glass-polish.mjs antes http://127.0.0.1:4301 /tmp/calori-vidrios
node scripts/fitness-global/record-glass-polish.mjs despues http://127.0.0.1:4298 /tmp/calori-vidrios
```

El laboratorio sólo escucha en la Mac. [Abrir candidato con datos sintéticos](http://127.0.0.1:4298/qa?controls=0&theme=dark)
