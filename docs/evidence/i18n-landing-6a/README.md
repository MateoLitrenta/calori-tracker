# Landing bilingüe · Etapa 6A

- [Inglés y Oscuro en escritorio](01-ingles-escritorio-oscuro.jpg)
- [Inglés y Claro en móvil](02-ingles-movil-claro.jpg)
- [Selector en español a 320 px](03-selector-320-espanol.jpg)

Las capturas de producto muestran la aplicación en español con datos sintéticos. Las equivalentes en inglés se generarán desde la aplicación al completar 6B. [Inventario de 6B](../../internacionalizacion-6b.md)

## Pruebas en navegador

Chrome y WebKit completaron 18 escenarios a 320, 390 y 1440 px en Claro y Oscuro. Se comprobó el idioma inicial con React en pausa, los enlaces nativos, el cambio por teclado con el hash y la posición de lectura conservados, la persistencia, las preferencias antiguas o inválidas y el almacenamiento bloqueado. También se comprobó la apertura de preguntas y del selector a 320 px con texto al 200 %. En las 12 comparaciones directas tras cargar las fuentes, la cabecera, el selector, el titular y la imagen conservaron sus dimensiones y posición al montar React.

## Rendimiento

La referencia recompila `f1cebdae9fd65b4b85f35d5b2a7de2c55d0a3603`. Cada versión repite tres cargas en frío con Chrome y Vite preview por loopback, caché deshabilitada y service workers bloqueados. Ambos perfiles usan el navegador en español. Móvil usa 390 × 844 a DPR 2, 150 ms de latencia, 1,6 Mb/s de bajada, 0,75 Mb/s de subida y CPU ×4. Escritorio usa 1440 × 960 a DPR 1 con red y CPU locales. El montaje registra la inserción de la landing interactiva dentro de `#root`. La transferencia suma el documento y los recursos recibidos al muestrear. [Protocolo anterior](../liquid-glass-landing-1-1/README.md#protocolo-de-rendimiento)

- **Móvil.** Las medianas de la base y del candidato fueron 1,944 → 1,972 s de LCP, 3,971 → 4,126 s de montaje y 397.758 → 406.245 B de transferencia. El LCP del candidato fue 3,752, 1,972 y 1,964 s. Los valores de CLS fueron 0,0645, 0 y 0. El desplazamiento de la primera corrida ocurrió antes del montaje de React.
- **Escritorio.** Las medianas fueron 0,312 → 0,256 s de LCP, 0,418 → 0,340 s de montaje y 386.740 → 395.227 B de transferencia. El CLS fue 0 en las tres corridas. La base tuvo CLS 0 en ambos perfiles.
- **Inglés.** Una corrida móvil adicional registró 1,868 s de LCP, CLS 0,0023 y 3,699 s de montaje. Sirve como comprobación del arranque y queda fuera de la comparación de medianas.

La imagen de Inicio fue el elemento LCP en todos los casos. El HTML pasó de 35,55 a 41,24 kB sin comprimir y de 5,86 a 8,60 kB con gzip. La transferencia del documento pasó de 6.131 a 8.842 B. Hay dos plantillas inertes, una por idioma. Se inserta la correspondiente al visitante y se ajustan sus recursos al tema antes de solicitar las imágenes. Los tiempos son de laboratorio.
