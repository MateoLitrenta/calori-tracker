# Planes en la landing

| Captura | Entorno |
| --- | --- |
| [Precios mensuales](landing-es-claro-escritorio.jpg) | Chromium, escritorio, español, claro, 1440 px |
| [Precios anuales](landing-en-oscuro-movil.jpg) | Playwright WebKit, móvil, inglés, oscuro, 390 px |

Pasaron 24 combinaciones en Chromium y WebKit, con tamaños de 320, 390 y 1440 px, español e inglés y temas claro y oscuro. Se comprobó el selector por teclado, los cuatro importes, la equivalencia mensual, el aviso de pago anticipado, el ahorro aproximado de 40 % y las cuotas de cada plan contra PostgreSQL en PGlite. La landing no hizo peticiones de compra o a los proveedores. El HTML de inicio mostró los importes mensuales mientras cargaba la interfaz.

## Reproducción

Instalá las dependencias del repositorio y ejecutá el build. Dejá Preview local en ejecución.

~~~sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4336 --strictPort
~~~

En otra terminal, ejecutá la matriz con Playwright. El ejecutor bloquea las peticiones fuera de loopback y de la API.

~~~sh
PLAYWRIGHT_MODULE=/ruta/local/playwright/index.mjs \
CALORI_LANDING_ORIGIN=http://127.0.0.1:4336 \
CALORI_LANDING_EVIDENCE=/tmp/calori-precios-landing \
node scripts/staging/check-subscriptions-landing.mjs --require-startup
~~~
