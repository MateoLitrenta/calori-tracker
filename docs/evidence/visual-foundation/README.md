# Primera entrega visual de Calori

Comparación con `ee164b785fa121a38b1ce0a8e51416b990fb3927`, usando las mismas cuentas, comidas e historial sintéticos en ambos temas. El laboratorio ejecuta las vistas de Calori con autenticación y servicios simulados en loopback. [Láminas web de Inicio, Coach, Datos y Perfil](web.md) · [Guía del selector y licencia](../../../src/vendor/liquid-glass/README.md)

## Hallazgo al terminar el scroll de Datos

En escritorio la cuadrícula desbordaba al hijo flex `.app-content`. El scroll alcanzaba la última tarjeta pero no recuperaba los 24 px de padding de `.app-main`. Se impidió la contracción del hijo sólo en Datos. La última tarjeta es **Actividad** con datos escasos y **Comparación** cuando hay suficientes días con comidas en los dos períodos. Ambas son de lectura. El último control interactivo pertenece al gráfico y se comprobó su foco con el detalle abierto. [Medidas de la base](before/web.json) · [Medidas del candidato](after/web.json)

En Safari y Chromium móviles también intervenía la altura de la ventana. Con las barras del navegador visibles, el marco basado en `100vh` excedía el área visible y desplazaba la última tarjeta por debajo de la navegación fija. La vista web de Datos ahora usa `100dvh`. El contenedor nativo de 8A sigue reservando su propia fila de navegación. La tabla mide el espacio visible desde el borde inferior de la tarjeta hasta el límite de lectura, en píxeles CSS. Un valor negativo representa superposición.

| Entorno y última tarjeta | Antes | Después |
| --- | ---: | ---: |
| Chrome de escritorio, 1440 × 900, Actividad | −0,09 | 22,91 |
| Chrome de escritorio, 1440 × 900, Comparación | 0,75 | 24,76 |
| Safari del iPhone 17 Pro simulado, Mes, Actividad | −4 | 36 |
| Chromium del Pixel 8 emulado, Mes, Actividad | −76 | 36 |

## Comparativas en los dispositivos de laboratorio

Cada lámina muestra Datos, el final del scroll y Apariencia, con la base arriba y el candidato abajo. En ambos navegadores se seleccionó Mes, se comprobó el tema activo y se midieron controles de 44 px de alto. Las capturas corresponden a Safari de iOS 26.5 y Chromium de Android 16 con sus barras visibles. [Mediciones por tema](devices/measurements.json)

| Dispositivo | Claro | Oscuro |
| --- | --- | --- |
| iPhone 17 Pro | [Comparativa en Safari](devices/ios-light.webp) | [Comparativa en Safari](devices/ios-dark.webp) |
| Pixel 8 | [Comparativa en Chromium](devices/android-light.webp) | [Comparativa en Chromium](devices/android-dark.webp) |

## Selector, navegación y carga

- La lente de Liquid Glass UI 3.1.5 se observó en movimiento durante el cambio de opción. Las dos pantallas conservaron el valor y el foco con flechas, Inicio, Fin y Tab. También se probó con WebGL2 denegado, descarga de la lente interrumpida, movimiento reducido, transparencia reducida y colores forzados. La compilación web separó el motor en un recurso diferido de 35,66 kB gzip. [Resultado de seis configuraciones](optics.json) · [Prueba reproducible](../../../scripts/fitness-global/check-first-glass.mjs)
- En escritorio, el campo de Coach ocupó la misma coordenada vertical durante la carga y la bienvenida a 1440 × 900. Después de iniciar la conversación bajó de 649 a 811 px. A 375 × 812 conservó 7 px al pie. Los recorridos comprobaron además borrador, selección de texto y posición de lectura. [Recorrido del compositor](../../../scripts/fitness-global/coach-3e-opening.mjs)
- Se verificaron los skeletons en español e inglés. En Inicio, la fecha, las acciones, los hábitos y los registros respetaron el orden y los anchos de la vista lista. A 320 px los botones en español ocuparon 61 px de alto en ambos estados. El saldo disponible puede ocupar una línea adicional. [Capturas de carga por pantalla y tema](web.md)

En las dos cuentas sintéticas, la base y el candidato devolvieron los mismos resultados visibles de Datos para Semana, Mes y Año. A 320 px con texto al 200 %, Semana conservó una sola línea y el selector respetó el ancho disponible. Pasaron 115 regresiones enfocadas, incluida la que exige que las reglas móviles queden fuera de la hoja de escritorio. El lint terminó sin errores y señaló siete advertencias de React en el módulo externo `glass-layer.tsx`, que se conserva idéntico al original. [Resultados por cuenta y período](numerical-parity.json)

## Revisar en la Mac

Desde el checkout de la rama con las dependencias instaladas, este comando inicia el laboratorio.

```sh
node scripts/home-mobile/serve-qa.mjs --i18n-internal --port=4296
```

Abrir el laboratorio, recorrer las cuatro pestañas y cambiar el tema en Perfil. El servicio escucha en la Mac y usa identidades sintéticas. [Abrir en claro](http://127.0.0.1:4296/qa?controls=0&theme=light) · [Abrir en oscuro](http://127.0.0.1:4296/qa?controls=0&theme=dark)
