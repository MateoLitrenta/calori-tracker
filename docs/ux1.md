# UX.1 · Ajustes de presentación

El candidato depende de #176. Revisar en el proyecto aislado de INT.2A después de pasar los controles de acceso. Se conserva el origen autorizado de Staging. El repositorio excluye el despliegue automático de la rama. Los workflows de laboratorio escuchan también la base de este Draft.

## Qué revisar

- Inicio conserva la composición y centra las etiquetas de ambas acciones. El calendario reserva ancho para balances largos manteniendo alineadas las columnas. En pantallas angostas se conserva su desplazamiento horizontal.
- Datos alinea únicamente el área horizontal del gráfico con la barra que alimenta el detalle. Comprobar semana, mes y año con historial, elegir una barra vacía, desplazar manualmente y redimensionar. Sin datos se conserva el estado vacío.
- Perfil reparte más ancho al dato textual y permite una fila completa con poco espacio o fuentes grandes. Recorrer edición con teclado y comprobar espacio bajo las acciones.
- Comidas agrupa los tres campos en columnas o filas según el ancho disponible. Al enfocar un campo se recupera el título si cabe en el área de lectura. El cursor tiene prioridad. En ejercicio las cinco actividades se distribuyen en dos filas en móvil.
- La insignia exclusiva de INT.2 reserva espacio fuera de los controles y se oculta durante los diálogos y el modo de teclado del Coach. Verificar que el compositor siga encima de la navegación.
- Planes mantiene el cierre al desplazarse y representa el acceso gratuito con precio cero. La marca de oferta vigente usa la periodicidad disponible. Sin periodicidad se conserva la indicación de nivel. Los botones de gestión y los derechos siguen usando el plan contratado.

## Validación y límites

Pruebas con datos descartables en Chrome y WebKit. Comparar a 320, 360, 375, 390, 393, 430, 768, 820, 1024, 1280, 1366, 1440, 1509, 1920 y 2560 px. Incluir ambos idiomas y temas, datos vacíos y extremos. Las capturas quedan fuera del repositorio. El reajuste de viewport y de fuentes no sustituye las pruebas en hardware, teclado del sistema, lector de pantalla o zoom nativo. Las horas se presentan mediante el control del navegador.

Regresiones en tests/charts-view.test.mjs y tests/commercial-plans.test.mjs. Ejecutar la suite completa con PostgreSQL y PostgREST descartables, lint, TypeScript de las APIs y build web. Comprobar además los checks Android e iOS del Draft. Sin instalación en dispositivos ni cambios nutricionales, comerciales o de autenticación.

## Publicación y reversión

Empaquetar exclusivamente con scripts/int2/build.mjs desde el árbol validado y en un directorio independiente. Exigir Preview, protección de Vercel, proyecto calori-int2, configuración exclusiva de Staging y rechazo anónimo en páginas y API antes de mover el alias de evaluación. Conservar el deployment de INT.2A y su referencia en la bitácora privada. Para revertir, reasignar el mismo alias a esa versión y verificar de nuevo páginas y API. No repetir migraciones, cambiar retornos ni promover a producción.

## UX.1A

Este ajuste mantiene el diseño aprobado y la base del Draft #177. Las capturas y la bitácora de despliegue se conservan fuera de Git.

1. **Actividad.** La condición anterior contemplaba más de seis caracteres y omitía el signo, cuatro dígitos y separador cuando sumaban exactamente seis. Una lectura numérica ocupa una línea y el espacio de las columnas se adapta a su longitud. Se mantienen los objetivos táctiles de al menos 44 px. En ancho compacto se pueden desplazar los días dentro del calendario.
2. **Macronutrientes.** En el detalle de Datos se repartía el ancho en tercios sin considerar el ancho intrínseco de los nombres. Se ajustan separación y tamaño del valor en paneles estrechos y se conserva el nombre completo. Verificar también el resumen de Inicio, que no necesitó cambios.
3. **Comida.** El espacio de desplazamiento de medio viewport era permanente. En alta y edición se reserva el margen adicional según la reducción del viewport visual y el área segura. Los demás formularios mantienen su comportamiento. Probar Notas abiertas y cerradas, foco, teclado, Guardar y Cancelar.
4. **Datos.** El desplazamiento anual solo se corregía al pasar de caber a desbordar. Cuando cambia el ancho se revela la barra seleccionada con el mismo cálculo que en macronutrientes. Los eventos de desplazamiento manual no disparan un recentrado. Sin selección se conserva la referencia de la ventana anterior.

### Regresión reproducible

Con las dependencias del proyecto, Chrome y WebKit de Playwright disponibles, ejecutar desde la raíz:

```sh
PLAYWRIGHT_MODULE=/ruta/a/playwright-core/index.mjs node scripts/fitness-global/ux1a.mjs
node --test tests/charts-view.test.mjs
```

El script crea un build temporal con historial sintético, intercepta las solicitudes en el navegador y revisa la geometría real en español e inglés. Comprueba signos, separadores, cero, etiquetas, final del formulario y selección anual tras reducir de 390 a 320 px. La matriz privada amplía los tamaños hasta 1920 × 1080, incluye orientación horizontal y simula el teclado. Verificar en teléfonos físicos durante la revisión visual.

Antes de mover el alias, verificar el SHA, el paquete aislado de INT.2, la autenticación de Vercel y los rechazos anónimos. Conservar el deployment anterior de UX.1 como referencia de reversión. Las cuentas, retornos, planes y proveedores se mantienen sin cambios.
