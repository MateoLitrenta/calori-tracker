# Landing 1.1

La revisión continúa el PR #118 a partir de `47e33fc74bdac7c3239728298a685f6971d41a9d`. Las pantallas muestran datos sintéticos de la aplicación. Los WebP de alta densidad se capturaron a DPR 2. Las variantes de menor resolución se redujeron desde esa fuente. [PR #118](https://github.com/MateoLitrenta/calori-tracker/pull/118)

## Comparativas y recorrido

- **Hero.** Mirá el encuadre de Inicio y Coach, el mensaje y «Cómo funciona». [Escritorio antes](../liquid-glass-landing/02-hero-escritorio-oscuro.jpg) · [Escritorio después](01-hero-escritorio-oscuro.jpg) · [Móvil antes](../liquid-glass-landing/03-hero-movil-claro.jpg) · [Móvil después](02-hero-movil-claro.jpg)
- **Registro y Coach.** Seguí el plato, la estimación y la confirmación. Leé la propuesta del Coach dentro de su conversación. [Registro antes](../liquid-glass-landing/05-registro.jpg) · [Registro después](03-registro.jpg) · [Coach antes](../liquid-glass-landing/06-coach.jpg) · [Coach después](04-coach.jpg)
- **Entrenamiento y objetivos.** Contrastá la actividad, las propuestas independientes y el resultado de un objetivo cumplido. [Entrenamiento antes](../liquid-glass-landing/07-entrenamiento.jpg) · [Entrenamiento después](05-entrenamiento.jpg) · [Objetivos antes](../liquid-glass-landing/08-objetivos.jpg) · [Objetivos después](06-objetivos.jpg) · [Objetivos en móvil](07-objetivos-movil.jpg)
- **Evolución y navegación.** Revisá el gráfico a su tamaño de lectura y el encuadre de cada enlace en el video de 18 segundos. [Evolución antes](../liquid-glass-landing/09-evolucion.jpg) · [Evolución después](08-evolucion.jpg) · [Video de navegación](recorrido.webm)

## Llegada de las secciones

Chrome y WebKit probaron los seis enlaces en móvil de 390 px con movimiento reducido y escritorio de 1440 px con desplazamiento suave. La mayor diferencia medida fue de 0,9 px respecto de la posición indicada para el título o el centro del contenido. Los encabezados quedaron visibles por debajo del menú persistente, el enlace anunció la sección activa y el foco llegó a su contenido. Atrás, Adelante y abrir un enlace con ancla tras recargar conservaron el encuadre.

En ambas pantallas, Registro y Evolución alinearon su título. Entrenamiento y Preguntas quedaron centradas. Coach y Objetivos se centraron en escritorio y alinearon el título en móvil, según la altura que ocupó su contenido.

## Compatibilidad y nitidez

Chrome y WebKit completaron 20 combinaciones de tema Claro y Oscuro y anchos de 320, 390, 768, 1024 y 1440 px. Se verificó el ancho de la página, la carga de imágenes, los accesos a registro e inicio de sesión, el menú móvil, el selector de tema, las preguntas frecuentes, el tamaño de texto al 200 % en móvil y muestras de contraste. El flujo autenticado usó respuestas sintéticas y verificó `/app`. Chrome recorrió el enlace de salto con el tabulador. En WebKit automatizado se dirigió el foco a ese enlace y se verificaron el foco visible y la activación por teclado.

Ambos motores eligieron imágenes de al menos 2 píxeles físicos por píxel CSS en todos los recortes visibles en las muestras DPR 2 de 390 y 1440 px. Inicio usó 780 px para un ancho visible de 336 px en móvil y 1984 px para 833 px en escritorio. Las 52 variantes WebP suman 2,05 MB en disco. Cada vista carga los tamaños y el tema que le corresponden y difiere los recortes fuera del primer pantallazo.

## Protocolo de rendimiento

Se usa Vite preview para servir cada build por loopback y Chrome con contextos nuevos, caché deshabilitada y service workers bloqueados. Se conservan los perfiles de Landing 1.0. Móvil en Claro de 390 × 844 a DPR 2 con 150 ms de latencia, 1,6 Mb/s de bajada, 0,75 Mb/s de subida y CPU ×4. Escritorio en Oscuro de 1440 × 960 a DPR 1 con red y CPU locales. [Ensayo de Landing 1.0](../liquid-glass-landing/README.md#medición-de-rendimiento)

Cada perfil repite tres veces. LCP, CLS y las marcas de red se toman con PerformanceObserver y Resource Timing. La primera inserción del contenido se registra al insertar `.landing-page` y el montaje interactivo al insertarla dentro de `#root`. Las duraciones de script, estilo y layout son del contador de CPU de Chrome hasta la toma, 1,5 segundos después de fuentes e imágenes visibles. Los intervalos pueden solaparse. Las mediciones comparativas de laboratorio se adjuntan al PR. [PR #118](https://github.com/MateoLitrenta/calori-tracker/pull/118)
