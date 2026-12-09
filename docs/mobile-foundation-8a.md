# Base móvil · Etapa 8A

La [guía de 8B.1](mobile-distribution-8b1.md) describe los canales de distribución y conserva esta guía para Calori Lab.

Esta entrega parte de `main` en `90d20b94043f04095c177d165812fee7d1071fb9`, después de integrar el PR #121 y cerrar la asociación Paddle–RevenueCat de 7C.2. Agrega una app de laboratorio con el código de Calori incluido en el paquete nativo. El identificador es `app.caloritracker.lab` y el nombre visible es **Calori Lab**.

El alcance es preparar y verificar la base de Android e iOS: empaquetado, acceso, retorno desde correo, navegación y conexión con servicios locales. El siguiente recorrido con cuentas sintéticas se hace en la Mac. Esta entrega no habilita ventas, no aplica SQL a Supabase remoto y no publica versiones en las tiendas. La integración comercial de 7C.2 permanece cerrada; no hace falta repetir sus compras.

## Implementación

| Área | Comportamiento |
| --- | --- |
| Paquete | Capacitor `8.6.3` y App `8.1.2`, con versiones exactas en npm y Swift Package Manager. `dist-mobile` se copia a los proyectos Android/iOS; no hay `server.url` remoto. |
| Inicio | La app entra a acceso, onboarding o Inicio según la sesión. La web conserva la landing y sus rutas. |
| Autenticación | Supabase local con PKCE. El retorno se recibe tanto al abrir la app como cuando ya estaba abierta. El mismo código se intercambia una sola vez durante esa sesión. |
| Recuperación | Sólo el evento `PASSWORD_RECOVERY` del SDK, después del intercambio verificado, habilita el cambio de contraseña para esa cuenta. Un enlace con otro origen/ruta, tokens en el fragmento, un código repetido o una sesión previa no habilitan el formulario. |
| Ciclo de vida | La renovación automática de sesión acompaña al primer y segundo plano. Retroceso de Android atiende diálogos, teclado, formularios y pestañas antes de minimizar. Android espera la escritura atómica de sesión y estado PKCE en almacenamiento privado y migra las claves anteriores del WebView al actualizar. |
| API de Calori | En nativo usa `CapacitorHttp` explícito con JWT, JSON e idempotencia. Sólo admite IA, objetivos y estado comercial del laboratorio. La web conserva sus solicitudes relativas. |
| Supabase nativo | Auth y PostgREST usan un transporte explícito hacia el origen local validado; no se habilita contenido mixto general ni se parchea el `fetch` global de la app. |
| Ventas | Checkout y portal Paddle se rechazan en el cliente móvil antes de consultar sesión, hacer solicitudes o cargar Paddle.js. El gateway local también entrega las ventas desactivadas. |

Los plazos de IA y objetivos conservan el contrato existente. Cancelar una operación descarta su resultado tardío; el puente HTTP nativo no garantiza cancelar una solicitud que ya llegó al servidor. El adaptador conserva los controles que aporta cada operación: IA envía `Idempotency-Key`, los registros usan `p_operation_id` en sus RPC y los objetivos mantienen sus controles de revisión y confirmación. El transporte no convierte por sí solo cualquier escritura en una operación idempotente.

## Herramientas

- Node.js **24** y npm **11** para reproducir esta entrega.
- Android: JDK **21 completo** —incluido `javac`—, Android SDK **36**, Build Tools **35.0.0** (la versión utilizada por Android Gradle Plugin 8.13) y Android Studio compatible con Capacitor 8. El proyecto admite Android API 24 o superior.
- iOS: macOS, **Xcode 26 o posterior**, sus herramientas de línea de comandos y un runtime de iOS Simulator instalado. El proyecto usa Swift Package Manager. La compilación de simulador no necesita certificado de distribución.
- Para el recorrido autenticado: el Supabase local del laboratorio, con cuentas sintéticas y el esquema de Calori que ya tenía el respaldo de 7C.1/7C.2.

