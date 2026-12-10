# Calori 8D.1 · Preparación de beta móvil y staging

La preparación parte de `71fc939a22d3f20a04a11657626bdcf868851ed4`, merge del PR #132. Los destinos Beta y distribución final siguen sin aprobación. Los proyectos nativos y su CI empaquetan actualmente Calori Lab. Los orígenes públicos, las cuentas y las credenciales de pruebas se deciden en 8D.2 antes de activar el canal.

## Inventario comprobado en sólo lectura

| Servicio | Resultado |
| --- | --- |
| Vercel | `calori-tracker` es el proyecto Vite conectado a la web. Production figura READY para el merge #132. Sus dominios verificados incluyen `caloritracker.app`, `www.caloritracker.app` y `calori-tracker-tan.vercel.app`. La lista de entornos personalizados del proyecto está vacía. |
| Preview de Vercel | Se revisaron los seis Preview READY más recientes de 8C y 8B.2B mediante su SHA. Todos compilan el mismo módulo público de Supabase que Production. Las rutas web de IA, objetivos y estado comercial fijan ese origen en el servidor. Configurar otra clave en Preview no cambia por sí solo el destino. |
| Variables Vercel | Los metadatos muestran `SUPABASE_AI_SECRET_KEY`, límites técnicos de IA y objetivos con alcance Preview. `GEMINI_API_KEY` y `GEMINI_MODEL` figuran en Preview y Production. El inventario no comprueba valores, validez o equivalencia de credenciales. |
| Supabase | En el inventario autorizado, `calori` está activo en `us-east-2`. El proyecto público del código corresponde a Production. No aparece un proyecto Calori Staging autorizado y separado. |
| Calori Lab | Los scripts de 8A/8B empaquetan assets locales y validan los orígenes, el esquema de transporte, Auth y las excepciones HTTP de Debug. Cámara, galería, audio y Storage privado ya existen. |

