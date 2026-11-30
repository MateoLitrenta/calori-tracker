# Controles de Inicio y cierre de sesión · Comparación visual

La referencia es `0de2f5f677417a01a3df286f7549a15f9262b400`. Ambas versiones usan la misma cuenta ficticia, la fecha local del lunes 30 de noviembre y los controles de la aplicación. Se tomaron capturas en Chrome a 375 × 812 y 1440 × 900, en Claro y Oscuro. Los recortes PNG guardan dos píxeles por píxel CSS e incluyen el espacio exterior del control para poder examinar su borde y su sombra. Las imágenes de página conservan la escala del viewport.

## Oscuro

| Estado | Antes | Después |
| --- | --- | --- |
| Día seleccionado, lunes 30 en móvil | [Día](antes/375-dark-lun-30.png) | [Día](despues/375-dark-lun-30.png) |
| Lunes 30 con puntero en escritorio | [Hover](antes/1440-dark-lun-30-hover.png) · [Presión](antes/1440-dark-lun-30-pulsado.png) | [Hover](despues/1440-dark-lun-30-hover.png) · [Presión](despues/1440-dark-lun-30-pulsado.png) |
| Selector, Mes activo en móvil | [Reposo](antes/375-dark-periodos.png) | [Reposo](despues/375-dark-periodos.png) |
| Puntero sobre Año, Mes sigue activo | [Hover](antes/1440-dark-periodos-hover.png) | [Hover](despues/1440-dark-periodos-hover.png) |
| Año pulsado, antes de soltar | [Presión](antes/1440-dark-periodos-pulsado.png) | [Presión](despues/1440-dark-periodos-pulsado.png) |
| Tema de la barra lateral | [Control](antes/1440-dark-tema.png) · [Opciones](antes/1440-dark-menu-tema.png) | [Control](despues/1440-dark-tema.png) · [Opciones](despues/1440-dark-menu-tema.png) |
| Tema en Perfil móvil | [Control](antes/375-dark-tema-perfil.png) | [Control](despues/375-dark-tema-perfil.png) |
| Cerrar sesión en la barra lateral | [Reposo](antes/1440-dark-salida.png) · [Hover](antes/1440-dark-salida-hover.png) · [Presión](antes/1440-dark-salida-pulsado.png) · [Foco](antes/1440-dark-salida-foco.png) | [Reposo](despues/1440-dark-salida.png) · [Hover](despues/1440-dark-salida-hover.png) · [Presión](despues/1440-dark-salida-pulsado.png) · [Foco](despues/1440-dark-salida-foco.png) |
| Resultado del primer clic en la barra lateral | [Portada pública](antes/1440-dark-tras-pulsar-salida.jpg) | [Confirmación](despues/1440-dark-tras-pulsar-salida.jpg) |
| Resultado del primer toque en Perfil móvil | [Diálogo de Perfil](antes/375-dark-tras-pulsar-salida.jpg) | [Confirmación compartida](despues/375-dark-tras-pulsar-salida.jpg) |

## Claro

| Estado | Antes | Después |
| --- | --- | --- |
| Lunes 30 en escritorio | [Día](antes/1440-light-lun-30.png) | [Día](despues/1440-light-lun-30.png) |
| Selector en escritorio | [Reposo](antes/1440-light-periodos.png) · [Hover](antes/1440-light-periodos-hover.png) | [Reposo](despues/1440-light-periodos.png) · [Hover](despues/1440-light-periodos-hover.png) |
| Tema lateral | [Opciones](antes/1440-light-menu-tema.png) · [Presión](antes/1440-light-tema-pulsado.png) | [Opciones](despues/1440-light-menu-tema.png) · [Presión](despues/1440-light-tema-pulsado.png) |
| Cerrar sesión en escritorio | [Foco](antes/1440-light-salida-foco.png) · [Primera pulsación](antes/1440-light-tras-pulsar-salida.jpg) | [Foco](despues/1440-light-salida-foco.png) · [Primera pulsación](despues/1440-light-tras-pulsar-salida.jpg) |
| Cerrar sesión en móvil | [Primera pulsación](antes/375-light-tras-pulsar-salida.jpg) | [Primera pulsación](despues/375-light-tras-pulsar-salida.jpg) |

Las carpetas contienen las vistas de los dos tamaños y ambos temas. Las capturas de hover y presión con puntero corresponden al escritorio. En móvil se usaron eventos de toque. [Todas las referencias](antes) · [Todas las vistas del candidato](despues)

