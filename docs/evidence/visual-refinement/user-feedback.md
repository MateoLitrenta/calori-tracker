# Revisión de color y movimiento

Esta revisión histórica del 6 de diciembre de 2026 corresponde a `c9b028f4bafb3a3f49aaf9d3914dd42bb2feaa24`, sobre el candidato `0a6747b6a929708ea805a12aee4d7ee4474df699`. El candidato aprobado conserva la paleta restaurada y usa GlassLens en la barra inferior y el calendario. [Comportamiento aprobado](glass-arrival/README.md)

## Color

El modo oscuro usa `--fit-orange` (`#ff9a53`), el mismo color base de la fecha superior de Inicio, para los selectores y la navegación. La tinta seleccionada usa `--fit-on-orange` (`#241b14`), también en el foco interior. El modo claro conserva su naranja `#ffab72`.

El déficit vuelve a verde y el superávit a rojizo en Inicio, Actividad y Datos. El calendario recupera sus rellenos y tintas separados para mantener legibles los números. Neutral, sin datos y los días con información parcial mantienen sus estados existentes. Las barras de ingesta y gasto representan métricas diferentes del balance y conservan su identificación. No cambian cálculos, umbrales ni registros.

## Movimiento

Al terminar el desplazamiento del selector, el canvas se desvanece durante 140 ms y reaparece el indicador sólido. La luz de llegada del motor deja de prolongar el cambio de color visible. Si comienza otra interacción, la lente vuelve inmediatamente al primer plano. Esto ajusta la salida visual; no se atribuye una mejora de rendimiento al motor.

En aquella revisión, el menú inferior incorporó `CaloriNavGlass` como una capa decorativa de `GlassLayer` que seguía la posición del indicador mediante `followGlass`. `BottomNav` conserva el control de captura del puntero, destino, cancelación y clic. El texto y los iconos se excluyen de la imagen refractada para que no se dupliquen. La capa se desvanece al reposo y deja visible el naranja CSS. La curva de retorno del arrastre termina sin sobrepasar la posición de destino.

El motor sigue fijado en Liquid Glass 3.1.5. Sus cuatro archivos TypeScript permanecen sin modificaciones. La carga fallida, falta de WebGL2 y las preferencias de menos movimiento/transparencia o más contraste conservan el indicador CSS.

## Comprobación local

Pasaron la compilación TypeScript y el build de Vite. Pasaron las 107 pruebas de este comando:

```sh
node --test tests/navigation-glass.test.mjs tests/bottom-nav-drag.test.mjs tests/ui-polish.test.mjs tests/charts-view.test.mjs tests/public-entry.test.mjs
npm run build
```

También pasaron las comprobaciones de geometría de `home-shapes` y `precision-layout`. La comprobación de contraste de navegación resuelve las referencias de los tokens y verifica por separado el texto/foco seleccionado y el estado de hover. Sobre los tokens de reposo, naranja oscuro y tinta tienen contraste 8,05:1; las tintas restauradas del calendario sobre su mezcla máxima de relleno están entre 4,99:1 y 5,62:1. Estos cálculos no representan una medición de cada fotograma de la animación.

La revisión estática verificó que la capa decorativa no agrega un segundo controlador de navegación y que limpia temporizadores al interrumpir o desmontar. La aceptación visual del retorno, los cambios rápidos, el arrastre y el tono final debe hacerse sobre la Preview actualizada o el laboratorio con este cambio, en claro y oscuro. El nuevo efecto no se presenta como ya ensayado en los paquetes nativos.

En esa fase el PR estaba en Draft. Las ventas permanecieron desactivadas.