Esta rama desactiva su propio despliegue automático en el repositorio Vercel. Las reglas de publicación de las otras ramas y las rutas de la web conservan su comportamiento. [Configuración Git de Vercel](https://vercel.com/docs/project-configuration/git-configuration)

## Arquitectura recomendada

**Un proyecto Supabase independiente y un proyecto Vercel separado para la API HTTPS de beta.** El proyecto Vercel dedicado sólo recibe variables de staging y un adaptador con las rutas aprobadas. Se puede compartir el equipo de Vercel sin compartir secretos de equipo con este proyecto. Una rama Preview del proyecto público tiene menor preparación administrativa, pero mantiene el riesgo comprobado del Supabase fijado al compilar. Un entorno personalizado ofrece variables y dominio propios en Pro o Enterprise. Para tener aislamiento equivalente necesitaría los mismos controles explícitos de origen, credenciales, código, protección y promoción. [Entornos de Vercel](https://vercel.com/docs/deployments/environments)

El distribuidor de API de 8D.1 está fuera del árbol público de rutas `/api`. La configuración revisada permanece vacía. En una entrega posterior, un adaptador del proyecto Vercel separado podrá exponer sólo `/api/ai/chat`, `/api/coach/goals`, `/api/foods/barcode` y `/api/commercial/status` y devolver 404 en las demás rutas. El estado comercial se autentica y permanece desactivado. El modo de ensayo contiene el egress a Supabase Staging y responde de forma sintética a IA y búsqueda de códigos.

El binario usa directamente el Supabase de staging para Auth con PKCE, lecturas/escrituras propias y Storage privado bajo RLS. La API verifica en Auth el JWT del proyecto autorizado y usa accesos administrativos sólo desde su propio servidor para cuotas y las operaciones que lo necesitan. Cualquier handler reutilizado debe resolver el origen y la credencial del mismo entorno por solicitud. La primera beta puede contestar IA de forma sintética y verificar cuotas técnicas sin tráfico a Gemini. No se conectan Paddle, RevenueCat ni webhooks. Los archivos de asociación de dispositivos se sirven en un host HTTPS estable elegido para beta. Ese host puede coincidir con el proyecto API separado si ambas rutas se aprueban juntas.

La primera publicación de un proyecto nuevo de Vercel usa su entorno `Production` interno. Las credenciales que reciba ese proyecto serán exclusivamente las de staging. Una protección de preview que redirige a login de Vercel no sirve para una app nativa ni para la descarga pública de los archivos de asociación. El API autentica cada operación de usuario y aplica controles de abuso propios. Los archivos de asociación y las páginas mínimas de retorno no contienen datos de sesión ni credenciales. [Primera publicación y variables de Vercel](https://vercel.com/docs/deployments/environments#first-deployment)

## Recursos y costos a aprobar

| Recurso | Referencia para decidir |
| --- | --- |
| Supabase dedicado | Free publica USD 0, hasta dos proyectos activos y pausa tras una semana de inactividad. Pro publica desde USD 25/mes y proyectos adicionales desde USD 10/mes. Confirmar cómputo, almacenamiento, egreso y disponibilidad en la organización elegida. Una cuenta Free pausada no es un backend estable para testers. [Precios de Supabase](https://supabase.com/pricing) |
| API HTTPS y host de enlaces | Vercel Pro publica USD 20/mes con crédito de uso incluido. Un proyecto separado en el equipo actual no implica por sí solo otro plan. Confirmar plan, asientos, consumo y límites para el uso de Calori. El proveedor de alojamiento y el host de enlaces se aprueban antes de crear dominios. [Precios de Vercel](https://vercel.com/pricing) |
| Correo | El SMTP predeterminado de Supabase limita destinatarios al equipo y tiene un cupo bajo. Para testers externos hace falta aprobar un SMTP de ensayo y dominio emisor, límites y costo. Mantener destinatarios de prueba y desactivar el seguimiento que reescribe enlaces de Auth. [SMTP de Supabase](https://supabase.com/docs/guides/auth/auth-smtp) |
| Dispositivos | iOS requiere equipo y firma autorizados para el método de instalación elegido. Apple publica USD 99/año para la membresía del programa, sujeto a región o exención. Android admite APK de prueba por instalación directa con firma separada. Play Console sólo corresponde si se decide distribución interna por Play y publica USD 25 de alta cuando aplica. [Apple Developer Program](https://developer.apple.com/programs/whats-included/) · [Registro de Google Play](https://support.google.com/googleplay/android-developer/answer/6112435) |

Los importes son referencias públicas en USD. Falta confirmar el costo incremental, impuestos, dominio, correo y presupuestos de capacidad. La fase inicial sintética no depende de contratar un proveedor de IA.

## Preparación de Supabase y API

1. Tras aprobar costo y región, crear un proyecto vacío distinto de `calori`. Usar el esquema reproducible y verificaciones del [procedimiento de base de staging](mobile-beta-staging-schema.md). Generar cuentas y archivos nuevos de prueba. No importar un respaldo de producción. Revisar tablas/RPC expuestos, Storage privado, permisos de servicio y la prueba con dos cuentas.
2. En Auth de staging, aprobar `Site URL`, los dos retornos HTTPS exactos, activación de correo, caducidad, limitación de solicitudes y plan de rotación. Probar con buzones controlados. El sitio de retorno no registra código, token, query ni fragmento. La política de Supabase Production no interviene.
3. Aprobar el proyecto Vercel aislado, registrar sus identificadores y los hosts, y revisar el adaptador con la lista de rutas cerrada. Confirmar que las claves publicables son del proyecto revisado y mantener las administrativas exclusivamente en el runtime del servidor. Antes de empaquetar, ejecutar un preflight negativo para origen, emisor y clave cruzados, además de un positivo de Auth y de cuota técnica.
4. Verificar que el API responda por HTTPS sin redirecciones ni bypass embebido, validez de JWT, estado comercial desactivado y ausencia de la ruta de eliminación real. Revisar logs, cuotas, topes de costos, expiración, corte y borrado de datos de prueba al finalizar.

### Configuración pública y privada

| Ámbito | Datos a aprobar |
| --- | --- |
| Build Beta | `mobile-beta.local` con `channel`, `apiOrigin`, `supabaseUrl`, `authOrigin` y `supabasePublishableKey`. La política versionada queda vacía hasta revisar los orígenes, el proyecto Supabase administrado canónico y la huella SHA-256 de la clave publicable. El sitio público y los hosts del Vercel actual se rechazan en Beta. Para la API y el enlace, elegí un host distinto del dominio raíz de Production y sus subdominios, o un host estable del proyecto dedicado. Nunca incluir JWT administrativos, clave de firma ni secretos de correo. |
| Runtime API | `CALORI_MOBILE_STAGING_ACK=synthetic-only`, `CALORI_MOBILE_STAGING_SUPABASE_URL`, `CALORI_MOBILE_STAGING_PUBLISHABLE_KEY`, `CALORI_MOBILE_STAGING_SERVICE_KEY`. Vercel aporta `VERCEL`, `VERCEL_ENV` y `VERCEL_PROJECT_ID`. La política del servidor exige el proyecto Vercel dedicado, el origen HTTPS, el Supabase y las huellas de claves revisados. La credencial administrativa se guarda sólo en el runtime del nuevo proyecto y la política revisada necesita actualización al rotarla. |
| Supabase Auth | `Site URL`, allowlist exacta de retornos, configuración de correo, cuota, caducidad y usuarios de pruebas. Las credenciales SMTP se guardan en el servicio de staging. |
| Asociación y firma | `CALORI_BETA_APPLE_TEAM_ID` y `CALORI_BETA_ANDROID_CERT_SHA256` son identificadores públicos. Después de aprobar destinos, `node scripts/mobile/association-contract.mjs` genera el contrato JSON en la terminal sin publicar nada. Profiles, private keys y keystores permanecen en el almacén de firma. |

## Auditoría funcional

| Recorrido | Dependencia para beta |
| --- | --- |
| Comidas, macronutrientes, actividad, agua, pasos, peso, Perfil y estadísticas | PostgREST con RLS, tablas de perfil y RPC de registros atómicos y macros con migraciones verificadas. Separación de usuarios en servidor y en caché del dispositivo. |
| Cámara y galería | Plugins y permisos nativos actuales. Confirmar cámara y selector en dispositivo físico, cancelación y revisión antes de guardar. Los archivos usan Auth y Storage del mismo proyecto. |
| Fotos privadas y avatares | Buckets `meal-photos` y `avatars` privados, políticas de propietario, límites y MIME vigentes. Probar subida, lectura, retiro, rechazo cruzado, vencimiento y cierre de sesión. |
| Código de barras | ZXing e ingreso manual existentes. La API requiere un producto sintético en la primera beta o una aprobación adicional para la búsqueda externa y sus obligaciones. |
| Entrenamientos, objetivos y Coach | RPC de objetivos, identidad y límites técnicos. Verificar alta, confirmación y contexto sintético antes de permitir proveedores reales. |
| Micrófono y dictado | Permisos de iOS/Android, captura en WebView y ruta de transcripción sintética. Confirmar voz en equipo físico, cancelación, segundo plano y edición sin envío automático. |
| Cuenta y pagos | 8C sigue limitado al laboratorio. El estado comercial de beta se mantiene desactivado. La vía pública de soporte permanece en la web. Beta informa la limitación y evita iniciar el flujo de eliminación del laboratorio o presentar la vía de cuentas Live como soporte de staging. [Eliminación de cuenta 8C](account-deletion-8c.md) |

## Enlaces, paquetes y pruebas físicas

La identidad propuesta es `app.caloritracker.beta` y el nombre visible **Calori Beta**. El bundle web se mantiene separado de Lab y de la distribución pública. El bundle se generará con `npm run mobile:build -- beta` sólo con destinos aprobados. Para el laboratorio siguen disponibles `npm run mobile:android` y `npm run mobile:ios`. Los empaquetadores nativos siguen produciendo Lab hasta incorporar perfiles Beta revisados, firma y dispositivos de prueba. No usar `server.url` remoto. El host de autorización estable debe admitir `/mobile/auth/callback` y `/mobile/auth/recovery` exclusivamente para el entorno Beta.

- **iOS**. Revisar bundle id, perfil de firma y Associated Domains. Publicar `/.well-known/apple-app-site-association` en el host aprobado con Team ID más bundle id y sólo las dos rutas.
- **Android**. Revisar el `applicationId`, manifiesto con App Links y `autoVerify`, y `/.well-known/assetlinks.json` para la identidad más huella de la firma que efectivamente tendrá el APK. Limitar el manifiesto a las rutas aprobadas y rechazar enlaces que no sean HTTPS en el receptor.
- Servir los dos JSON con HTTP 200, contenido JSON y sin redirección o sesión Vercel. Comprobar dominio, huella y firma contra el paquete antes de instalar. Probar correo de confirmación y recuperación con app cerrada y en segundo plano, caducidad, enlaces de uso único, sesión persistente, cierre y cambio de cuenta. Guardar evidencia sin enlaces, tokens ni contraseñas.

[Guía de distribución 8B.1](mobile-distribution-8b1.md) · [Apple Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains) · [Android App Links](https://developer.android.com/training/app-links/add-applinks) · [Supabase Auth para apps nativas](https://supabase.com/docs/guides/auth/native-mobile-deep-linking)

## Criterios para iniciar 8D.2

- Hay aprobación explícita del costo, región, proyecto Supabase, proyecto API, dominios, emisor de correo, firma y testers. La aprobación de Beta no incluye distribución pública.
- La base se ensaya desde cero, con dos usuarios aislados por RLS también en Auth, PostgREST y Storage reales de staging. La lista de destinos, credenciales, callbacks y operación de corte se revisa antes de desplegar.
- La API sólo acepta emisores y proyecto de staging. Quedan verificados los rechazos de Production, ventas y borrado real y una prueba de que el modo sintético no usa credenciales ni servicios de IA reales.
- Los paquetes Beta son independientes, identificables, sin excepciones de red local ni credenciales privadas. Los enlaces se asocian a la firma correcta y abren los retornos de ese canal.
- Un iPhone y un Android físicos completan Auth y los recorridos de mayor riesgo. La instalación, permisos y disponibilidad externa todavía no se pueden certificar en una compilación de Lab.

## Verificación de la preparación

- 1.200 pruebas locales aprobadas, sin omisiones, con PostgreSQL y PostgREST descartables. El nuevo contrato Beta se ensaya con configuraciones sintéticas e incluye el build web móvil en memoria. Los tests cubren destinos y claves cruzados, JWT de otro emisor, dependencia de verificación online, origen limitado para Auth y RPC, alias de Production, enlaces, y ausencia de rutas comerciales o de eliminación.
- El ensayo de esquema nuevo crea la base desde cero, comprueba A/B con RLS y revisa las políticas de fotos, objetivos, macros y cuotas. Usa PostgreSQL real y un contrato SQL para representar Auth y Storage. Las comprobaciones de correo y archivos del proyecto remoto quedan para 8D.2.
- Aprobaron TypeScript, el build web y lint. Calori Lab se compiló, se instaló y abrió en Android e iOS con orígenes locales y clave ficticia de compilación. Esto comprueba los empaquetadores y el arranque, y no equivale a instalar Beta ni a un ensayo con dispositivos físicos.
