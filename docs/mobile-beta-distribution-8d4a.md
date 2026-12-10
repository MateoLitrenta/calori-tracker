# Calori 8D.4A · Preparación de distribución Beta

La API alojada ya aprobó el ensayo 8D.3D con cuentas sintéticas A/B/C, Supabase Staging `lydxhwudfbfpcgftvrkp` y el despliegue Vercel Beta `dpl_4BNNrzuJPLanPf5ckMsWbqCV3FRp` del SHA `bf526fbb1c0f41ebfb834dcb3685be725386a1d6`. 8D.4A deja preparados los contratos para los retornos y las dos plataformas. El canal Beta conserva `approvedOrigins.beta = null`. [API y alcance del despliegue](mobile-beta-api-8d2b.md) · [Despliegue revisado](https://vercel.com/mateolitrenta-gmailcoms-projects/calori-mobile-beta-api/4BNNrzuJPLanPf5ckMsWbqCV3FRp)

## Destino recomendado

Reutilizar `https://api-beta.caloritracker.app` en una activación posterior, con cuatro recursos públicos exactos y separados del dispatcher de API:

| Recurso | Función |
| --- | --- |
| `/mobile/auth/callback` | Retorno de acceso y confirmación a la app instalada. |
| `/mobile/auth/recovery` | Retorno de recuperación a la app instalada. |
| `/.well-known/apple-app-site-association` | Un único identificador de aplicación Beta de Apple y los dos paths exactos. |
| `/.well-known/assetlinks.json` | El paquete Beta de Android y la huella del certificado que firma el binario instalado. |

El mismo host usa el TLS y el proyecto Beta ya verificados. Un hostname dedicado permitiría aislar las reglas y el diagnóstico de Auth, con más configuración de dominio, TLS y asociaciones. La separación de hostname por sí sola conserva el riesgo de una query sensible. El artefacto desplegado hoy sólo empaqueta las cuatro rutas de API. Montar estos recursos requiere una modificación posterior del artefacto Beta y su propio ensayo. El candidato generado puede conservar SSO mientras los archivos de asociación son públicos en el dominio Beta aprobado. [Protección Standard de Vercel](https://vercel.com/docs/deployment-protection#standard-protection)

Los archivos de asociación deben responder `200` con JSON, TLS válido y sin redirecciones, cookies ni SSO. La app declara sólo los dos paths autorizados. La página de fallback preparada localmente usa texto fijo, CSP restrictiva, `Cache-Control: no-store` y `Referrer-Policy: no-referrer`. Los parámetros jamás se reflejan en la respuesta y la página carece de scripts, telemetría, redirecciones y enlaces que reenvíen el retorno. Los cuatro endpoints de API conservan JWT, CORS y cuotas del adaptador. [Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains) · [Android App Links](https://developer.android.com/training/app-links/configure-assetlinks)

## Bloqueo de Auth antes de publicar los retornos

El flujo PKCE de Supabase devuelve `code` en la query al completar la verificación por correo. Si el dispositivo no intercepta el Universal Link o App Link, el navegador envía esa query a Vercel. Vercel documenta que los parámetros de búsqueda pueden verse en los detalles de las solicitudes. En ese punto ya es tarde para que el HTML, una redirección o una política de referrer impidan que el proveedor reciba el código. PKCE protege el canje con el verificador local. El requisito de evitar exposición en el retorno web exige resolver también el transporte. [Flujo PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) · [Implementación de Auth](https://github.com/supabase/auth/blob/master/internal/api/verify.go) · [Registros de Vercel](https://vercel.com/docs/logs/runtime#request-details)

Conservar PKCE en Calori Lab y en el cliente nativo. El SDK crea el verificador local y el controlador hace el canje únicamente para los retornos exactos del canal. El cambio de contraseña requiere el evento de recuperación del SDK y la misma sesión. Android mantiene las claves de Auth y del verificador en su almacenamiento nativo por proyecto, dentro del sandbox de la app. iOS conserva el almacenamiento del SDK en el contexto WebView de su app. El identificador separado de Beta y la URL de Staging aíslan estos datos de la instalación Lab y de la web pública.

Para un primer ensayo interno, la opción recomendada es un enlace fijo al retorno exacto, sin query ni fragmentos, con la cadena `{{ .TokenHash }}` separada como texto del correo. La persona la ingresa sólo en Calori Beta, en el dispositivo que inició el flujo. En el código publicado de GoTrue, los correos iniciados con challenge reciben una cadena con prefijo `pkce_` que coincide con el parámetro de verificación de la URL estándar. El siguiente candidato debe comprobar esa semántica con GoTrue local y luego con Staging autorizado. [Plantillas de correo](https://supabase.com/docs/guides/auth/auth-email-templates) · [Generación de tokens en GoTrue](https://github.com/supabase/auth/blob/master/internal/api/mail.go#L304-L407)

La app debe exigir el prefijo recibido, conservar el tipo de flujo local y consultar por HTTPS sólo el verificador de Staging con el tipo y el retorno exactos. La solicitud nativa no debe seguir la redirección. La app debe validar el `303 Location` en memoria y pasar el código al canje existente con el verificador local, sin abrir la URL ni registrar su valor. Preparar esa operación aislada en una entrega posterior y conservar la política general de rechazo de redirecciones del transporte móvil. Verificar en iPhone y Android que el código sea de un solo uso y que otra instalación no pueda completar el canje. Los enlaces de administración sin PKCE quedan fuera de este flujo. [Recepción de la verificación en GoTrue](https://github.com/supabase/auth/blob/master/internal/api/verify.go) · [Capacitor HTTP](https://capacitorjs.com/docs/v8/apis/http)

Un fragmento podría mantener la cadena fuera de la solicitud HTTP, pero la dejaría visible en la URL y potencialmente en el historial si el enlace se abre en el navegador. El enlace fijo y la verificación dentro de la app evitan ambas exposiciones. La página estática no recibe ni solicita esa cadena. El transporte nativo y las plantillas remotas quedan pendientes de un ensayo separado.


## Identidad, firma y capacidades

- **iOS.** `app.caloritracker.beta` y `applinks:api-beta.caloritracker.app`. Confirmar el Team ID y el prefijo del Application Identifier de la identidad que se firmará. En AASA publicar el prefijo efectivo y el bundle ID exacto. El perfil autorizado debe incluir Associated Domains, la firma correspondiente y, cuando aplique, el dispositivo de ensayo. Una app de simulador sin firma sólo comprueba compilación y arranque. [Identificador en AASA](https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links) · [Programas de Apple](https://developer.apple.com/support/compare-memberships/)
- **Android.** `app.caloritracker.beta`, actividad principal y dos intent filters verificados con path exacto. Las declaraciones de esquema del manifiesto necesarias para la verificación de Android son metadatos de intents. Beta mantiene cleartext desactivado y el parser del retorno admite sólo las URL HTTPS exactas. Publicar la huella SHA-256 de quien firma el APK instalado. Si el canal usa Play App Signing, usar su certificado de firma de aplicación y no el de subida. No reutilizar un certificado debug para habilitar App Links Beta. [Filtros de Android](https://developer.android.com/training/app-links/add-applinks) · [Verificar App Links](https://developer.android.com/training/app-links/verify-applinks)
- **Capacidades.** La configuración conserva la cámara, el selector de una foto, el micrófono y el manejo de cancelaciones que Calori Lab ya usa. La propuesta de distribución mantiene ATS, cleartext desactivado y sin permisos de almacenamiento amplios. Las fotos privadas siguen usando Storage de Staging, JWT y las políticas del propietario. Revisar firma, permisos, carga y lectura con dos cuentas en equipos físicos antes de entregar una Beta instalable. [Cámara y galería](mobile-media-8b2a.md) · [Dictado](mobile-dictation-8b2b.md)

## Preparación local y estado de firma

```sh
node scripts/mobile/beta-native-plan.mjs
```

El comando imprime un directorio temporal con `native-plan.json`, el manifiesto y los recursos Android, el Info.plist, el entitlement y el xcconfig de iOS. Son entradas para revisión sin firma ni configuración de servidor. Los proyectos Lab mantienen sus archivos originales. El perfil de distribución seguirá cerrado hasta que la configuración Beta separada se conecte en una activación posterior.

Con el prefijo de aplicación de Apple y la huella Android verificados, la vista previa de los dos JSON de asociación se genera con sus identificadores públicos. Las variables son valores verificados por el operador, sin contraseñas ni material de firma.

```sh
CALORI_BETA_APPLE_APP_ID_PREFIX="$apple_app_id_prefix" \
CALORI_BETA_ANDROID_CERT_SHA256="$android_signing_sha256" \
node scripts/mobile/association-contract.mjs --prepare
```

La Mac tiene Xcode 26.6 y simulador iOS 26.5. El llavero no presentó identidades de firma válidas y no se encontraron perfiles locales. El portal Apple redirigió al inicio de sesión, por lo que sigue pendiente confirmar el Team ID, el prefijo firmado, el App ID explícito y la capacidad. En Android están disponibles JDK 21 y SDK 36. No se encontró un certificado Beta verificable. Para cotejar la huella del instalador autorizado, usar `apksigner verify --print-certs` con Build Tools oficial. Confirmar Team ID en Membership Details y el identificador en Certificates, Identifiers & Profiles. No crear perfiles ni certificados en esta etapa.

## Cambios de Auth para una activación posterior

La consulta de sólo lectura del panel de Staging encontró `Site URL` en `http://localhost:3000`, lista de retornos vacía, altas públicas y anónimas cerradas y confirmación de correo activa. Confirmación y recuperación usan `{{ .ConfirmationURL }}`. SMTP personalizado está desactivado. El envío integrado de Supabase sólo admite destinatarios del equipo y actualmente se limita a dos mensajes por hora. A/B/C usan direcciones sintéticas sin buzón. Hace falta un buzón de ensayo autorizado y, para confirmación con altas cerradas, una cuenta sintética sin confirmar preparada por el operador. Queda por comprobar el reenvío iniciado en el cliente con PKCE en la versión alojada. [SMTP de Supabase](https://supabase.com/docs/guides/auth/auth-smtp) · [Reenvío en GoTrue](https://github.com/supabase/auth/blob/master/internal/api/resend.go#L115-L127)


- Verificar el `Site URL` de Staging como fallback aislado y conservar el registro público cerrado. No usar el origen Beta como `Site URL` si la política requiere que sólo se acepten dos paths. La comprobación de GoTrue acepta otros paths del origen de `Site URL` antes de evaluar la allowlist. [Validación de redirect de GoTrue](https://github.com/supabase/auth/blob/master/internal/conf/configuration.go)
- Una vez aprobado el transporte del retorno, revisar con el operador las entradas exactas `https://api-beta.caloritracker.app/mobile/auth/callback` y `https://api-beta.caloritracker.app/mobile/auth/recovery`. Revisar confirmación, recuperación, expiración, plantillas, remitente y entrega sólo a cuentas de ensayo. No abrir registros públicos para crear fixtures. Conservar el inicio explícito en el dispositivo, la separación por canal y la protección contra reutilización. Las entradas son propuestas para Staging y no se aplican en este PR. [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
- Verificar el flujo real en iPhone y Android, incluidos app abierta/cerrada, navegador sin app, enlace vencido o repetido, flujo iniciado en otro dispositivo, cancelación y cambio de cuenta. Confirmar que se mantengan JWT, RLS, cuotas, fotos privadas y estado comercial deshabilitado.

## Validación local

- TypeScript y build web aprobados. Lint terminó sin errores y mantuvo las advertencias existentes.
- Aprobaron 93 pruebas de distribución, Auth PKCE y aislamiento, API Beta, Storage privado, fotos, esquemas y cuota distribuida, con servicios de prueba y PostgreSQL/PostgREST desechables. Los contratos de asociación usaron identificadores ficticios únicamente como datos de prueba.
- Calori Lab compiló sin firma con Xcode 26.6 y abrió en iPhone 17 Pro Simulator con iOS 26.5. El arranque usó los valores sintéticos de compilación. El ensayo no valida Universal Links, correo ni autenticación en un teléfono físico.
- Android Lab avanzó hasta Gradle. La primera ejecución encontró metadatos ausentes de su caché. Con una caché aislada, Gradle identificó que faltaban la instalación completa y la aceptación de licencias de Android SDK Platform 36 y Build Tools 35.0.0 en el SDK local. La CI de Lab ejecuta Android en su runner preparado.
- Los archivos nativos de Beta se generaron en un directorio temporal. El canal conserva el bloqueo de compilación y las cuatro rutas de la API alojada conservaron su configuración.

## Orden de activación

1. Revisar y aprobar el transporte de los retornos y las identidades de firma. Verificar que el origen de Auth propuesto quede limitado a Staging.
2. Tras autorización separada, servir únicamente los recursos públicos aprobados en el proyecto Vercel Beta. Probar sus tipos, respuestas, TLS, ausencia de SSO y redirecciones. Repetir 401 sin JWT, CORS y la protección del candidato generado. Verificar los archivos con los certificados del binario de prueba.
3. Tras la revisión de Auth, aplicar sólo la configuración Staging aprobada y verificar envío y retorno. Aprobar después el par API/Staging y el origen Auth en la política de distribución. Preparar las configuraciones nativas de Beta y firmar de forma interna.
4. Instalar de forma interna en dos teléfonos de ensayo y comprobar los recorridos anteriores. Conservar el canal Lab separado y registrar evidencia sin secretos. Publicar en tiendas requiere su propia autorización.

La opción del mismo host no requiere dominio ni servicio nuevo. El certificado, provisioning, membresía o firma de un canal pueden requerir habilitación de cuentas o costos según el programa de distribución. Esta etapa no contrata servicios ni habilita pagos.
