# Geometría de Calori

Inicio adopta tres familias. La elección depende de qué encierra la superficie, de qué acción permite y de qué borde tiene cerca. Los valores están en píxeles CSS. Se aplican por igual en Claro y Oscuro.

## Elegir una forma

| Familia | Usarla cuando | Ejemplo en Inicio |
| --- | --- | --- |
| Fija | La pieza tiene su propia silueta. Su borde puede quedar lejos de la esquina de otra superficie. | Tarjeta de Hábitos, campo de hora o placa del balance diario. |
| Cápsula | Una acción independiente o un selector debe conservar extremos semicirculares cuando cambia su altura. | Agregar comida, Agregar ejercicio, selector de período y navegación temporal. |
| Concéntrica | Dos curvas vecinas representan los límites de una misma composición. | Cabecera dentro de una hoja, última fila dentro de la lista o selección dentro de Año. |

| Token en `src/FitnessSystem.css` | Valor | Uso |
| --- | --- | --- |
| `--shape-surface` | 28 px | Superficie principal y detalle de lectura. |
| `--shape-dialog` | Alias de superficie | Hoja o diálogo independiente. Permite variar este rol en una etapa futura. |
| `--shape-card` | 20 px | Grupo de hábitos, lista y tablero anual. |
| `--shape-control` | `--radius-control`, 14 px | Campos, controles de lectura y tableros densos. |
| `--shape-small` | 10 px | Miniaturas, edición compacta y alternativa para controles de confirmación alejados de la esquina. |
| `--shape-capsule` | `--radius-pill`, 999 px | El navegador limita el radio por el lado menor. Una caja de 44 × 44 resulta circular. Una de 168 × 48 tiene extremos de 24 px. |

## Derivar curvas de una caja real

1. Identificar los bordes que se aproximan en el estado visible. Medir la distancia entre cajas desde la **cara exterior** del borde padre hasta la cara exterior del hijo. Un borde real de 1 px más 4 px de relleno da 5 px. Un trazo pintado por una sombra interior ya ocupa el espacio de la caja.
2. Tomar la misma variable CSS que determina esa separación para restarla del radio exterior. Limitar la resta a cero. La primera y la última fila pueden tener esquinas exteriores curvas y uniones interiores rectas. Si una lista está plegada, aplicar la esquina a la última fila **visible**.
3. Si los insets de los dos ejes difieren, usar radios elípticos por esquina. Una superficie de radio 28, con separaciones lateral de 16 e inferior de 8, produce 12 × 20. Un hijo centrado cuyo margen lateral depende de su texto puede tomar como referencia sólo el eje estable. [Medidas en Hábitos y en el desglose](evidence/liquid-glass-home-2f/inicio.md)
4. Cuando los elementos dejan de compartir una esquina, elegir la forma fija del rol. El panel energético del detalle tiene contenido encima y debajo. Su radio fijo permite leerlo como pieza interna en todas las densidades. Una confirmación apilada conserva dos controles reconocibles incluso cuando la resta dejaría sólo 3 px. [Medidas de las hojas](evidence/liquid-glass-home-2f/formularios.md)

Ejemplo adaptable para componentes futuros. El componente autónomo conserva su radio fijo cuando no recibe las variables del contenedor.

```css
.group {
  --group-radius: var(--shape-card);
  --group-stroke: 1px;
  --group-padding: 4px;
  --group-inner: max(0px, calc(var(--group-radius) - var(--group-stroke) - var(--group-padding)));
  border-width: var(--group-stroke);
  border-radius: var(--group-radius);
  padding: var(--group-padding);
}
.last-visible-action {
  border-end-start-radius: var(--group-inner, var(--shape-control));
  border-end-end-radius: var(--group-inner, var(--shape-control));
}
```

## Densidad, material y compatibilidad

En móvil se mantiene la caja táctil aunque el pigmento se dibuje dentro de ella. En una hoja de edición a todo el ancho, el encabezado y el borde de la pantalla siguen rectos. En escritorio la hoja flotante tiene cuatro esquinas de 28 px. Las acciones principales siguen la altura de su etiqueta. Los campos y controles de lectura conservan la forma compacta. El calendario superior y el balance tienen cuatro esquinas exteriores entre ambos y una junta recta.

El borde, fondo y sombra de cada caja siguen su `border-radius`. Si el reflejo o el pigmento tiene una caja independiente, debe compartir la geometría del trazo que coincide con ella. En el calendario de actividad conservamos la capa del balance debajo del borde naranja de selección. El foco sigue la caja interactiva original. Antes de incorporar una forma, comprobar el recorte del foco, el borde, la sombra y las etiquetas a 200 %.

La implementación utiliza arcos elípticos CSS. El tratamiento de Apple de la transición entre lado y esquina es una referencia óptica. Los píxeles elegidos aquí responden a medidas de Calori. La prueba `CSS.supports('corner-shape', 'squircle')` dio verdadero en Chrome 158 y falso en WebKit 26.0. La geometría común usa `border-radius` en ambos motores. [Normalización de radios solapados en CSS](https://www.w3.org/TR/css-backgrounds-3/#corner-overlap)

## Origen y adopción

El segmento de 3:03 a 6:16 de WWDC25 relaciona radios fijos, cápsulas y formas concéntricas con el contenedor y la distancia. SwiftUI permite resolver cada esquina respecto de una superficie. En la web trasladamos esa relación mediante variables locales. Las guías de interacción y el ejemplo de AppKit explican por qué las acciones destacadas y los controles de escritorio merecen tratamientos distintos. [WWDC25, sistema de diseño](https://developer.apple.com/videos/play/wwdc2025/356/?time=183) · [ConcentricRectangle](https://developer.apple.com/documentation/swiftui/concentricrectangle) · [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) · [WWDC25, AppKit](https://developer.apple.com/videos/play/wwdc2025/310/)

En futuras etapas, cada pantalla puede adoptar estos tokens en sus propios componentes. Mantener los radios existentes de los vecinos hasta revisar sus parejas visibles en móvil y escritorio. El nombre de una variable de navegación no debe determinar la geometría de una hoja. [Auditoría, exploraciones y galería de Inicio](evidence/liquid-glass-home-2f/README.md)