[Requisitos oficiales de Capacitor 8](https://capacitorjs.com/docs/v8/getting-started/environment-setup) · [Retornos móviles de Supabase](https://supabase.com/docs/guides/auth/native-mobile-deep-linking) · [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow)

## Preparar el laboratorio en la Mac

Usar un checkout separado de esta rama y ejecutar `npm ci`. Retomar una **copia** del respaldo sintético conservado al cerrar 7C.2. Comprobar el proyecto y los puertos locales antes de arrancarlo; no restaurar sobre el proyecto remoto ni sobre datos de usuarios. No hace falta encender Paddle, RevenueCat, sus destinos ni un túnel público.

El gateway de esta entrega no crea tablas ni modifica la configuración de Auth. El stack debe tener las tablas, funciones, permisos y políticas que usa Calori. Si se prepara uno nuevo, usar la preparación de esquema local documentada en [7C.1, sección 2](paddle-sandbox-7c1.md#2-encender-el-laboratorio-aislado), sin ejecutar los pasos de ventas, precios o pagos.

El respaldo de 7C.1 puede conservar el esquema anterior de registros. Verificá en la copia si existe `public.calori_record_snapshot_v1()` y si el protocolo de registros está en modo `atomic`. Si faltan los RPC, aplicá `001_prepare.sql` y después `002_activate.sql` de [las propuestas de registros](../supabase/proposals/transactional-records-v9-2/) únicamente en la copia local. Esto habilita el guardado manual de la app sobre los registros restaurados. Confirmá el modo `atomic` antes de ensayar el guardado.

### 1. Configuración pública del paquete

Crear `.env.mobile.local` en la raíz del checkout. Está excluido de Git. Para **iOS Simulator**:

```dotenv
VITE_CALORI_MOBILE=true
VITE_CALORI_MOBILE_LAB_ACK=synthetic-only
VITE_CALORI_API_ORIGIN=http://127.0.0.1:8787
VITE_CALORI_SUPABASE_URL=http://127.0.0.1:54321
VITE_CALORI_SUPABASE_PUBLISHABLE_KEY=<clave-publica-o-anon-del-stack-local>
```

Para el **emulador de Android**, usar `http://10.0.2.2:8787` y `http://10.0.2.2:54321`. Esas direcciones llegan al host del emulador; no son las direcciones de un teléfono físico. La clave pública sigue siendo la misma del stack local.

Reemplazar el marcador por la clave pública local completa. Se aceptan claves `sb_publishable_…` o JWT legados con rol `anon`. Una clave privada o `service_role` se rechaza. El compilador requiere la declaración de laboratorio y destinos locales/privados explícitos; no usa producción como alternativa si falta configuración.

Cada cambio de origen o clave requiere volver a compilar y sincronizar. El gateway actual escucha sólo en loopback: esta guía cubre simulador y emulador en la misma Mac. La conexión desde un teléfono físico queda para un laboratorio de dispositivo con transporte local adecuado.

### 2. Configuración privada del servidor

Crear por separado `.env.mobile.server.local`, también excluido de Git:

```dotenv
CALORI_MOBILE_LAB_ACK=synthetic-only
CALORI_MOBILE_LAB_SUPABASE_URL=http://127.0.0.1:54321
CALORI_MOBILE_LAB_PUBLISHABLE_KEY=<clave-publica-o-anon-del-stack-local>
SUPABASE_AI_SECRET_KEY=<clave-privada-del-stack-local>
AI_COACH_GOALS_ENABLED=true
CALORI_MOBILE_LAB_PORT=8787
```

La clave privada permanece en el proceso servidor y nunca lleva prefijo `VITE_`. No se necesita una clave de Gemini, Paddle ni RevenueCat. La clave privada local es necesaria para los RPC de cuota de IA: sin ella, el handler de IA responde un error de configuración aunque el estado comercial y la salud del gateway funcionen. `AI_COACH_GOALS_ENABLED=true` habilita el recorrido de objetivos únicamente en este proceso local, con el esquema del respaldo ya preparado; sin esa bandera, ese endpoint devuelve `503 goals_disabled`.

Iniciar el gateway en una terminal separada:

```bash
npm run mobile:lab
```

`GET http://127.0.0.1:8787/healthz` debe informar `provider: "synthetic"` y `salesEnabled: false`. El proceso usa los handlers reales de `api/ai/chat.ts`, `api/coach/goals.ts` y `api/commercial/status.ts`, reemplaza la configuración de Supabase sólo en memoria y escucha en `127.0.0.1`.

Las llamadas a Auth/PostgREST se limitan al Supabase local y las respuestas de Gemini se simulan en memoria. El proceso rechaza otros destinos y redirecciones. No ofrece rutas de checkout, portal ni webhook. Con esto se puede comprobar transporte, sesión y permisos sin generar cargos ni usar información personal.

### 3. Retornos de autenticación locales

En la configuración **del stack local**, agregar estos destinos a `auth.additional_redirect_urls`, conservando cualquier otro destino local que el laboratorio necesite:

```toml
additional_redirect_urls = [
  "calorilab://auth/callback",
  "calorilab://auth/recovery"
]
```

Reiniciar únicamente ese stack si la configuración lo requiere. Para ensayar la confirmación de registro, comprobar también `[auth.email] enable_confirmations = true` y que el buzón local esté activo; un stack local puede dar una sesión inmediata si la confirmación está desactivada.

Para el ensayo de correos se usa el buzón local de Supabase y se inicia la solicitud desde la app instalada. Abrir el enlace en Safari **del iOS Simulator** o en Chrome **del emulador Android**. Abrirlo en el navegador de macOS no entrega el retorno a esos dispositivos. En Android, si el enlace de verificación apunta a `127.0.0.1` o `localhost`, ajustar privadamente sólo ese origen a `10.0.2.2` con el mismo puerto, conservando su ruta y parámetros. PKCE conserva el verificador en esa instalación: un enlace iniciado en otro navegador o dispositivo debe fallar de forma segura.

No copiar enlaces de sesión, códigos ni tokens al PR, capturas públicas o consola. El receptor de Calori utiliza mensajes genéricos y no incorpora el enlace nativo al historial del WebView.

## Compilar y abrir

Los scripts reconstruyen el paquete antes de sincronizar; así no copian un `dist` web o un paquete con una configuración anterior. Los hooks validan el marcador del laboratorio y regeneran las excepciones HTTP de Debug para los hosts configurados. Release no recibe esas excepciones.

| Comando | Resultado |
| --- | --- |
| `npm run mobile:build` | TypeScript y Vite generan `dist-mobile` con la configuración explícita. |
| `npm run mobile:sync -- ios` | Reconstruye y sincroniza iOS. |
| `npm run mobile:sync -- android` | Reconstruye y sincroniza Android. |
| `npm run mobile:android` | Produce `android/app/build/outputs/apk/debug/app-debug.apk`. |
| `npm run mobile:ios` | En macOS produce `ios/build/simulator/Build/Products/Debug-iphonesimulator/App.app`. |
| `npm run mobile:open:android` | Abre el proyecto en Android Studio; ejecutar antes `npm run mobile:sync -- android`. |
| `npm run mobile:open:ios` | Abre el proyecto en Xcode; ejecutar antes `npm run mobile:sync -- ios`. |

Seleccionar el emulador/simulador correspondiente y ejecutar **Calori Lab**. Al cambiar entre iOS y Android, ajustar los dos orígenes públicos y ejecutar el script de esa plataforma nuevamente. Los scripts no solicitan ni generan certificados de publicación.

## Verificación de esta entrega

El 5 de diciembre de 2026 pasaron **32 pruebas focalizadas** de los cuatro archivos nuevos (`mobile-api`, `mobile-auth`, `native-supabase-fetch` y `mobile-lab-gateway`), sin omisiones. Durante la implementación también pasaron 60 regresiones de acceso público, 64 de store/navegación y 18 de los clientes de IA, objetivos y Paddle. La corrección de selección tras el dictado aprobó además 18 casos relacionados de `chat-view`. El build web de TypeScript/Vite terminó correctamente. El lint completo terminó sin errores y conservó sus avisos preexistentes.

Android completó `assembleDebug` con JDK 21 y SDK 36 en el host Linux. La inspección del paquete confirmó el identificador de laboratorio, los destinos locales y el bundle incluido. El manifiesto Release generado no incluyó las excepciones de red de Debug. iOS compiló, se instaló y abrió en el simulador de CI; la captura revisada muestra la pantalla de acceso. [Captura original y alcance de la comprobación](evidence/mobile-8a/README.md)

La comprobación automatizada distingue el código real del proveedor simulado:

- Las regresiones de transporte usan el puente nativo simulado para comprobar JWT, JSON, idempotencia, cabeceras, errores, cancelación, plazos y rechazo de destinos ajenos.
- Las pruebas de autenticación usan también el SDK real de Supabase con respuestas de Auth simuladas para verificar el desafío/verificador PKCE, el evento de recuperación y la repetición del callback. No equivalen a abrir un correo en iOS o Android.
- La prueba del gateway ejecuta el handler real de estado comercial contra un Auth local simulado. Comprueba autenticación, CORS local, ausencia de checkout y rechazo de salida de red. No restaura una base real ni sustituye el recorrido de cuenta.
- La CI móvil construye Android y el simulador de iOS con una **clave pública ficticia**, sin un backend. Sus artefactos sirven para verificar empaquetado y arranque; para iniciar sesión hay que recompilar con el laboratorio de la Mac. La captura del simulador documenta sólo ese arranque.

La ejecución y sus resultados se registran en el [PR #122](https://github.com/MateoLitrenta/calori-tracker/pull/122). Una compilación no se presenta como validación de login, correo o hardware. El host de implementación es Linux; la ejecución de Xcode corresponde a la CI macOS y a la Mac del proyecto.

### Recorrido en la Mac

Los resultados con backend local y las capturas por plataforma están en la evidencia. [Validación inicial en macOS](evidence/mobile-8a/local-macos.md) · [Cierre de usabilidad, persistencia y correo](evidence/mobile-8a/closeout-macos.md)

Para el recorrido de correo, abrí Mailpit en el navegador del simulador y tocá el enlace del mensaje nuevo con Calori cerrada. Si las URL del laboratorio tienen `127.0.0.1`, iOS Simulator comparte ese loopback con la Mac. En Android, `adb reverse tcp:54324 tcp:54324` y `adb reverse tcp:54321 tcp:54321` trasladan el buzón y Auth al loopback del emulador y permiten abrir el enlace original.

1. Instalar el paquete reconstruido con las claves públicas locales y comprobar acceso sin landing.
2. Registrar una cuenta sintética, abrir su confirmación local, completar onboarding y llegar a Inicio. Cerrar y reabrir la app para comprobar persistencia; salir e ingresar con otra cuenta para comprobar aislamiento.
3. Pedir recuperación desde la app, abrir el enlace con la app cerrada y luego con la app abierta. Verificar contraseña nueva, enlace vencido, código repetido y enlace originado en otra instalación.
4. Crear y leer un registro manual sintético. Consultar objetivos y pedir una respuesta de Coach simulada. Comprobar estados sin red y reintento sin duplicar escrituras.
5. Revisar teclado, áreas seguras, navegación inferior, formularios y retroceso Android. Registrar plataforma, versión y observación concreta de cada recorrido.

El acceso a Storage, la subida/visualización de fotos y avatares, cámara, galería y micrófono nativos no forman parte del contrato Auth/PostgREST de esta primera base. Deben adaptarse y verificarse antes de anunciar esas funciones en móvil. Tampoco se verificó aquí una entrega de correo externo real.

## Siguiente entrega

Después del recorrido de acceso y navegación, revisar los retoques estéticos dentro de la app instalada. Las siguientes entregas completan fotos/audio y sus permisos, pruebas en dispositivos, preparación comercial de producción e IAP, privacidad y operación del lanzamiento. Esos cambios podrán hacerse en PR separados y revisarse en Preview o laboratorio antes de publicar una nueva versión.