Los cuatro recortes del selector de tema y del disparador de cierre en Perfil móvil coincidieron byte a byte en Claro y Oscuro. El recorte del día móvil mantuvo 448 × 144 píxeles de imagen en ambas versiones y el del selector de períodos de escritorio, 492 × 156.

Al ampliar el lunes seleccionado en Oscuro se ve un cambio concreto en el borde inferior. La referencia muestra dos líneas que compiten con el número; en el candidato, el gradiente suaviza el remate y la cifra conserva su apoyo sobre el naranja. En el selector, el puntero sobre Año ahora aclara el carril y Mes sigue siendo la única selección naranja. La diferencia entre reposo y hover es deliberadamente discreta. El cierre lateral gana un contorno perceptible y mantiene el rojo del icono reservado a la acción de sesión. Al abrir Tema, las tres opciones quedan dentro del marco del lateral, incluida la esquina inferior de Sistema que la referencia recortaba.

## Interacciones

Pasaron cuatro recorridos de referencia en Chrome y ocho del candidato, cuatro en Chrome y cuatro en WebKit. Cada motor recorrió escritorio y móvil, en Claro y Oscuro. Se verificaron acciones por toque en móvil y por puntero en escritorio, foco, Escape, reintento y la ruta final. Los contadores de escrituras de registros, IA y destinos externos quedaron en cero.

Los videos recorren la selección del día y del período, el cambio de tema y la apertura del diálogo de salida. Se cancela con el botón y con Escape. El primer intento confirmado simula un fallo del servicio. Al reintentar, la sesión queda activa mientras el servicio espera y la aplicación muestra la portada cuando el servicio comunica el cierre. El recorrido de móvil usa el acceso de Perfil y el de escritorio, la barra lateral. [Video móvil](despues/375-interacciones.webm) · [Video de escritorio](despues/1440-interacciones.webm)

El archivo móvil dura 10,24 s y el de escritorio 15,48 s, ambos en VP8 a 25 fps. En diez fotogramas decodificados por video se verificaron el arranque en LUN 30, la confirmación y la portada final. El codificador de Playwright guarda 374 columnas del viewport impar de 375 px; los recortes PNG conservan la resolución de captura completa.

La prueba contrasta el número de solicitudes con la sesión y la ruta. Al abrir o cancelar son cero solicitudes y la ruta sigue en `/app`. Tras el fallo hay una y el usuario sigue autenticado. Mientras se procesa el reintento hay dos en total, las acciones quedan deshabilitadas y Escape conserva el diálogo. Al resolver el reintento aparece `/`. El foco inicial está en **Cancelar** y vuelve al disparador al salir del diálogo. [Error en móvil](despues/375-dark-fallo-y-reintento.jpg) · [Reintento en curso, escritorio](despues/1440-light-procesando.jpg)

## Reproducción

Iniciar cada servidor en una terminal desde la raíz del repositorio. La referencia carga el árbol archivado del commit revisado. Ambas versiones usan las fronteras de servicios sintéticas y bloquean los destinos externos.

```sh
node scripts/home-mobile/serve-qa.mjs --history-data --liquid-glass --glass-home-2e-v5=before --port=5193
node scripts/home-mobile/serve-qa.mjs --history-data --liquid-glass --glass-home-2e-v5=after --port=5194
```

Ejecutar los recorridos secuencialmente. La pasada de video se dedica a las interacciones y conserva las capturas de la pasada anterior. El runner detecta y retira una marca temporal de pregrabación, para que el video comience en el lunes seleccionado independientemente del tiempo de carga local. `PLAYWRIGHT_BROWSERS_PATH` puede apuntar al directorio que contiene WebKit y FFmpeg. Para recortar se usa el ejecutable `ffmpeg` del PATH o la ruta indicada en `QA_FFMPEG`.

```sh
node scripts/fitness-global/liquid-glass-home-2e-v5-visual.mjs --before
node scripts/fitness-global/liquid-glass-home-2e-v5-visual.mjs
node scripts/fitness-global/liquid-glass-home-2e-v5-visual.mjs --video
node scripts/fitness-global/liquid-glass-home-2e-v5-visual.mjs --webkit
```

## Límites

Las pruebas de navegador ejecutan la interfaz, el diálogo nativo y el enrutador del producto. La identidad, el fallo del servicio y el momento de completar el cierre son sintéticos. La apariencia en una pantalla OLED, el lector de pantalla, las barras dinámicas y la sensación táctil de Safari quedan para revisión en un iPhone físico.
