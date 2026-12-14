# Calori 8D.6B · App Links y correo PKCE de Android Beta

## Estado para revisión

La base es el merge del PR #142, `60599aa2a7240343602a5b8fc5ad05f3a7feb88e`. Este cambio incorpora el estado que quedó en el [PR documental #143](https://github.com/MateoLitrenta/calori-tracker/pull/143). Los [dos hallazgos previos al lanzamiento](plan-visual-y-nutricion.md#arreglos-previos-al-lanzamiento-en-android) siguen registrados. La captura y el registro del ensayo físico siguen en el archivo privado.

El Samsung SM-A055M con Android 15 conservaba instalado `app.caloritracker.beta`. El APK local y el instalado coinciden en SHA-256 `51e406eb156c6d62439adc8c317e046b428d4bcfc0cca1a1e43f112b4b2f9d8f`. El APK valida las firmas v2 y v3 con un solo firmante. El manifiesto contiene dos filtros `autoVerify` para el host Beta y los paths exactos, con tráfico en claro y respaldos desactivados. El estado que devuelve Android antes de publicar es `1024`, un error definido por el verificador del dispositivo. Para aprobar se exige `verified`. [Verificación de Android App Links](https://developer.android.com/training/app-links/verify-applinks)

El APK actual ya puede iniciar una recuperación e interpretar los dos retornos. Para confirmar una cuenta provisionada con las altas cerradas, la misma instalación tiene que generar y guardar un verificador al solicitar el enlace. La interfaz del APK instalado sólo ofrece alta pública en esa pantalla. Esta rama reutiliza ese formulario en Android Beta para llamar a `auth.resend({ type: 'signup', ... })` con el retorno fijo. El campo solicita sólo correo y presenta el mismo acuse para cuentas ausentes, confirmadas y limitadas. Web, Lab e iOS conservan su acceso. Para probar la confirmación completa en el Samsung hace falta firmar e instalar el APK actualizado con la identidad existente. El Release local sin firma compiló y conserva paquete, destinos y filtros. El hallazgo de altas queda pendiente de la verificación física.

### Contrato de Android

El candidato sirve `/.well-known/assetlinks.json` sólo en `https://api-beta.caloritracker.app`. La relación es `delegate_permission/common.handle_all_urls`, el destino es `android_app`, el paquete es `app.caloritracker.beta` y la huella verificada es `A4:84:6A:6A:4C:FB:5E:A7:DA:08:62:1D:3C:93:8C:19:B2:6E:81:32:B6:8F:E8:2C:3C:DD:ED:AB:5F:42:DF:E6`. El alcance de los retornos se limita en el manifiesto y el cliente a `/mobile/auth/callback` y `/mobile/auth/recovery`. La asociación de Apple no forma parte del artefacto.

El adaptador valida host canónico, HTTPS y contexto Vercel del proyecto Beta antes de servir los tres endpoints públicos. `GET` y `HEAD` son los únicos métodos. La asociación responde con JSON directo. Los retornos entregan HTML fijo con `200` para la URL limpia y `400` para cualquier query. El cuerpo y las cabeceras resultan iguales en ambas situaciones. La CSP impide recursos, scripts, envíos de formularios y marcos. Se aplican `Cache-Control: no-store`, `Referrer-Policy: no-referrer` y `X-Content-Type-Options: nosniff`. El retorno carece de redirección, cookies, telemetría, formularios y solicitudes secundarias. El código nunca se usa en Vercel para canjear una sesión.

### Construcción del candidato

- `npm run beta:api:build -- --prepare-auth-links` genera un paquete de inspección con API inactiva. La construcción habitual con `--service-fingerprint-file` conserva sus cuatro funciones privadas.
- `npm run beta:api:build -- --with-android-auth-links --service-fingerprint-file <archivo-privado>` genera el candidato aislado con las cuatro funciones de API, Digital Asset Links y ambos retornos. La entrada privada contiene sólo la huella de la clave de servidor. Antes de un futuro despliegue, un operador debe cotejarla con la credencial vigente de Staging por el procedimiento existente. La clave se conserva exclusivamente en las variables de servidor de Vercel Beta. [Construcción y verificación de identidad](mobile-beta-api-8d2b.md)
- El paquete conserva JWT de Staging, RLS y CORS, cuotas de IA y reserva distribuida de barras. Commerce autenticado sigue respondiendo `enabled: false`. Los proveedores de Coach y barras siguen sintéticos. El dominio generado del candidato conserva SSO y sólo atiende las rutas privadas de API. Las asociaciones y retornos quedan reservados al dominio canónico de Beta.

## Auditoría remota de solo lectura

### Supabase Staging

El proyecto revisado fue `lydxhwudfbfpcgftvrkp`. Site URL era `http://localhost:3000` y la lista Redirect URLs estaba vacía. Las altas públicas y anónimas estaban cerradas, el proveedor Email activo y la confirmación obligatoria. Las dos plantillas enlazaban con `{{ .ConfirmationURL }}`. El panel mostraba el correo integrado y SMTP personalizado sin configurar. Supabase documenta dos envíos por hora por proyecto y destinatarios limitados al equipo para ese servicio. Las cuentas sintéticas previas A/B/C se usaron para pruebas con correo ya confirmado. La auditoría no acreditó un buzón controlado disponible para entrega. [Correo de Supabase Auth](https://supabase.com/docs/guides/auth/auth-smtp) · [URL de redirección](https://supabase.com/docs/guides/auth/redirect-urls)

Después de las autorizaciones indicadas abajo, agregar **sólo** estas dos entradas exactas a Redirect URLs, sin comodines. Mantener Site URL, plantillas, proveedores, expiración, límites y estado de altas actuales. Confirmar que la entrega al buzón autorizado funciona con el servicio actual. Si el buzón no es elegible, presentar aparte una alternativa con SMTP de prueba limitado a destinatarios controlados y seguimiento de enlaces desactivado.

- `https://api-beta.caloritracker.app/mobile/auth/callback`
- `https://api-beta.caloritracker.app/mobile/auth/recovery`

El operador provisionará una cuenta sintética pendiente mediante Auth Admin `createUser` con `email_confirm: false` y una contraseña introducida por el operador en privado. Verificará que siga pendiente y solicitará la confirmación desde ese mismo Android. Evitar iniciar el ensayo con invitaciones o enlaces generados por el operador, porque el verificador debe crearse en el dispositivo. Usar otra cuenta sintética confirmada para recuperación. Verificar que el 303 vuelva al path exacto y que el flujo hosted reproduzca el local antes de ampliar el ensayo.

### Vercel Beta y política de registros

El dominio canónico seguía en `dpl_4BNNrzuJPLanPf5ckMsWbqCV3FRp`, la referencia de reversión. La lista de miembros del equipo devolvió un Owner. La consulta de drains del proyecto Beta devolvió cero. El panel Traces mostraba ausencia de spans en esa ventana e indicaba configurar el trazado. La evidencia del visor confirma plan Pro. La retención base documentada es un día y Observability Plus amplía a treinta. La retención efectiva, los permisos de integraciones y las exportaciones ajenas a los drains configurados requieren un cotejo final por el operador. [Registros de Vercel](https://vercel.com/docs/logs/runtime#limits) · [Drains y formatos](https://vercel.com/docs/drains/reference/logs)

Con autorización separada para Vercel Beta, subir el candidato con `--prebuilt --prod --skip-domain` al proyecto `prj_RiSAhVeACi39ND2d3NQTLrUKQz4w` del equipo `team_69PooBaEaIT5Kd1mqaL87ztK`. Verificar identidad, SHA, READY, SSO del host generado y `401 unauthorized` de la API sin JWT después de SSO. Tras esa comprobación, asignar únicamente `api-beta.caloritracker.app` al candidato por el mecanismo de alias existente. Mantener DNS, SSO y variables. Usar la asignación de un alias explícito al candidato dentro del equipo Beta. [Alias de Vercel](https://vercel.com/docs/cli/alias) Comprobar TLS, JSON directo para Android, 404 para Apple, cabeceras de ambos retornos y autenticación, CORS y cuotas de las cuatro rutas existentes.

Antes de tocar Auth Staging o enviar correos, realizar esta comprobación de registros:

1. Enviar por HTTPS una petición limpia y otra con `?code=<marcador-ficticio>` distinto en cada retorno. Usar marcadores reconocibles sin material de sesión. Conservar sólo hora, ruta, identificador `x-vercel-id` si está disponible y resultado. La query debe dar `400`, con el mismo cuerpo y las mismas cabeceras que el `200` limpio. Comprobar en el navegador que la página no inicia solicitudes secundarias.
2. En el proyecto Beta localizar las peticiones por identificador o por intervalo, host y path. Inspeccionar **Request Details → Search Params**, logs de funciones, trazas, observabilidad de borde y firewall, y cualquier destino de exportación habilitado. Comprobar qué roles e integraciones pueden leerlos y su retención. Registrar únicamente presencia o ausencia del marcador por superficie y plazo observado.
3. Evitar exportar URLs completas y conservar las evidencias saneadas en privado. Dejar desactivado el seguimiento de enlaces del correo. El borde, el historial del navegador o un escáner de correo pueden recibir la URL antes del fallback. El código de autorización dura cinco minutos y se canjea una vez con el verificador local. Las cabeceras no eliminan la URL que el proveedor ya recibió. Solicitar la aceptación explícita del riesgo residual. Si aparece reflejo, canje sin verificador o destino de logs sin control, detener el ensayo. [PKCE en Supabase](https://supabase.com/docs/guides/auth/sessions/pkce-flow) · [Detalles de solicitud de Vercel](https://vercel.com/docs/logs/runtime#request-details)

## Aceptación acotada del riesgo en 8D.6B.2

La aprobación del 14 de diciembre de 2026 cubre la posible exposición de la query PKCE en Vercel Request Logs, con retención observada de 30 días, durante este ensayo interno de Android Beta en Supabase Staging con cuentas sintéticas y buzones controlados. Production y el lanzamiento público requieren una revisión y aprobación separadas. Mantener desactivado el seguimiento de enlaces y conservar sólo evidencia saneada. [Revisión previa al lanzamiento](plan-visual-y-nutricion.md#arreglos-previos-al-lanzamiento-en-android)

En 8D.6B.2 se agregaron las dos URLs exactas a Auth Staging y se releyó la lista después de guardar. Site URL quedó en `http://localhost:3000`. Se cotejaron proveedores, plantillas, límites, expiración de correo y altas cerradas. La organización de Staging muestra un solo buzón elegible para el servicio integrado. Se requiere resolver la entrega a dos direcciones controladas antes de iniciar el ensayo de correo. La reversión consiste en quitar únicamente las dos URLs agregadas.

## Correo de ensayo en 8D.6B.2A

Auth de `lydxhwudfbfpcgftvrkp` utiliza Mailtrap Email Sandbox Free en `sandbox.smtp.mailtrap.io:587` con STARTTLS. Se verificó que el Sandbox «Calori Staging» no tiene reglas de Auto Forward. Free admite 50 mensajes de prueba por mes, un Sandbox, un usuario, 10 mensajes almacenados a la vez y un envío cada 10 segundos. Las credenciales se ingresaron directamente en el panel de Staging. [Límites de Mailtrap](https://mailtrap.io/pricing/?tab=email-sandbox) · [Conexión SMTP](https://docs.mailtrap.io/email-sandbox/setup)

Al activar SMTP mediante el panel, Supabase sube automáticamente a 30 correos por hora. Se restableció el límite a 2 por hora y se verificó al recargar, con intervalo mínimo de 60 segundos. Los retornos exactos de 8D.6B.2 siguen siendo los autorizados. Se capturó un único mensaje neutro enviado directamente a Mailtrap mediante SMTP, a una dirección reservada. El HTML conservó el enlace ficticio exacto y carecía de píxeles de seguimiento. Después de la captura se comprobó nuevamente que Auto Forward no tenía reglas. La prueba con enlaces reales de GoTrue corresponde a 8D.6B.3. [Configuración del SMTP de Supabase](https://supabase.com/docs/guides/auth/auth-smtp)

Para revertir el transporte, desactivar SMTP personalizado en Staging y confirmar otra vez el límite de 2 por hora. Conservar Site URL, plantillas, proveedores, expiración, ambos retornos existentes y altas públicas y anónimas cerradas. Guardar en privado sólo los resultados saneados.

## Actualización en el Samsung

Se instaló el APK Android Beta de `1876fd3d7d146991320ffa00e5d7813569c2632e` sobre la versión anterior en el Samsung SM-A055M con Android 15. El SHA-256 del APK instalado coincidió con el artefacto aprobado. Android conservó el identificador de aplicación, la fecha de primera instalación y el directorio de datos. Inicio abrió con la sesión anterior tanto después de actualizar como tras terminar y volver a abrir el proceso. Datos y Perfil cargaron con esa misma sesión. App Links volvió a quedar `verified` para el dominio Beta. Perfil mostró que el servidor no asigna un plan comercial.

El ensayo HTTPS autenticado A/B, en el despliegue Beta `dpl_3ST5yxwYrZCFxwiUkRNxudoYbCtE` contra Supabase Staging, aprobó el acceso por contraseña, el estado comercial `enabled: false`, la lectura de objetivos y el Coach sintético. A y B devolvieron sólo sus propios objetivos, sin escrituras. Cada cuenta obtuvo cinco respuestas HTTP 200 del buscador de código de barras; la sexta fue HTTP 429 con `Retry-After: 60`. El límite global de 12 requiere una tercera cuenta y conserva la evidencia de 8D.3D. Sólo se cerraron las sesiones efímeras abiertas para el ensayo.

El bundle firmado contiene «Reenviar confirmación». La regresión enfocada del formulario pasó con un cliente de Auth simulado y el retorno exacto de Beta. Se preservó la sesión física vigente; la comprobación del formulario sin sesión en el teléfono queda en la matriz de 8D.6B.3. La evidencia saneada se conserva en privado. Quedan pendientes los recorridos completos de confirmación y recuperación mediante correo y las variantes de la matriz que sigue.

## Primer ensayo físico de correo en 8D.6B.3

El 14 de diciembre de 2026 se comprobó «Reenviar confirmación» en el Samsung SM-A055M con Android 15 y se pidió un correo desde la cuenta sintética pendiente. Mailtrap capturó un mensaje de Supabase Staging, con un enlace directo al verificador y retorno exacto de Beta. El correo usó PKCE y no incluyó píxeles de seguimiento ni recursos externos.

El operador tocó el botón original en el mismo teléfono. Calori Beta abrió con el proceso previamente cerrado. Staging confirmó el correo y emitió el código PKCE `email/signup`, pero la pantalla quedó en acceso y la cuenta no registró inicio ni sesión. La identidad y persistencia de la sesión de confirmación quedan pendientes. Con los metadatos saneados no se distingue si la app recibió un retorno utilizable, lo descartó o si falló el canje.

| Control | Resultado de esta etapa |
| --- | --- |
| Formulario de confirmación, entrega y confirmación en Staging | Aprobado en el teléfono y en servicios alojados |
| Arranque en frío, canje PKCE, identidad y persistencia | La app abrió. El canje quedó sin aprobar y no hubo sesión |
| Recuperación, contraseña anterior/nueva y reuso en Android | Pendiente. Se detuvieron los envíos tras el fallo de confirmación |
| Enlace vencido, verificador ausente, cambio de cuenta e interrupción | Evidencia aislada de laboratorio o pruebas locales. Pendiente el recorrido alojado desde el teléfono |
| Retorno web sin app | HTML alojado verificado con URLs limpias y marcadores ficticios. Pendiente el recorrido con correo real sin app |
| Aislamiento Lab/Production | Asociación y contrato aprobados. Pendiente el recorrido real de correo separado por canal |

Pasaron 24 pruebas locales de Auth nativa y transporte. Para investigar el bloqueo físico, distinguir si Android entregó el retorno, si el cliente lo aceptó y si el SDK completó el canje. Registrar sólo resultados de cada fase. El correo de ensayo ya quedó confirmado; la repetición del flujo inicial requiere acordar una identidad pendiente y un nuevo envío. El ensayo queda abierto y la integración espera el resultado de ambos recorridos reales.

## Vencimiento de la solicitud PKCE en 8D.6B.3A

Los metadatos del ensayo físico del 14 de diciembre de 2026 sitúan la creación del flujo `email/signup` a las 01:40:47 ART. Staging confirmó el correo y emitió el código a las 01:51:13. Registró el POST PKCE a las 01:51:16 y devolvió HTTP 422 `flow_state_expired`. Pasaron 627 segundos entre la solicitud y la emisión. El canje llegó a GoTrue, con el retorno procesado y un verificador presente en el cliente. El rechazo se debió al plazo del flujo. [Comprobación de vencimiento de GoTrue](https://github.com/supabase/auth/blob/v2.199.0/internal/models/flow_state.go#L193-L198)

Para `email/signup`, GoTrue 2.199.0 verifica el vencimiento a partir de la creación del flujo. El plazo de cinco minutos de la solicitud puede vencer mientras el correo todavía sirve para confirmar la dirección. En GoTrue y Mailpit locales, envejecer sólo el flujo sintético de confirmación a 627 segundos reprodujo el HTTP 303 que confirma el correo y el HTTP 422 al canjear desde un cliente recreado con el mismo verificador. Los controles frescos en frío y caliente devolvieron HTTP 200 y abrieron la sesión del dueño. El ensayo local con cliente recreado comprueba el SDK y la política de GoTrue.

En Android Beta, el texto antes y después de solicitar la confirmación pide abrir el enlace en el mismo teléfono dentro de cinco minutos de la solicitud. Si GoTrue devuelve `flow_state_expired`, Calori indica el vencimiento del acceso automático y ofrece iniciar sesión con contraseña si el correo ya se confirmó. Se conservan PKCE, el origen exacto, el almacenamiento nativo, la validación del retorno y el tratamiento de recuperación. El laboratorio verifica que un rechazo conserva la sesión vacía. El APK instalado de 8D.6B.2A requiere recompilación, firma con la identidad Beta y actualización antes de comprobar el aviso nuevo en el Samsung.

Para repetir el ensayo alojado, preparar una nueva cuenta sintética pendiente con altas públicas cerradas y dejar Mailtrap abierto en el Samsung antes de solicitar el correo. Iniciar la confirmación en el APK corregido, tocar una sola vez el botón original de Mailtrap dentro de los cinco minutos y verificar correo confirmado, éxito del canje, identidad y persistencia de sesión. Si se vence la ventana, registrar el estado y detener el reenvío. El aprovisionamiento, el nuevo envío y la recuperación quedan para sus autorizaciones y límites vigentes.

## Ensayo aislado y matriz física pendiente

En GoTrue 2.199.0 local con Mailpit y altas públicas cerradas se comprobó el rechazo del alta pública, el aprovisionamiento Admin pendiente, el reenvío con verificador local y los retornos de confirmación y recuperación con arranque frío y caliente simulados. Otro cliente sin verificador quedó sin sesión. El primer canje habilitó al dueño y un segundo canje recibió 404. El cambio de contraseña persistió y sólo se permitió una vez para la sesión verificada. El vencimiento del código a los 310 segundos ya se reprodujo en el ensayo local de [8D.4B](mobile-beta-auth-8d4b.md). Las pruebas de teléfono siguen condicionadas a la publicación, el correo de ensayo y las autorizaciones.

También aprobaron 141 pruebas enfocadas en acceso web, distribución, transporte nativo y API Beta, además de TypeScript, lint y build. El candidato combinado se construyó localmente, con siete rutas y sin claves privadas. El APK Release sin firma fue inspeccionado para confirmar sólo destinos Beta y Staging, ambos filtros y ausencia de credenciales privadas y recursos de laboratorio.

| Recorrido en Samsung | Criterio de aprobación |
| --- | --- |
| Verificación Android | Tras `adb shell pm verify-app-links --re-verify app.caloritracker.beta`, `adb shell pm get-app-links app.caloritracker.beta` muestra `verified` para el host Beta. |
| App abierta y cerrada | Tocar el enlace original en el buzón. La app correcta recibe el retorno una vez en primer plano y en arranque frío. |
| Confirmación | Cuenta provisionada pendiente. Solicitar desde Android Beta, abrir el correo en el mismo teléfono y verificar sesión del dueño y correo confirmado. |
| Recuperación | Solicitar desde el mismo teléfono. Abrir el correo, comprobar que sólo una verificación válida habilita el formulario, cambiar la contraseña y verificar acceso con la nueva. |
| Expiración y reutilización | Probar expiración del enlace y del código, luego repetir un enlace utilizado. La app no crea una nueva sesión ni habilita cambio de contraseña y permite solicitar otro enlace. |
| Otro dispositivo o pérdida del verificador | El código no se canjea fuera de la instalación inicial ni en una instalación que perdió su verificador. Para recuperación pedir un nuevo correo desde donde se abrirá. |
| Cambio de cuenta e interrupción | El permiso anterior se invalida al cambiar de cuenta. Tras interrupción, la pantalla de cambio sólo aparece si la sesión recuperada sigue siendo la misma. |
| App ausente o enlace abierto en navegador | Página estática con guía para iniciar sesión si se confirmó el correo o solicitar otra recuperación desde la app. Sin canje en el navegador. Usar otro dispositivo de prueba para el caso sin app antes de considerar desinstalar. |
| Aislamiento de Lab y Production | Lab conserva sus propios retornos y no captura enlaces Beta. Las rutas de la web pública no reconocen esos retornos. Cuotas, RLS y aislamiento de A/B se mantienen. |

## Reversión y aprobaciones

Si falla un control de activación, detener los envíos e invalidar en Staging las sesiones de ensayo afectadas mediante el procedimiento autorizado. Retirar sólo las dos entradas Redirect URLs añadidas y revertir cualquier ajuste de correo que se haya autorizado por separado. Restaurar **sólo el alias** `api-beta.caloritracker.app` al hostname previo `calori-mobile-beta-fp3k1mioc-mateolitrenta-gmailcoms-projects.vercel.app` mediante `vercel alias set <hostname-previo> api-beta.caloritracker.app --scope mateolitrenta-gmailcoms-projects`. Confirmar que el hostname corresponde a `dpl_4BNNrzuJPLanPf5ckMsWbqCV3FRp` antes de ejecutarlo. Verificar que la API anterior sigue autenticando, que las tres rutas públicas volvieron a 404, que Apple sigue sin publicarse y que el host generado conserva SSO. Android 15 puede conservar el estado de verificación en caché. En el equipo de prueba se debe volver a leer el estado y verificar tras la reversión. Evitar usar el estado del teléfono como única prueba del retiro de la asociación en el servidor.

Quedan tres decisiones independientes. Autorizar el candidato y el cambio de alias exclusivamente en Vercel Beta para la prueba con marcadores ficticios. Aceptar el riesgo de logs observado y autorizar los dos retornos y la cuenta sintética en Auth Staging. Aprobar el buzón y la firma e instalación interna del APK actualizado antes de las pruebas físicas completas. La publicación de iOS, DNS, Production, cobros y Gemini real quedan fuera de esta etapa.
