# Coach 3F · Objetivos y logros

Los recorridos usan cuentas y respuestas sintéticas. Aprobaron Chrome 375 × 812 en Oscuro, Chrome 1440 × 900 en Claro y WebKit 375 × 812 en Oscuro. Cada ejecución completa contabilizó tres confirmaciones de objetivos, una consulta al simulador, cero escrituras de registros diarios y cero solicitudes externas.

1. En Coach, abrí «Mis objetivos», elegí «Nuevo objetivo» y revisá la meta de cuatro sesiones de natación en diciembre. El guardado ocurre al aceptar.
2. Enviá la consulta sobre 12 sesiones de gimnasio y 12 de running. Cada propuesta tiene su propio botón de confirmación. Al aceptar la de gimnasio, la de running permanece pendiente.
3. En Perfil, abrí «Logros y objetivos» y «Historial de objetivos». Revisá noviembre, el resultado de gimnasio (**14/12 · 117 %**) y los filtros. En «Todos» también aparecen el objetivo cancelado y uno de agosto con evidencia insuficiente.

| Estado | Móvil oscuro | Escritorio claro |
| --- | --- | --- |
| Alta manual | [Elegir meta](375-oscuro-manual.jpg) · [Revisar](375-oscuro-revision.jpg) | [Elegir meta](1440-claro-manual.jpg) · [Revisar](1440-claro-revision.jpg) |
| Dos propuestas | [Conversación](375-oscuro-conversacion.jpg) | [Conversación](1440-claro-conversacion.jpg) |
| Archivo | [Historial](375-oscuro-historial.jpg) · [No alcanzados](375-oscuro-filtro.jpg) · [Cumplido](375-oscuro-cumplido.jpg) | [Historial](1440-claro-historial.jpg) · [No alcanzados](1440-claro-filtro.jpg) · [Cumplido](1440-claro-cumplido.jpg) |

[Video del recorrido](recorrido.webm)

Para reproducir, arrancá `node scripts/home-mobile/serve-qa.mjs --coach-3f --port=5194`. En otra terminal, ejecutá `node scripts/fitness-global/coach-3f.mjs` y agregá `--webkit` para el segundo motor. El archivo de objetivos se alimenta de resultados sintéticos preexistentes en la fixture. El cierre, la migración y las políticas de acceso se prueban por separado en PostgreSQL aislado.
