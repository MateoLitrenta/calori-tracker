# Comparación visual web

Las capturas usan la interfaz de Calori con una cuenta inventada, fecha de laboratorio fija (1 de diciembre de 2026) y registros en memoria. Los archivos de la izquierda corresponden a `main` en `ee164b785fa121a38b1ce0a8e51416b990fb3927`. Cada pareja conserva navegador, tema, idioma, tamaño y registros. Las cuatro imágenes de cada lámina se obtuvieron directamente en Chromium. La carga se retuvo con el estado `loading` del store sintético. Toda petición del navegador a otro origen se bloqueó.

| Pantalla y tema | Carga antes | Carga después | Pantallas antes | Pantallas después |
| --- | --- | --- | --- | --- |
| Escritorio 1440 × 900, español, claro | [Cuatro vistas](before/1440-es-light-skeletons.jpg) | [Cuatro vistas](after/1440-es-light-skeletons.jpg) | [Controles y scroll](before/1440-es-light-views.jpg) | [Controles y scroll](after/1440-es-light-views.jpg) |
| Escritorio 1440 × 900, español, oscuro | [Cuatro vistas](before/1440-es-dark-skeletons.jpg) | [Cuatro vistas](after/1440-es-dark-skeletons.jpg) | [Controles y scroll](before/1440-es-dark-views.jpg) | [Controles y scroll](after/1440-es-dark-views.jpg) |
| Ancho pequeño 320 × 680, inglés, claro | [Cuatro vistas](before/320-en-light-skeletons.jpg) | [Cuatro vistas](after/320-en-light-skeletons.jpg) | [Controles y scroll](before/320-en-light-views.jpg) | [Controles y scroll](after/320-en-light-views.jpg) |
| Ancho pequeño 320 × 680, inglés, oscuro | [Cuatro vistas](before/320-en-dark-skeletons.jpg) | [Cuatro vistas](after/320-en-dark-skeletons.jpg) | [Controles y scroll](before/320-en-dark-views.jpg) | [Controles y scroll](after/320-en-dark-views.jpg) |

## Final del desplazamiento en Datos

Con un único día de comidas, **Actividad** es la última tarjeta. Cuando hay al menos dos días de comidas en cada período, el último bloque del DOM es **Comparado con el período anterior**. Ambas tarjetas son de lectura. En ambos temas se comprobó por separado el último control interactivo, **Quitar selección del gráfico**. Al abrir el detalle, el botón recibió foco, superó la comprobación de visibilidad por coordenadas en ambos bordes y respondió a Enter.

Con la barra de desplazamiento de `.app-main` al máximo, se midió el espacio visible desde la tarjeta hasta el borde del área principal en escritorio o el inicio de la navegación en ancho pequeño. En escritorio el contenedor flex `.app-content` se encogía y sus tarjetas desbordaban su caja. El padding ya declarado en `.app-main` no aportaba separación visible. Las mediciones se muestran en píxeles CSS, redondeadas al entero más cercano. El detalle incluye posición final, ancho, tema, scroll máximo y ausencia de desbordamiento horizontal. [Mediciones de main](before/web.json) · [Mediciones del candidato](after/web.json)

| Ancho | Última tarjeta | Antes | Después |
| --- | --- | ---: | ---: |
| 1440 | Actividad | 0 | 23 |
| 1440 | Comparado con el período anterior | 1 | 25 |
| 320 | Actividad | 35 | 35 |
| 320 | Comparado con el período anterior | 36 | 36 |

## Selector de período y apariencia

En Chrome a 390 × 844, con WebGL2 disponible, mantener pulsada la selección activó el lienzo de la lente. Se repitió el recorrido con movimiento reducido, transparencia reducida, colores forzados y WebGL deshabilitado en un proceso independiente. En las cinco configuraciones se conservaron el foco visible, una sola entrada por Tab y la selección con flechas, Inicio y Fin. Mes siguió seleccionado al volver desde Perfil después de cambiar Apariencia. Los botones midieron 44 px de alto y al menos 104 px de ancho. En reposo el contraste del texto seleccionado fue 7,01:1 en oscuro y 8,47:1 en claro. Con colores forzados se midieron 9,10:1 y 8,73:1. [Resultados de interacción](selectors.json) · [Lente durante una pulsación](lens-press.png)

## Reproducción

Desde dos checkouts con las dependencias del proyecto instaladas, iniciar la misma fixture en puertos distintos. El directorio de trabajo del primer comando corresponde al SHA base y el del segundo al candidato. Para abrirla manualmente, visitar `/qa?controls=0&theme=light` o `/qa?controls=0&theme=dark` en el puerto elegido. Se puede alternar el idioma desde Perfil.

```sh
# Checkout base
node scripts/home-mobile/serve-qa.mjs --i18n-internal --port=4295

# Checkout candidato
node scripts/home-mobile/serve-qa.mjs --i18n-internal --port=4296
```

Ejecutar los siguientes comandos desde el candidato con Chrome instalado. `PLAYWRIGHT_MODULE` permite señalar la ruta absoluta al `index.mjs` de Playwright o Playwright Core cuando está instalado fuera del proyecto. Los scripts también admiten una instalación local de `playwright`.

```sh
node scripts/fitness-global/visual-foundation.mjs before http://127.0.0.1:4295 docs/evidence/visual-foundation
node scripts/fitness-global/visual-foundation.mjs after http://127.0.0.1:4296 docs/evidence/visual-foundation
node scripts/fitness-global/check-first-glass.mjs http://127.0.0.1:4296
```
