# Planes en la landing

| Captura del catálogo de referencia | Entorno |
| --- | --- |
| [Planes en escritorio](landing-es-claro-escritorio.jpg) | Chromium de escritorio, español, claro, 1440 px |
| [Planes en móvil](landing-en-oscuro-movil.jpg) | Playwright WebKit, inglés, oscuro, 390 px |

Aprobaron 28 combinaciones. La variante de revisión mostró las cuatro tarifas mensuales y anuales junto con el aviso de Sandbox. La compilación local que simula Production omitió los importes al forzar la bandera. En ambas se comprobó la navegación con teclado y el foco al llegar a Planes, los valores de cuota y los períodos de Coach contra la propuesta SQL en PGlite. No hubo desborde horizontal ni peticiones de pago o hacia proveedores.

## Reproducción

Ejecutar desde el checkout de la etapa 3, con las dependencias del repositorio instaladas. La verificación abre navegadores locales y utiliza PGlite para leer el catálogo del laboratorio. Las peticiones fuera de cada origen de loopback y las peticiones a la API están bloqueadas.

Construir los dos casos en directorios temporales. El segundo fuerza la opción local dentro de una compilación que simula el ambiente Production.

```sh
VITE_CALORI_COMMERCIAL_REFERENCE=true npm exec -- vite build --outDir /tmp/calori-subscriptions-landing/reference
VERCEL=1 VERCEL_ENV=production VITE_CALORI_COMMERCIAL_REFERENCE=true \
  npm exec -- vite build --outDir /tmp/calori-subscriptions-landing/production-guard
```

Servir las dos compilaciones en terminales separadas.

```sh
npm exec -- vite preview --host 127.0.0.1 --port 4336 --strictPort --outDir /tmp/calori-subscriptions-landing/reference
npm exec -- vite preview --host 127.0.0.1 --port 4337 --strictPort --outDir /tmp/calori-subscriptions-landing/production-guard
```

Ejecutar la matriz y generar las dos capturas.

```sh
PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs \
CALORI_LANDING_REFERENCE_ORIGIN=http://127.0.0.1:4336 \
CALORI_LANDING_DEFAULT_ORIGIN=http://127.0.0.1:4337 \
CALORI_LANDING_EVIDENCE=/tmp/calori-subscriptions-landing/evidence \
node scripts/staging/check-subscriptions-landing.mjs --require-startup
```

La primera variante cruza 320, 390 y 1440 píxeles con español e inglés, tema claro y oscuro, y Chromium y WebKit. La segunda comprueba dos tamaños por navegador y valida que los importes estén ausentes del HTML inicial y de las tarjetas renderizadas. Cada caso verifica los límites y ventanas contra el catálogo, acceso desde el enlace de navegación mediante teclado, foco después de llegar al ancla, overflow horizontal y ausencia de checkout y peticiones a proveedores. Las capturas muestran la sección de planes en Chromium de escritorio en español y claro, y WebKit móvil en inglés y oscuro.
