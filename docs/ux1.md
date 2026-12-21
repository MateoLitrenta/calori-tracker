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
