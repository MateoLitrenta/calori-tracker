# Registro de comidas por código de barras

Desde Agregar comida, la persona puede abrir el buscador, escanear o escribir el código, confirmar una cantidad y pasar al formulario habitual. La revisión permite corregir calorías y macronutrientes y conserva fecha, horario y tipo de comida. El guardado usa el mismo identificador de borrador y RPC atómico que el registro manual. Inicio, Datos y Coach leen los valores confirmados mediante sus contratos existentes.

## Cámara y consulta

Capacitor 8 usa la cámara de su WebView. El escáner procesa los fotogramas localmente con `@zxing/library` 0.23.0 (Apache-2.0), cargada al tocar el botón de cámara. Lee EAN-13, EAN-8 y UPC-A. El ingreso manual aplica la validación GS1 de GTIN-8, GTIN-12, GTIN-13 y GTIN-14, conserva ceros iniciales y está disponible sin cámara. Salir, cancelar, perder visibilidad o abandonar la pantalla libera los tracks, incluidos los que llegan después de una solicitud de permiso cancelada. El navegador necesita contexto seguro y una cámara disponible. [Guía y verificación de la cámara](barcode-camera.md)

Se evaluaron `BarcodeDetector`, `@capacitor/barcode-scanner` y ML Kit. La cobertura de `BarcodeDetector` depende del navegador. La versión oficial compatible con Capacitor 8 ofrece una operación de escaneo, con un control de cierre menos directo para una vista integrada al formulario. El uso de WebView, ZXing y las declaraciones nativas de cámara permite que Calori controle el ciclo de vida y reutilice el mismo escáner en los tres entornos. [Documentación oficial de Capacitor](https://capacitorjs.com/docs/apis/barcode-scanner)

El endpoint autenticado `POST /api/foods/barcode` valida un solo GTIN y consulta el producto en Open Food Facts v3.6 con una lista fija de campos y el identificador `CaloriTracker/1.0 (https://caloritracker.app)`. El token de Calori se verifica en el servidor y el proveedor recibe únicamente el código. La respuesta diferencia producto encontrado, código ausente e incompleto, indisponibilidad y límite temporal. El cliente distingue también una falla de conexión. La configuración móvil de laboratorio sirve respuestas sintéticas. [Referencia v3 y límites](https://openfoodfacts.github.io/openfoodfacts-server/api/)

## Cantidades y registros

- Los valores se presentan bajo la base confirmada de 100 g, 100 ml o la porción declarada por el proveedor. Una equivalencia de porción sólo habilita una conversión si su unidad coincide con la base, o si parte de una porción que declara ese peso o volumen. Los gramos y los mililitros siguen siendo unidades distintas.
- La cantidad consumida escala de forma independiente cada valor informado. Calorías se redondea a la unidad y los macronutrientes conservan hasta una décima en el registro. Un cero informado se conserva. Los desconocidos quedan en blanco. Si no hay una base confiable, el mismo formulario permite ingresar los valores manualmente.
- El registro conserva las cantidades finales y una nota con la cantidad consumida, el código, la referencia a Open Food Facts y los nutrientes ingresados por la persona en la revisión. El registro de alimento permanece privado y usa las políticas de propietario vigentes. La foto del catálogo aparece durante la consulta con atribución y se mantiene separada de las fotos personales.
- El escaneo, las búsquedas y el cálculo son independientes de Gemini. Estimar sigue siendo una acción explícita que usa las cuotas vigentes. No se agregan propuestas SQL ni cambios a las capacidades comerciales.

## Costos, límites y licencia

La consulta pública de producto se usa sin clave de Open Food Facts y sin cargo por solicitud documentado. El servidor de Calori incurre en el uso habitual de su infraestructura. Open Food Facts publica un límite de 15 lecturas de producto por minuto por IP. Calori limita a cinco consultas por minuto por cuenta y doce por instancia. Las solicitudes simultáneas del mismo código comparten la petición en curso. Los resultados confirmados se descartan al terminar cada solicitud. En despliegues serverless los límites locales se reinician con la instancia y no representan un cupo global. Calori respeta el rechazo y el tiempo de reintento del proveedor. [Límites de Open Food Facts](https://openfoodfacts.github.io/openfoodfacts-server/api/#rate-limits)

La base de Open Food Facts usa ODbL 1.0, sus contenidos individuales DBCL y sus imágenes CC BY-SA 3.0. La consulta atribuida y el registro privado de una porción elegida conservan la referencia a la fuente. Calori descarta las fichas completas y evita persistir o publicar un catálogo compartido, imágenes o un índice de productos derivados. Una futura réplica compartida o redistribución de una base derivada tendría que revisar las condiciones de atribución, acceso y licencia compatible de ODbL. Las imágenes se enlazan al recurso del proveedor y conservan su aviso de licencia. [Guía de Open Food Facts](https://openfoodfacts.github.io/openfoodfacts-server/api/tutorials/license-be-on-the-legal-side/) · [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)

## Verificaciones y pendientes

El adaptador consultó v3.6 directamente el 8 de diciembre de 2026. Las solicitudes públicas usaron únicamente los códigos de la tabla. Los datos de catálogo se revisan antes de confirmar el registro.

| Código | Resultado de Open Food Facts |
| --- | --- |
| 7790040613706 | Alfajor Bon o Bon de Argentina. Base de 100 g y porción declarada de 40 g. |
| 5449000000996 | Coca-Cola Original. Base de 100 ml y porción declarada de 330 ml. |
| 99999999999997 | GTIN válido sin producto, respuesta HTTP 404. |

Los recorridos de interfaz y escritura usan perfiles y productos sintéticos. La prueba con cámaras físicas sigue pendiente de un iPhone y un Android con envases reales. [Capturas y resultados](evidence/codigo-de-barras/README.md)
