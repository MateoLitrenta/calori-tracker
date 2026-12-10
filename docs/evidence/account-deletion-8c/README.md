# Evidencia de 8C

El ensayo destructivo usó un stack separado en loopback, sobre PostgreSQL, GoTrue y Supabase Storage locales. Preparó cuentas nuevas y recursos sintéticos. No requiere claves de proveedores externos.

| Caso | Resultado |
| --- | --- |
| Cuenta A | Desaparecieron Auth, sesiones, perfil, histórico y los tres objetos privados. La foto sin referencia de comidas también desapareció. Una URL firmada antes del borrado dejó de devolver el archivo. |
| Cuenta B | El inventario y los hashes de los registros coincidieron antes y después. Los tres archivos conservaron sus bytes. |
| Autorización | Sin sesión, con contraseña errónea, con campos de identidad extra, con prueba ajena o con acceso directo a los RPC no se pudo iniciar ni continuar otro borrado. La cuenta con facturación sintética y la cuenta con un objeto de propiedad ambigua quedaron bloqueadas con motivos distintos. |
| Credenciales anteriores | El inicio de sesión y refresh de A fueron rechazados. El JWT anterior no recuperó el perfil ni los archivos. |
| Fallas y concurrencia | Falló una retirada de Storage tras retirar otro archivo. A quedó pendiente y las escrituras/subidas tardías se rechazaron. Los reintentos simultáneos completaron la misma operación. Ante una respuesta perdida después del borrado real en Auth, repetir la operación recuperó el acuse de finalización. |

Reproducible con `node --env-file=<archivo privado del stack 8C> --test scripts/staging/account-deletion-real-services.mjs`. El script fija el proyecto aislado `calori-account-deletion-8c-local`, la API `127.0.0.1:60321` y el contenedor PostgreSQL del stack. El laboratorio usa el puerto local 60322 para PostgreSQL. La propuesta SQL se aplica sólo allí. [Arquitectura y configuración](../../account-deletion-8c.md) · [Resultado saneado](real-services.json)

## Interfaz

| Entorno | Recorrido |
| --- | --- |
| Chromium de escritorio | Con servicios locales reales. Cancelación, error de contraseña, eliminación y sesión local retirada. [Captura](web-local.png) |
| Calori Lab Android | APK Debug en emulador Android 16 API 36. Cancelación, contraseña errónea, confirmación y vuelta al acceso. [Captura del WebView instalado](android-emulator.png) |
| Calori Lab iOS | Build Debug de simulador en iPhone 17 Pro con iOS 26.5. Cancelación, confirmación y vuelta al acceso. [Captura de la app instalada](ios-simulator.png) |
| Chromium y WebKit en navegador | Confirmación, foco, Escape, error, pendiente tras recarga, cierre de sesión, limpieza por usuario y alternativa pública con respuestas interceptadas. [Escritorio ES oscuro](desktop-es-confirmation.png) · [Móvil EN claro](mobile-en-confirmation.png) · [Pendiente](mobile-en-pending.png) |

La revisión de interfaz con respuestas interceptadas se reproduce con `PLAYWRIGHT_MODULE=<Playwright local> node scripts/staging/review-account-deletion-ui.mjs`. Los teléfonos físicos, el backend hospedado, las compras en tiendas y los flujos comerciales reales siguen pendientes de sus verificaciones de lanzamiento.
