# Landing pública de Calori

La página abre con «Más que contar calorías. Entendé tu progreso.» y una composición de Inicio y Coach. La narrativa alterna texto editorial y pantallas de la app, con el naranja de Calori en las acciones principales y vidrio en los controles. Las capturas de producto se prepararon con datos sintéticos y variantes de tema y de pantalla. [Activos de producto](../../../public/landing/product/)

## Recorrido de revisión

- Revisá el mensaje principal y los accesos a registro e inicio de sesión. [Escritorio claro](01-hero-escritorio-claro.jpg) · [Escritorio oscuro](02-hero-escritorio-oscuro.jpg) · [Móvil claro](03-hero-movil-claro.jpg) · [Móvil oscuro](04-hero-movil-oscuro.jpg)
- Recorré registro por texto, foto y voz y la revisión de estimaciones. En Coach y Entrenamiento, las capturas muestran el contexto, las propuestas y el registro de actividad. [Registro](05-registro.jpg) · [Coach](06-coach.jpg) · [Entrenamiento](07-entrenamiento.jpg)
- Mirá el progreso y los logros de los objetivos. En Evolución, compará Inicio y Datos. Abrí una pregunta frecuente y seguí hasta «Empezá gratis». [Objetivos](08-objetivos.jpg) · [Evolución](09-evolucion.jpg) · [Preguntas frecuentes](10-preguntas.jpg) · [Video completo](recorrido.webm)
- Probá los accesos públicos `/register` y `/login`. [Registro de cuenta](11-registro-cuenta.jpg) · [Inicio de sesión](12-login.jpg)

## Método de validación

La revisión usa Chrome y WebKit en Claro y Oscuro a 320, 390, 768, 1024 y 1440 px. En móvil se comprueba la raíz tipográfica al 200 %. El recorrido de teclado incluye el salto al contenido, el menú móvil, el selector de tema, las preguntas frecuentes y las rutas. En los formularios, las respuestas de registro y sesión se simulan en el navegador del ensayo y el acceso autenticado usa `/app` con una cuenta sintética.

## Medición de rendimiento

Las 24 capturas WebP que usa la página suman 858.794 bytes en disco. La imagen social pesa 88.284 bytes. La galería de revisión contiene 12 JPG y un video de 22 segundos.

El protocolo usa `npm run build` y `npm run preview -- --host 127.0.0.1 --port 4197 --strictPort`. Cada corrida abre `/` en un contexto de Chrome nuevo, sin caché, sin scroll y con service workers bloqueados. Se registran `largest-contentful-paint`, `layout-shift` y `resource` con `PerformanceObserver` y Resource Timing. La muestra se toma 1,5 segundos después de cargar las fuentes y decodificar las imágenes visibles. CLS es la mayor suma de registros sin entrada reciente en una ventana de hasta cinco segundos, con un intervalo máximo de un segundo entre cambios.

- **Móvil.** 390 × 844 px, DPR 2, Claro. Latencia simulada de 150 ms, 1,6 Mb/s de bajada, 0,75 Mb/s de subida y CPU ×4.
- **Escritorio.** 1440 × 960 px, DPR 1, Oscuro. Red y CPU locales, sin limitación artificial.

Las mediciones representan una prueba local del build optimizado con los perfiles anteriores. La infraestructura de Preview y el tráfico real tienen otras condiciones de red y hardware.
