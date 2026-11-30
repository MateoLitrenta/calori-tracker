# Inicio 2E.5 · Controles y cierre de sesión

El punto de comparación es el commit `0de2f5f677417a01a3df286f7549a15f9262b400` de este mismo PR. Para reproducir **LUN 30**, la galería usa el lunes 30 de noviembre de 2026 en Buenos Aires y la misma cuenta sintética en ambas versiones. [Ampliaciones y grabaciones de móvil y escritorio](visual.md)

| Control | Hallazgo en 2E.4 | Corrección y verificación |
| --- | --- | --- |
| Día del calendario superior | En Oscuro, el relleno naranja era opaco y al borde se le superponían dos sombras interiores. La inferior, negra al 32 %, se leía como una segunda línea. La franja desplazable tiene 0 px de margen vertical para una sombra exterior. | El día comparte con el selector un cuerpo de ámbar translúcido y un reflejo corto arriba a la izquierda. Tiene un solo contorno. Se conservaron 46,14 × 48 px en móvil de 375 y 87,52 × 52 px en escritorio de 1440. |
| Semana / Mes / Año | El indicador sumaba dos biseles y sombra de contacto. El fondo oscuro que aparecía al pasar sobre Año era una regla de hover que pintaba la superficie opaca `#1a211f`. | La selección lleva el mismo material que la fecha y una sombra de contacto que cabe dentro del carril. En los segmentos inactivos se ve el fondo a través de una tinta neutra del 8 % al pasar el puntero y del 14 % al pulsar. El indicador mantiene su transición. |
| Tema visual | El disparador del lateral era un cuadrado con borde uniforme. El panel de opciones no diferenciaba el material del lateral. | El disparador conserva su área táctil y los iconos existentes. El borde y la luz se toman de la navegación. Las opciones se abren por encima, con fondo estable, foco interior y una marca junto a la preferencia activa. Perfil conserva su selector directo de tres opciones. Ambos controles usan el mismo proveedor de apariencia y conservan la preferencia Sistema. |
| Cerrar sesión | En la barra lateral el texto rojo era la principal señal interactiva y el primer clic ejecutaba la salida. Perfil ya abría un diálogo propio. Onboarding y recuperación de perfil también permitían la salida inmediata. | En el lateral el icono identifica la acción, mientras el texto y el fondo son secundarios. Los cuatro accesos comparten la confirmación nativa extraída del diálogo de descarte de Inicio 2D. |

## Cómo se confirma la salida

Al abrir la confirmación, **Cancelar** recibe el foco. Cancelar o pulsar Escape mantiene la cuenta y devuelve el foco al botón original. Al confirmar, se invoca el cierre de sesión existente una vez y se deshabilitan ambas acciones mientras responde. El error se anuncia dentro del diálogo y el foco vuelve a **Cerrar sesión** para el reintento. En Perfil se conserva el aviso específico de borradores si hay cambios sin guardar. El observador de autenticación y el enrutador conservan el control sobre la expiración y la salida de la cuenta.

## Criterio visual

En la ampliación de Oscuro se puede seguir el borde inferior de LUN 30 sin ver un segundo trazo. La diferencia es discreta al tamaño de uso. Añadir una sombra exterior al día la recortaría junto al borde del calendario. En el selector sí hay espacio para una sombra corta. En ambos temas, el signo y el fondo de balance siguen perteneciendo a los días de Tu actividad. El botón de salida queda por debajo del destino activo en la jerarquía del lateral. La confirmación y su error se leen sobre una superficie sólida.

## Verificaciones reproducibles

| Recorrido | Cobertura |
| --- | --- |
| Calendarios y disposición | 84/84 configuraciones en Chrome 158 y 84/84 en WebKit 26. Se combinaron 320, 375, 390, 430, 768, 1024 y 1440 px con Claro/Oscuro, Semana/Mes/Año y texto al 100/200 %. Sin desborde horizontal. Pasaron las comprobaciones de teclado, movimiento reducido, navegación entre fechas y separación entre consulta y edición. |
| Lectura | En las muestras de Tu actividad, el texto alcanzó un mínimo de 5,56:1 en Chrome y 5,62:1 en WebKit. Los iconos alcanzaron al menos 5,91:1 en ambos. En el caso frío de WebKit a 320 px y al reducir desde 375 px, la geometría de las acciones de alta coincidió con la referencia en ambos temas. |
| Autenticación simulada | Las pruebas de componentes cubren los cuatro accesos, alta del diálogo sin solicitud, Cancelar, Escape, refoco, confirmación doble, fallo y reintento. Incluyen cambio de cuenta y expiración mientras existe una solicitud pendiente. En los dos navegadores se recorrió la interacción en móvil y escritorio con ambos temas. El éxito usa el enrutador real ante el cambio de identidad del servicio ficticio. |
| Tema, foco y diálogo ampliado | 8/8 recorridos por motor a 320, 375, 768 y 1440 px con ambos temas. Sistema siguió los cambios de preferencia del navegador. Con el texto del diálogo al 200 %, el foco pasó de Cancelar a Cerrar sesión y Escape lo devolvió al disparador. En los controles del lateral se midieron mínimos de 6,19:1 en texto y 6,30:1 en iconos en Chrome, y 6,21:1 y 6,31:1 en WebKit. |
| Controles locales | 145/145 pruebas focalizadas, TypeScript de frontend y de las dos APIs, lint, build y diff check. El informe del PR enlaza el resultado de la regresión Linux y del esquema para el SHA publicado. |
| Alcance físico | Chrome y WebKit se ejecutaron en Windows, con tamaños, temas y preferencias controlados. En Safari de iPhone quedan para revisión el reflejo en la pantalla del dispositivo, el foco con VoiceOver y los gestos del sistema. WebKit reprodujo el aviso conocido de ResizeObserver al llegar a 1440 px en ambos temas. |

Con los dos servidores de la [galería](visual.md) activos, estos comandos producen las matrices en archivos externos al repositorio. Repetí los comandos con `--webkit` y nombres de salida propios de ese motor. En Windows, `PLAYWRIGHT_BROWSERS_PATH` puede apuntar al directorio local que contiene WebKit.

```sh
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=fifth --before --section=matriz --results=../2e5-referencia.json
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=fifth --section=matriz --reference=../2e5-referencia.json --results=../2e5-candidato.json
node scripts/fitness-global/liquid-glass-home-2e-v5-appearance.mjs --results=../2e5-apariencia.json
```

## Recorrido de revisión

1. En escritorio, pasá el puntero sobre Año mientras Mes está activo. Mantené el botón del mouse presionado y soltalo. Observá el movimiento del indicador y compará con el día activo del calendario superior.
2. En el lateral, abrí **Tema visual**, alterná Claro y Oscuro y elegí Sistema. En Perfil móvil, comprobá las mismas tres opciones.
3. Desde **Cerrar sesión**, abrí la confirmación y usá Escape. Reabrila con el teclado y elegí Cancelar. Repetí desde Perfil.
4. La galería incluye el error simulado, el intento pendiente y la redirección tras confirmar. Permite revisar la secuencia completa sin cerrar una cuenta personal.
