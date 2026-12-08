# Evidencia · Código de barras

## Navegador

Chromium y Playwright WebKit completaron el alta en móvil de 393 px, español y modo oscuro, y en escritorio de 1440 px, inglés y modo claro. El ensayo usa cuentas, respuestas del catálogo y escritura simuladas. El navegador bloquea las conexiones externas. [Matriz](results.json)

- Un código inválido no inició la búsqueda. Se mostraron los estados de producto desconocido, proveedor temporalmente no disponible y límite de consultas.
- Una porción de cereal de 150 g produjo 240 kcal, 9 g de proteína, 30 g de carbohidratos y 4,5 g de grasa. Para la bebida, 250 ml y una porción dieron los mismos valores. La proteína conocida de 0 g se conservó y la grasa desconocida quedó sin valor.
- Cambiar la cantidad reutilizó el producto consultado. Volver con la misma cantidad conservó el valor editado. Cambiar la cantidad recalculó los valores de la etiqueta.
- El formulario pidió revisión antes de guardar. Dos clics consecutivos emitieron una sola escritura por comida. La recarga conservó el registro, la cantidad y la fuente. Los recorridos se ejecutaron con la cuota de IA del plan Gratis agotada y no la modificaron.
- Una cámara denegada devolvió el foco al control de apertura y mantuvo la entrada manual disponible. Si se cancelaba mientras la cámara aún no había respondido, el flujo liberaba el stream al recibirlo. Ambos estados de cámara se simularon en el navegador. El selector de unidad conservó el foco y un área de interacción de al menos 44 px en los dos motores.

| Vista | Captura |
| --- | --- |
| Producto encontrado | [Escritorio claro, inglés](producto-escritorio.png) |
| Cantidad y datos incompletos | [Móvil oscuro, español](cantidad-parcial-movil.png) |
| Revisión antes de confirmar | [Escritorio claro, inglés](revision-escritorio.png) |
| Producto desconocido | [Móvil oscuro, español](producto-desconocido-movil.png) |
| Comida guardada después de recargar | [Móvil oscuro, español](detalle-movil.png) |

## Persistencia en el laboratorio

En Chromium de 393 px, Calori inició sesión en Supabase local, consultó el endpoint local con la respuesta de Open Food Facts simulada y guardó por PostgREST y el RPC atómico en PostgreSQL. Una bebida de 250 ml quedó con 98 kcal, 0 g de proteína, 24,5 g de carbohidratos y grasa sin valor. El doble clic generó un RPC. El usuario original pudo abrir el registro tras recargar y la cuenta sintética de control recibió una lista vacía al consultar el mismo registro por ID. [Resultado](postgres-results.json)

La matriz de navegador usa Playwright WebKit. La lectura con la cámara de un dispositivo físico y un envase real requiere una comprobación por separado. Las capturas contienen datos sintéticos.

## Cámara en los simuladores

Los builds Debug de Calori Lab montaron el componente real de cámara en una pantalla de ensayo con entrada manual. Las capturas de esta sección muestran esa pantalla de diagnóstico.

- **Android 16, Pixel 8 virtual.** El permiso del sistema se solicitó al abrir el visor y su rechazo conservó el campo manual. Con permiso, se leyó el EAN-8 de una imagen inyectada en la cámara trasera virtual. La cámara se detuvo al detectar, cancelar y al salir a Inicio del sistema. [Resultado](android-camera.json) · [Captura](android-camera-result.png)
- **iOS 26.5, iPhone 17 Pro Simulator.** XCUITest abrió el visor con el patrón sintético de WKWebView y lo cerró. La entrada manual quedó disponible. La prueba no ejecutó lectura óptica. [Resultado](ios-camera.json) · [Captura](ios-camera-preview.png)

Quedan por comprobar ambos dispositivos físicos con envases reales, incluidas la lectura y el foco en distintas condiciones de luz.

## Repetición de la matriz de navegador

Con las dependencias del repositorio instaladas, generá el build e iniciá el servidor local.

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4357 --strictPort
```

En otra terminal, asigná a `PLAYWRIGHT_MODULE` la ruta de `index.mjs` de tu instalación de Playwright. El ejecutor usa Chrome local y Playwright WebKit. Podés asignar a `CALORI_BARCODE_EVIDENCE` un directorio donde guardar la matriz y las capturas. [Ejecutor](../../../scripts/staging/check-barcode-ui.mjs)

```sh
node scripts/staging/check-barcode-ui.mjs
```
