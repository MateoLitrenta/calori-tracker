# Evidencia · Macronutrientes

## Recorridos de navegador con datos sintéticos

El build se probó en Chromium y Playwright WebKit a 393 px (español, oscuro) y 1440 px (inglés, claro). El recorrido verifica una comida histórica sin macros, valores parciales y cero, alta manual, edición, recarga, detalle y la evolución en Semana, Mes y Año. El navegador usa respuestas simuladas y bloquea las conexiones externas. [Matriz de los recorridos](results.json)

| Vista | Evidencia |
| --- | --- |
| Inicio · cobertura parcial | [Móvil](inicio-movil.png) · [Escritorio](inicio-escritorio.png) |
| Detalle de una comida histórica | [Móvil](historico-movil.png) |
| Edición y validación de unidades | [Móvil](edicion-movil.png) |
| Detalle con macros guardados | [Escritorio](detalle-escritorio.png) |
| Datos · evolución y cobertura | [Móvil](evolucion-movil.png) · [Escritorio](evolucion-escritorio.png) |

## Persistencia y datos históricos

El ensayo con Supabase local usó dos identidades sintéticas, Auth, PostgREST y PostgreSQL. Confirmó guardado y lectura de un decimal y cero, reintentos idempotentes, edición con campos omitidos, borrado explícito mediante null, rechazo de un valor inválido sin escritura parcial y aislamiento. La propuesta no modifica los datos históricos al agregar las columnas. La regresión automatizada aplica el SQL original y la propuesta 005 a una base descartable. Comprueba también que el esquema anterior rechaza un guardado con campos nuevos y conserva el estado, sin descartar gramos silenciosamente.

Chromium verificó el alta y la edición con recarga contra el mismo Supabase local en escritorio y móvil. Una comida histórica de 0 kcal conservó ese valor al registrar una proteína conocida de 0 g. [Matriz con Auth y datos locales](local-stack-results.json) · [Captura histórica](historico-cero-movil.png)

## IA y Coach

Se probaron las respuestas simuladas de estimación por texto y foto, la normalización de propuestas y el contexto de Coach. En Chromium, las estimaciones y las propuestas de texto y foto de Coach se revisaron en la interfaz, se corrigieron antes de confirmar y se guardaron por el RPC real del laboratorio. Al cambiar la descripción, se retiraron los gramos autocompletados de la comida anterior y se conservaron los cambios escritos manualmente. Las pruebas de contrato incluyen días con comidas antiguas, datos parciales, ceros y listas de contexto recortadas. No se enviaron comidas a un proveedor real. [Revisión de una foto](estimacion-foto-movil.png) · [Recibo de Coach](coach-confirmado-escritorio.png)

## Repetición local

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 4347 --strictPort
```

En otra terminal, definí `PLAYWRIGHT_MODULE` como la ruta al `index.mjs` de Playwright y `CALORI_MACROS_EVIDENCE` como un directorio local si querés guardar capturas. El ejecutor usa Google Chrome local y Playwright WebKit. [Ejecutor de navegador](../../../scripts/staging/check-meal-macros-ui.mjs)

```sh
node scripts/staging/check-meal-macros-ui.mjs
node --test tests/meal-macros.test.mjs tests/meal-macros-postgres.test.mjs tests/atomic-record-client.test.mjs tests/estimate.test.mjs tests/coach.test.mjs
```

El ensayo de persistencia local parte de 001 y 002 de las propuestas de registros atómicos y aplica 005 sobre una base aislada con cuentas sintéticas. La Preview de Vercel y el laboratorio cumplen funciones distintas. El build remoto permite comprobar que la rama despliega y carga. El laboratorio local tiene el esquema necesario para guardar los macronutrientes. [Contrato](../../macronutrientes.md)

## Verificación del orden de despliegue

Un segundo laboratorio con Auth y PostgREST locales pasó por el esquema V9.2 anterior, por las tres columnas presentes con los RPC anteriores y por 005 completa. En los dos primeros estados, Chromium confirmó alta, edición y recarga con el formato previo. Los recorridos de texto, foto y Coach usaron respuestas simuladas y sus registros base se guardaron sin claves de macronutrientes. En el esquema completo se confirmaron los gramos revisados, el cero, los valores desconocidos y la recarga. [Matriz saneada](rollout-results.json)

Con el navegador abierto, una simulación de pérdida del contrato mantuvo el borrador manual y la propuesta de Coach. El intento posterior se detuvo antes de otro RPC. Las regresiones SQL verificaron que, si reaparece un escritor o validador anterior, una petición con el contrato vigente bloqueado se rechaza sin alterar el registro ni su versión. [Ejecutor de navegador](../../../scripts/staging/check-meal-macros-ui.mjs) · [Orden de despliegue](../../macronutrientes-despliegue.md) · [Contraste de Gemini](gemini-real.md)
