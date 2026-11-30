# Inicio completo · Comparación visual de materiales

La referencia usa el código del commit `62a3dd27587b8f1da63751e7adf00a9f717d91cf`. El candidato y la referencia renderizan la aplicación React con la misma cuenta ficticia y el mismo reloj de Buenos Aires. El 13 de noviembre de 2026 es el día editable. Septiembre contiene treinta días con comidas, quince en déficit y quince en superávit. La fecha consultada es el 23 de septiembre, con −1.360 kcal. Las llamadas externas están bloqueadas.

## Oscuro

| Encuadre | 2E.3 | 2E.4 |
| --- | --- | --- |
| 375 × 812 · Inicio, balance y cápsula inferior | [Antes](antes/375-dark-inicio.jpg) | [Después](despues/375-dark-inicio.jpg) |
| 390 × 844 · Recorrido completo de Inicio | [Antes](antes/390-dark-recorrido.jpg) | [Después](despues/390-dark-recorrido.jpg) |
| 390 × 844 · Registros | [Antes](antes/390-dark-registros.jpg) | [Después](despues/390-dark-registros.jpg) |
| 375 × 812 · Calendario denso y selector de períodos | [Antes](antes/375-dark-mes.jpg) | [Después](despues/375-dark-mes.jpg) |
| 375 × 812 · Hoy pulsado y avance deshabilitado | [Antes](antes/375-dark-hoy-pulsado.jpg) | [Después](despues/375-dark-hoy-pulsado.jpg) |
| 375 × 812 · Mes seleccionado en Año | [Antes](antes/375-dark-mes-seleccionado.jpg) | [Después](despues/375-dark-mes-seleccionado.jpg) |
| 375 × 812 · Formulario de comida | [Antes](antes/375-dark-formulario.jpg) | [Después](despues/375-dark-formulario.jpg) |
| 390 × 844 · Confirmación de descarte | [Antes](antes/390-dark-confirmacion.jpg) | [Después](despues/390-dark-confirmacion.jpg) |
| 1024 × 768 · Hábitos | [Antes](antes/1024-dark-habitos.jpg) | [Después](despues/1024-dark-habitos.jpg) |
| 1024 × 768 · Semana | [Antes](antes/1024-dark-semana.jpg) | [Después](despues/1024-dark-semana.jpg) |
| 1440 × 900 · Año, barra lateral y detalle del día | [Antes](antes/1440-dark-ano.jpg) | [Después](despues/1440-dark-ano.jpg) |
| 1440 × 900 · Error de guardado sintético | [Antes](antes/1440-dark-aviso.jpg) | [Después](despues/1440-dark-aviso.jpg) |
| 1440 × 900 · Recibo tras reintentar | [Antes](antes/1440-dark-recibo.jpg) | [Después](despues/1440-dark-recibo.jpg) |

## Claro

| Encuadre | 2E.3 | 2E.4 |
| --- | --- | --- |
| 375 × 812 · Inicio | [Antes](antes/375-light-inicio.jpg) | [Después](despues/375-light-inicio.jpg) |
| 390 × 844 · Septiembre completo | [Antes](antes/390-light-mes.jpg) | [Después](despues/390-light-mes.jpg) |
| 1024 × 768 · Formulario | [Antes](antes/1024-light-formulario.jpg) | [Después](despues/1024-light-formulario.jpg) |
| 1440 × 900 · Año y marcas diarias | [Antes](antes/1440-light-ano.jpg) | [Después](despues/1440-light-ano.jpg) |
| 1440 × 900 · Recorrido completo de Inicio | [Antes](antes/1440-light-recorrido.jpg) | [Después](despues/1440-light-recorrido.jpg) |

Se compararon los 108 pares de capturas. En Claro los **54 pares coincidieron píxel a píxel**. Para que la comparación incluyera el mismo instante y el mismo estado interactivo, se fijó el campo Hora en 12:00 y se dejó estabilizar el foco al abrir la confirmación. También se esperó a que el compositor terminara el cambio de ancho antes de fotografiar la barra lateral. En Oscuro los **54 pares presentaron cambios**. Estos resultados corresponden a Chrome de escritorio con dimensiones controladas.

