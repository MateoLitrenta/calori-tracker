# Coach y landing bilingües · Etapa 6B.3

- [Landing en inglés, escritorio y Oscuro](landing-ingles-escritorio-oscuro.jpg)
- [Landing en inglés, móvil y Claro](landing-ingles-movil-claro.jpg)
- [Video del recorrido bilingüe](recorrido-bilingue.webm), WebM VP8 de 26 s a 1280 × 800 px y 1.664.817 B.

El video muestra el cambio de idioma en la landing, una consulta en español en Coach y el cambio a inglés desde Perfil con la conversación anterior visible. Después confirma una comida y acepta uno de dos objetivos, con el segundo todavía pendiente. Las respuestas y escrituras del video son sintéticas. La aplicación usa su flujo normal de confirmación dentro del laboratorio.

## Capturas comerciales

La landing mantiene las siete composiciones de Landing 1.1. Los recortes en inglés se tomaron de la aplicación con una cuenta sintética. La fecha de demostración es el 1 de diciembre de 2026. El conjunto reúne comidas y entrenamientos escritos en inglés, un balance de −350 kcal, una propuesta de caminata, dos metas independientes, un logro cerrado y un historial anual. El laboratorio responde a Coach y al estimador con datos controlados. [Composiciones aprobadas](../liquid-glass-landing-1-1/README.md)

Los 52 archivos en inglés ocupan 1.964.380 B. El mayor pesa 118.538 B. Cada recorte usa el mismo encuadre y dimensiones de su variante en español. Chrome captura a DPR 2 nativo en ventanas de 1280 × 800 y 390 × 852 CSS px. Se comprime el recorte de tamaño completo a WebP y se genera la versión 1× por reducción. Cada variante tiene Claro y Oscuro. [Archivos públicos en inglés](../../../public/landing/product/en/)

Para regenerar las escenas, iniciar `node scripts/home-mobile/serve-qa.mjs --global --i18n-internal --coach-3f --port=4214` y abrir `/qa?controls=0&theme=light` o `theme=dark` desde un contexto inglés. Usar Inicio con registros del día, Registro con la foto de demostración y su recibo, Coach con una caminata por revisar, Entrenamiento con tres actividades, la conversación con dos propuestas de objetivos, el logro más reciente de Perfil y la vista Año de Datos. Mantener el prefijo de escena y el sufijo `-light` o `-dark`. Añadir `@2x` a la variante de captura a resolución nativa. [Laboratorio](../../../scripts/home-mobile/serve-qa.mjs)

## Primera carga

El arranque selecciona el idioma, tema y tamaño antes de insertar una de las dos plantillas inertes. El `<picture>` del hero usa `source` para elegir el recorte. La precarga comparte los mismos descriptores de ancho y `sizes`. Este patrón evita que WebKit solicite la imagen de escritorio cuando React crea la etiqueta de imagen en móvil.

La comprobación retiene temporalmente el módulo `AppEntry` del build servido por loopback. Primero decodifica la captura de la plantilla inicial y registra `currentSrc`, tamaño y peticiones de producto. Después monta React, compara ambos estados y desplaza la página para decodificar las imágenes de las demás secciones. Se prueban preferencias automáticas y manuales, sistema Claro/Oscuro, tamaños de 320, 390, 640, 641, 768 y 1440 px y densidades 1× y 2×.

Chrome y WebKit completaron 12 escenarios cada uno. El `currentSrc` y las dimensiones del hero coincidieron antes y después del montaje. Cada escenario registró una sola petición del hero y los recursos de producto usaron el idioma y tema del escenario.

## Protocolo de rendimiento

La referencia recompila `765ca77ffaee61a805558544e486d44ff22a61b5`. La comparación usa tres cargas frías por build y perfil con Chrome, caché deshabilitada, service workers bloqueados y Vite preview en loopback. Ambos perfiles usan el navegador en inglés. Móvil usa 390 × 844 a DPR 2, latencia de 150 ms, 1,6 Mb/s de bajada, 0,75 Mb/s de subida y CPU ×4. Escritorio usa 1440 × 960 a DPR 1 y red y CPU locales. Se registra LCP y CLS con `PerformanceObserver`, y la transferencia con Resource Timing. El montaje mide cuándo aparece la landing dentro de `#root`. [Protocolo de Landing 1.1](../liquid-glass-landing-1-1/README.md#protocolo-de-rendimiento)

### Chrome

- **Móvil.** Las medianas pasan de 2,368 a 2,340 s de LCP, de 5,161 a 4,947 s de montaje y de 415.278 a 415.698 B de transferencia. Los LCP del candidato son 2,692, 2,064 y 2,340 s. El CLS mediano es 0, con una corrida de 0,0023.
- **Escritorio.** Las medianas pasan de 0,376 a 0,196 s de LCP, de 0,677 a 0,303 s de montaje y de 404.260 a 401.500 B de transferencia. El CLS es 0 en todas las corridas.

El elemento LCP fue el hero en las seis corridas del candidato. La versión móvil en inglés pesó 55.972 B y la de escritorio 48.702 B.

### WebKit

WebKit 26.0 repite los dos tamaños sin limitar la red ni la CPU. Alterna base y candidato en tres contextos nuevos por perfil. Su API no expone `layout-shift`, por lo que el CLS se mide en Chrome.

- **Móvil.** Las medianas de LCP son 0,305 s en ambos builds. El montaje pasa de 0,620 a 0,839 s y la transferencia de 469.142 a 380.148 B. La traza de referencia incluye 50.162 B de la captura de escritorio que WebKit solicitaba además de la móvil.
- **Escritorio.** Las medianas pasan de 0,338 a 0,294 s de LCP, de 0,665 a 0,621 s de montaje y de 389.384 a 389.190 B de transferencia.
