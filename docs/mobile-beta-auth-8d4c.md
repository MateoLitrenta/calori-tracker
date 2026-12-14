# Calori 8D.4C · Retorno PKCE para la Beta interna

Para Android, el alcance y el orden de autorización vigentes están en [8D.6B](mobile-beta-android-auth-8d6b.md). Este documento conserva el diseño y la evidencia de 8D.4C.

La primera Beta usará Universal Links y Android App Links con PKCE. Se excluyen el OTP manual y la copia de TokenHash. El destino es exclusivamente `https://api-beta.caloritracker.app`. La configuración de distribución sigue cerrada con `approvedOrigins.beta = null`.

## Qué sucede al tocar el correo

1. La instalación que inició el flujo conserva el verificador local. Tras verificar el correo, GoTrue puede enviar un 303 con el código de autorización en la query. El SDK necesita ese código y el verificador para obtener una sesión. El [código PKCE de Supabase](https://supabase.com/docs/guides/auth/sessions/pkce-flow) sirve una vez durante cinco minutos. El plazo del enlace del correo es independiente.
2. La app exige la URL HTTPS exacta del canal. Rechaza destinos ajenos, parámetros duplicados o inesperados, fragmentos con credenciales y caracteres que el parser podría eliminar. Un enlace inválido no habilita el cambio de contraseña. Sólo una recuperación verificada con evento, dueño y sesión coherentes lo autoriza. Un cambio de cuenta invalida el permiso.
3. Si el navegador recibe el retorno, la página no canjea el código ni intenta transferirlo a otra instalación. Si el correo ya se confirmó, abrir Calori Beta e iniciar sesión con la contraseña elegida. Si falló la recuperación, solicitar otro correo desde «¿Olvidaste tu contraseña?» en el dispositivo que lo abrirá. Aplicar la misma pauta ante vencimiento, reuso, pérdida del verificador o apertura en otro dispositivo.

El [ensayo local de 8D.4B](mobile-beta-auth-8d4b.md) rechazó el canje en otro cliente sin verificador, el reuso del código (404) y el canje a los 310 segundos (422, `flow_state_expired`). Son resultados de GoTrue local. Las pruebas de Windows de esta etapa cubren el controlador, los contratos y el paquete compilado. No se repitió el laboratorio de correo ni se verificó la entrega alojada.

## Paquete local de revisión

Ejecutar `npm run beta:api:build -- --prepare-auth-links`. Genera una carpeta temporal sin huella de servicio y con las cuatro rutas de API inactivas (503). El comando rechaza combinar este modo con una huella. El paquete habitual de la API conserva sólo sus cuatro rutas. No desplegar el paquete de revisión.

| Ruta exacta | Respuesta prevista en la revisión |
| --- | --- |
| `/.well-known/apple-app-site-association` | 503 sin contenido hasta validar las identidades |
| `/.well-known/assetlinks.json` | 503 sin contenido hasta validar las identidades |
| `/mobile/auth/callback` | HTML fijo con indicación de inicio de sesión |
| `/mobile/auth/recovery` | HTML fijo con indicación para pedir otro correo |

El adaptador exige el proyecto Vercel Beta y su host estable. Rechaza candidatos y hosts alternativos para estas rutas. Sólo permite GET y HEAD. Las consultas reciben 400 y los retornos sin consulta reciben 200. HEAD omite el cuerpo. El HTML y los encabezados son independientes de los valores recibidos. No hay redirecciones, cookies, formularios, scripts, enlaces ni recursos externos. Se prueban `Cache-Control: no-store`, `Referrer-Policy: no-referrer` y CSP con `default-src 'none'`. El adaptador pasa al generador sólo la ruta, el método y la presencia de query. No imprime la URL.

## Política propuesta antes de habilitar el acceso

Limitar la prueba a participantes internos identificados, cuentas sintéticas y buzones controlados. El hosting, un proxy o el historial del navegador pueden conservar la URL completa. [Vercel documenta los parámetros de búsqueda en sus registros](https://vercel.com/docs/logs/runtime#request-details). El HTML y las cabeceras no borran una solicitud recibida. Un escáner de correo también puede consumir el enlace. PKCE limita el aprovechamiento del código aislado. La exposición conjunta del código y el verificador durante su vigencia comprometería esa protección.

- Antes de usar correo real de ensayo, comprobar con un marcador sintético único en cada ruta qué aparece en logs de acceso, funciones, trazas y exportaciones. Verificar también encabezados, cuerpo y ausencia de solicitudes secundarias. Registrar sólo el resultado y la política de retención, nunca una URL con secretos.
- Restringir lectores, minimizar retención, excluir las queries de telemetría propia y evitar reenviarlas a terceros o soporte. No adjuntar enlaces completos a informes, capturas o incidencias. Desactivar el seguimiento de enlaces del correo de prueba.
- Exigir aceptación explícita de la exposición residual y de los controles observados. Si hay exportaciones sin control, reflejo del código, canje sin verificador o se exige que el hosting nunca reciba la URL, mantener la Beta bloqueada. Revaluar antes de ampliar el grupo o usar datos personales.

## Secuencia posterior con autorización independiente

1. Generar los insumos con `node scripts/mobile/beta-native-plan.mjs` fuera del repositorio. Revisar `app.caloritracker.beta` y ambos filtros Android con `autoVerify`, host y rutas exactas. Android declara http y https para verificación, mantiene el tráfico en claro deshabilitado y acepta en Auth únicamente HTTPS. El namespace Java conserva las clases existentes. El perfil iOS utiliza el mismo bundle ID Beta y `applinks:api-beta.caloritracker.app`. No se alteran las identidades de Lab.
2. En la Mac comprobar Team ID, App ID Prefix efectivo de `application-identifier`, certificado y perfil con [Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains). No inferir el prefijo a partir del Team ID. Para Android tomar el SHA-256 del certificado de firma de la app entregada por Play o verificar el APK de distribución directa con `apksigner verify --verbose --print-certs`. Excluir firmas Debug y de subida.
3. Con ambos valores públicos cotejados, revisar la salida de `node scripts/mobile/association-contract.mjs --prepare` con `CALORI_BETA_APPLE_APP_ID_PREFIX` y `CALORI_BETA_ANDROID_CERT_SHA256`. Fijar las identidades revisadas en `beta-api/authLinks.ts` y someter a revisión separada un paquete conjunto con la API activa. Las identidades sintéticas existen sólo en pruebas. Validar ambas asociaciones por HTTPS con 200 JSON directo, sin redirecciones ni login, y mantener JWT, cuotas y protección de candidatos. [Digital Asset Links](https://developer.android.com/training/app-links/configure-assetlinks)
4. Sólo en Auth Staging (`lydxhwudfbfpcgftvrkp`) autorizar los dos retornos HTTPS exactos de la tabla, sin comodines. Comprobar plantillas de confirmación y recuperación, entrega SMTP al buzón controlado, límites y cuenta de prueba pendiente de confirmación. Mantener cerradas las altas públicas. Comprobar el 303 y la política de logs antes de autorizar destinos de compilación.
5. Tras otra aprobación, habilitar los destinos Beta y producir builds internos firmados. En Android ejecutar `adb shell pm verify-app-links --re-verify app.caloritracker.beta` y después `adb shell pm get-app-links app.caloritracker.beta`. Exigir `verified` para el dominio. En iPhone verificar el entitlement firmado y abrir ambos enlaces desde Mail. Ensayar en ambos sistemas con la app cerrada, abierta y ausente, enlace inválido, vencido y reutilizado, otro dispositivo, cambio de cuenta y recuperación interrumpida. Verificar que Lab no capture los enlaces.

Windows permite preparar y ensayar los contratos. CI usa una copia Android para procesar recursos y manifiesto Release, y valida los plist de revisión en macOS. Los binarios de CI siguen siendo de Lab. La firma, el aprovisionamiento y la instalación iOS en un iPhone corresponden a la Mac.