Las carpetas incluyen todas las combinaciones de ambos temas y los cuatro viewports. Cada vista vertical completa reúne franjas consecutivas del área desplazable real, al ancho original. En móvil se excluye de ese montaje el espacio final que queda detrás de la cápsula fija. Las fotos individuales conservan la cápsula o la barra lateral en su posición de pantalla. [Referencia](antes) · [Candidato](despues)

## Tres direcciones para Oscuro

Las alternativas se renderizaron aplicando estilos temporales sobre la app del commit de referencia. Las imágenes mantienen la misma estructura, los mismos datos y el foco en Año. Los montajes comparan materiales, sin implementar tres navegaciones distintas.

| Dirección | 375 px | 1440 px | Lectura |
| --- | --- | --- | --- |
| Referencia | [Móvil](exploracion/375-referencia.jpg) | [Escritorio](exploracion/1440-referencia.jpg) | El selector y Hoy tienen bandas superiores claras. El cobre oscuro del lateral contrasta con la selección luminosa del selector. |
| A · Neutro sutil | [Móvil](exploracion/375-a-neutro.jpg) | [Escritorio](exploracion/1440-a-neutro.jpg) | El reflejo corto ordena los carriles. La selección sigue siendo oscura frente a los controles principales. |
| B · Tinte cálido | [Móvil](exploracion/375-b-tintado.jpg) | [Escritorio](exploracion/1440-b-tintado.jpg) | La calidez del carril se extiende hasta las opciones inactivas y compite con el contorno del mes. |
| C · Adaptativo | [Móvil](exploracion/375-c-adaptativo.jpg) | [Escritorio](exploracion/1440-c-adaptativo.jpg) | El fondo neutro deja leer los distintos niveles. El naranja queda concentrado en el elemento seleccionado. |

El candidato desarrolla C con el reflejo superior corto de A. La navegación conserva texto claro durante el desplazamiento del indicador. El selector de períodos mantiene texto oscuro sobre un naranja más luminoso. El mapa de septiembre se distingue dentro de su contorno cálido.

## Grabaciones y reproducción

El recorrido móvil cambia de Claro a Oscuro en el control de Perfil y vuelve a Inicio. En escritorio usa el selector de tema de la barra lateral. Ambas secuencias muestran las superficies durante el scroll, el calendario mensual, Semana, Año, la apertura de septiembre y el regreso a Hoy. [375 × 812](despues/375-cambio-de-tema.webm) · [1024 × 768](despues/1024-cambio-de-tema.webm)

Ambos WebM contienen video VP8 a 25 fps. El clip móvil dura 21,60 segundos y el de escritorio 21,92 segundos. Playwright codifica el viewport impar de 375 px con 374 píxeles de ancho. Las capturas JPG conservan el ancho de 375 px.

Desde la raíz del repo, con Chrome y las dependencias de Playwright instaladas, iniciar cada servidor local en una terminal separada. La referencia se materializa mediante `git archive`. Para grabar, Playwright requiere su binario de FFmpeg.

```sh
node scripts/home-mobile/serve-qa.mjs --history-data --liquid-glass --glass-home-2e-v4=before --port=5193
node scripts/home-mobile/serve-qa.mjs --history-data --liquid-glass --glass-home-2e-v4=after --port=5194
```

Ejecutar las comparaciones secuencialmente en otra terminal.

```sh
node scripts/fitness-global/liquid-glass-home-2e-v4-visual.mjs --before --study --gallery
node scripts/fitness-global/liquid-glass-home-2e-v4-visual.mjs --gallery --video
node scripts/fitness-global/liquid-glass-home-2e-v4-visual.mjs --compare
```

En cada recorrido del formulario se comprueban una escritura que falla y un reintento confirmado en el almacenamiento local de la cuenta sintética. El contador de IA y el de peticiones externas deben permanecer en cero. La experiencia del teclado y las barras de Safari en un iPhone físico quedan para revisión en dispositivo.
