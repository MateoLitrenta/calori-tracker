# Evidencia de arranque · Calori Lab 8A

Los recorridos autenticados del 5 de diciembre de 2026 y el cierre de la base móvil quedaron registrados por plataforma. [Validación inicial en macOS](local-macos.md) · [Cierre en macOS](closeout-macos.md)

## iOS Simulator

- Código de la app: `e59f9367e7742b9e83c684b3e8a568d3c496b2d1`.
- [Workflow móvil 47571750559](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47571750559), job `ios-simulator` completado correctamente.
- Artefacto `15954482607`, `calori-lab-ios-simulator`; SHA-256 del archivo descargado: `275575dd88a0bf20d4767e2ac666a5b90020fb5f9c35525e1539087f41f01295`.
- Dispositivo del ensayo: **iPhone 17 Pro**, ejecutado en el runner macOS de CI.
- [Registro de instalación y apertura](ios-launch.json): `installed: true`, `launched: true`.

La captura original muestra la pantalla de acceso de Calori, con inicio de sesión, registro y recuperación. La app entra directamente al acceso sin presentar la landing pública. El idioma automático del simulador es inglés. Se revisó la imagen sin introducir credenciales ni interactuar con el formulario.

![Pantalla de acceso de Calori Lab en iOS Simulator](ios-launch.png)

Esta evidencia confirma **compilación, instalación, apertura y renderizado inicial**. El paquete de CI usa una clave pública ficticia y no tiene un backend conectado. No demuestra login, registro, recuperación desde un correo, persistencia, permisos de hardware ni acceso a datos. Esos recorridos se ejecutan con el laboratorio sintético de la Mac, según la [guía de 8A](../../mobile-foundation-8a.md).

## Ajustes del ejecutor de CI

La preparación inicial del simulador consumió aproximadamente cinco minutos en `bootstatus` y después completó instalación, apertura y captura. El script incorpora límites por fase y conserva el `.app` compilado antes de intentar el arranque. Un fallo del recorrido mantiene el job en error y registra la fase alcanzada.

El primer job Android de CI encontró `sdkmanager` fuera del `PATH`. El workflow usa ahora su ruta explícita dentro de `ANDROID_HOME`. La compilación Android local ya había producido el APK y comprobado que Release no hereda las excepciones de red de Debug.

La primera suite completa agotó el heap de V8 en el cargador de `coach-store-sync`: repetía el grafo de módulos como URLs `data:`. El cargador usa ahora archivos temporales `file:` y conserva todos los casos. La comprobación focalizada con heap limitado a 4096 MB aprobó **63/63** casos y observó unos **584 MiB** de memoria residente máxima. El resultado final de las suites y de Android se registra en el [PR #122](https://github.com/MateoLitrenta/calori-tracker/pull/122).

## Compilaciones y corrección de la selección

El [workflow móvil 47572864102](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47572864102), sobre `1da00d3aa44e5fba91e8e24b9d8664c9b584dac2`, aprobó Android e iOS Simulator. Conservó los artefactos [Android 15953954796](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47572864102/artifacts/15953954796) e [iOS 15954724662](https://github.com/MateoLitrenta/calori-tracker/actions/runs/47572864102/artifacts/15954724662). Ese commit sólo cambió el ejecutor de pruebas, CI y documentación; el código de la app coincide con el de la captura anterior.

La suite completa de ese commit llegó a **1096/1097** casos aprobados. El único fallo mostró que, al agregar un dictado, un frame podía restaurar la selección antes de que React aplicara el texto nuevo; ese commit posterior desplazaba el cursor al final. Se reprodujo el orden de forma determinista y se trasladó la restauración a un `useLayoutEffect`, después de actualizar el textarea y habilitar los controles. Se mantienen las restricciones de cuenta, montaje, visibilidad y foco.

La comprobación focalizada del arreglo aprobó **64/64** casos de `coach-store-sync` —incluido el frame adelantado— y **18/18** casos relacionados con dictado de `chat-view`. La CI del commit que incorpora este arreglo y el resultado completo se registran en la descripción del PR, para vincular cada conclusión a su SHA.

## Revisión del hallazgo de GitGuardian

GitGuardian señaló como `Generic Password` el acceso a la propiedad `url.password` en `src/lib/mobileAuth.ts`, dentro de la validación que rechaza callbacks con credenciales embebidas. La línea no contiene una contraseña ni una credencial de prueba. El [check 145839451310](https://github.com/MateoLitrenta/calori-tracker/runs/145839451310) se clasificó mediante **Skip: false positive** y confirmó ese resultado. No se cambió la lógica de validación ni la configuración general del escáner.
