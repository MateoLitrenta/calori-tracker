# Calori 8D.7A · Empaquetado interno de iOS Beta

El candidato parte del PR [#146](https://github.com/MateoLitrenta/calori-tracker/pull/146), commit `a6c56a17151f72940ee34cf4f7cd96d224980831`. Reutiliza el reenvío para cuentas provisionadas y el tratamiento de vencimiento comprobados en el laboratorio y deja la repetición física de Android en 8D.6B.3B. La activación de la membresía Apple Developer sigue pendiente, con soporte ya contactado. La firma, la publicación de AASA, el correo alojado en iPhone y TestFlight requieren pasos posteriores.

## Componentes reutilizados

| Componente | Aplicación en iOS Beta |
| --- | --- |
| Vite y `build/mobileDistribution.ts` | Bundle `dist-mobile-beta` con orígenes aprobados, huella de la clave publicable de Staging y ventas desactivadas. |
| Plan nativo de 8D.4C y empaquetado Android Beta | Copia aislada del proyecto, identidad verificable y asociación acotada al dominio Beta. |
| Proyecto Capacitor iOS de 8A | Escenas nativas, cámara, galería, permisos y runtime que usa el dictado existente. El proyecto de Lab sigue sirviendo al simulador de laboratorio. |
| Controlador PKCE, formulario y ciclo de vida compartidos | Confirmación, recuperación y restauración de sesión. El cliente se suscribe a `appUrlOpen` antes de leer `getLaunchUrl`. El controlador valida el retorno y deduplica el canje. |
| Adaptador HTTPS de 8D.4C/8D.6B | Contrato de los dos retornos y fallback fijo. El candidato Android existente sirve su propia asociación. El contrato AASA de este trabajo se genera localmente. |

[Fundación 8A](mobile-foundation-8a.md) · [Distribución 8B.1](mobile-distribution-8b1.md) · [Contrato PKCE 8D.4C](mobile-beta-auth-8d4c.md) · [Evidencia Android 8D.6B](mobile-beta-android-auth-8d6b.md)

## Contrato nativo y HTTPS

| Propiedad | Valor |
| --- | --- |
| Bundle ID / nombre visible | `app.caloritracker.beta` / Calori Beta |
| API / Auth Staging | `https://api-beta.caloritracker.app` / `https://lydxhwudfbfpcgftvrkp.supabase.co` |
| Entitlement `com.apple.developer.associated-domains` | `applinks:api-beta.caloritracker.app` |
| AASA | `https://api-beta.caloritracker.app/.well-known/apple-app-site-association` |
| Confirmación | `https://api-beta.caloritracker.app/mobile/auth/callback` |
| Recuperación | `https://api-beta.caloritracker.app/mobile/auth/recovery` |

El entitlement se limita al subdominio Beta. Las rutas exactas se expresan en `applinks.details[].components` de AASA y se revisan de nuevo en el controlador PKCE. `appIDs` contiene un identificador de aplicación y debe coincidir con el `application-identifier` firmado, formado por el App ID Prefix efectivo y el Bundle ID Beta. El Team ID se usa para seleccionar el equipo de firma. El prefijo se obtiene del perfil y de la firma, aunque ambos valores coincidan. El `Info.plist` Beta conserva App Transport Security y permisos nativos vigentes y elimina el esquema de URL privado de Lab. [Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains) · [Coincidencia del App ID Prefix](https://developer.apple.com/library/archive/qa/qa1879/_index.html)

En frío, `SceneDelegate` pasa las actividades de conexión a Capacitor, cuyo proxy entrega el retorno tras preparar los plugins. En caliente, el mismo proxy recibe `scene(_:continue:)`. El controlador compartido exige HTTPS, host y ruta exactos, valida la forma del retorno y necesita el verificador local de la instalación original. El WebView de iOS conserva la sesión y el verificador con la persistencia del SDK. La escritura privada nativa incorporada para Android corresponde a su implementación. La recuperación exige un canje, una sesión y una identidad coherentes. Ante un fallo sin sesión, una confirmación ya aplicada permite entrar con contraseña y una recuperación permite solicitar otro correo.

## Validación por entorno

| Entorno | Qué comprueba |
| --- | --- |
| Windows | Transformación del proyecto, `Info.plist`, ATS, entitlements, generación local de AASA, destinos aprobados, ausencia de recursos del laboratorio y claves privadas, regresiones del controlador y del formulario. |
| macOS CI / compilación sin firma | El job `ios-beta-unsigned-and-simulator` en `macos-26` muestra versiones de Xcode y SDK y comprueba el target y ajustes efectivos de Beta. El producto de simulador usa recursos sintéticos, sin credenciales ni servicios de Calori. |
| macOS CI / simulador | Instala y abre la app Beta de ensayo con su Bundle ID efectivo en un iPhone 17 Pro descartable. Los logs distinguen compilación y arranque. La app y la evidencia del smoke quedan en el runner. Los controles de lógica PKCE se ejecutan con proveedores simulados. |
| Mac / iPhone con firma | Confirma perfil, identidad y entitlement de la app firmada. Verifica AASA publicada bajo autorización, asociación en el teléfono, correo alojado y persistencia en iOS. |
| TestFlight | Requiere otro archivo firmado de distribución, registro App Store Connect, carga autorizada y verificación del binario instalado desde TestFlight. |

La compilación y el arranque de Calori Lab se verifican en su propio job. La prueba del simulador Beta acredita su empaquetado y arranque sintético. Apple Developer, Universal Links alojados y la instalación en un iPhone tienen controles de aceptación propios.

### Seguimiento de CI · 8D.7A.1

El primer intento de la ejecución `49324958514`, para `931234230c3689f9e4da2eeebb66b9899665af98`, aprobó distribución y Android. GitHub canceló los dos jobs macOS después de 15 min 01 s en cola. Ambos registraron cero pasos, cero tiempo de ejecución y `runner_id: 0`. Las anotaciones identificaron una falta de asignación de runners alojados y capacidad limitada en macOS ARM64. El repositorio es público y usa runners estándar. [Ejecución inicial](https://github.com/MateoLitrenta/calori-tracker/actions/runs/49324958514/attempts/1) · [Facturación de Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

Se reintentaron exclusivamente los dos jobs cancelados. Beta compiló sin firma con Xcode 26.6 y SDK de simulador 26.5. Se verificaron el Bundle ID efectivo `app.caloritracker.beta`, ATS, la configuración de plugins de Capacitor y los recursos web sintéticos aislados. El simulador siguió migrando datos en `com.apple.locationd.migrator` al vencer el límite de ocho minutos, antes de instalar Calori Beta. En una corrida previa el mismo runtime necesitó 7 min 35 s para quedar listo y casi 10 min para completar la prueba. [Log del reintento Beta](https://github.com/MateoLitrenta/calori-tracker/actions/runs/49324958514/job/151792054440) · [Arranque de referencia](https://github.com/MateoLitrenta/calori-tracker/actions/runs/49193348487/job/151333476157)

Los simuladores descartables disponen de 12 minutos para completar el primer arranque y el paso de Lab tiene 17 minutos para incluir instalación, apertura y captura. La prueba sigue exigiendo arranque completo, instalación, proceso activo y captura antes de acreditar el resultado. El [PR #153](https://github.com/MateoLitrenta/calori-tracker/pull/153) registra el SHA y los resultados de la corrida de cierre.

## Retoma en la Mac

### Preparar una copia para Xcode

1. Abrir un checkout limpio del SHA aprobado de 8D.7A. Verificar `git status --short`, `git rev-parse HEAD`, `node -v` (24), `npm -v` (11), `xcode-select -p`, `xcodebuild -version` (26 o posterior) y `xcodebuild -showsdks`. Ejecutar `npm ci`.
2. Preparar `mobile-beta.local` como JSON local e ignorado por Git. Los campos exactos son `channel` con `beta`, `apiOrigin` y `authOrigin` con `https://api-beta.caloritracker.app`, `supabaseUrl` con `https://lydxhwudfbfpcgftvrkp.supabase.co` y `supabasePublishableKey` con la clave `sb_publishable_` autorizada de Staging. Comprobar `git check-ignore mobile-beta.local`. El compilador verifica su huella. Una rotación requiere volver a revisar la huella aprobada. Mantener claves administrativas, SMTP, perfiles y claves privadas fuera del archivo y del build.
3. Ejecutar `npm run mobile:ios:beta -- --prepare-only`. La salida identifica el proyecto `ios/App/App.xcodeproj` de la copia temporal. Abrir **ese** proyecto en Xcode. `npm run mobile:ios:beta` compila el target de dispositivo sin firma para revisar su producto. `npm run mobile:ios:beta -- --verify-simulator` es el recorrido sintético separado, sin la configuración real de Staging.

### Identificar el equipo y preparar la firma cuando se autorice

1. Confirmar membresía **activa** del Apple Developer Program en Membership Details, rol y acceso al equipo de Calori. Cotejar el Team ID con **Xcode → Settings → Accounts**. Si aparece sólo un Personal Team o falta el rol requerido, esperar la activación o el acceso al equipo. [Team ID](https://developer.apple.com/help/glossary/team-id/)
2. En Certificates, Identifiers & Profiles → Identifiers, buscar un App ID **explícito** para `app.caloritracker.beta` antes de registrar uno. Reutilizarlo si pertenece al equipo correcto. Si falta, registrar ese identificador al aprobarse, habilitar **Associated Domains** y comprobar que el target `App` de la copia conserva `applinks:api-beta.caloritracker.app`, sin comodines ni modos alternativos. [Registrar un App ID](https://developer.apple.com/help/account/identifiers/register-an-app-id/) · [Habilitar capacidades](https://developer.apple.com/help/account/identifiers/enable-app-capabilities)
3. Emparejar y confiar en el iPhone interno en Xcode. Confirmar su UDID en privado y habilitar Developer Mode si iOS lo solicita. Para instalación de desarrollo, usar un certificado Apple Development vigente y un perfil iOS Development para el App ID explícito y el iPhone autorizado. Registrar el dispositivo sólo si falta. Si se autoriza firma automática, Xcode puede registrar el dispositivo y gestionar el perfil. Verificar los mismos datos después de generarlo. [Dispositivos registrados](https://developer.apple.com/documentation/xcode/distributing-apps-to-your-development-devices) · [Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device/)
4. En Signing & Capabilities del target `App`, seleccionar el equipo y perfil autorizados **en la copia aislada**. Usar el esquema `App` y seleccionar `Release` en el ajuste Run del esquema. Seleccionar el iPhone y ejecutar Product → Build For → Running. La elección de certificado y perfil pertenece a Xcode y al llavero de esa Mac. Mantener el proyecto original fuera de ese paso. [Ejecución en dispositivos](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices)

### Comprobar el producto firmado e instalarlo

Ubicar el `App.app` firmado mediante Products → Show in Finder. Ajustar `APP` a esa ruta y trabajar en una carpeta privada. Estos comandos inspeccionan la firma y el perfil sin volcarlos a la terminal.

```bash
umask 077
review=$(mktemp -d)
test -d "$APP" && test -f "$APP/embedded.mobileprovision" || exit 1
codesign --verify --strict "$APP" || exit 1
codesign -d --entitlements - --xml "$APP" > "$review/entitlements.plist" || exit 1
security cms -D -i "$APP/embedded.mobileprovision" > "$review/profile.plist" || exit 1
test "$(plutil -extract CFBundleIdentifier raw -o - "$APP/Info.plist")" = app.caloritracker.beta || exit 1
test "$(plutil -extract CFBundleDisplayName raw -o - "$APP/Info.plist")" = 'Calori Beta' || exit 1
signed_id=$(plutil -extract application-identifier raw -o - "$review/entitlements.plist") || exit 1
profile_id=$(plutil -extract Entitlements.application-identifier raw -o - "$review/profile.plist") || exit 1
test "$signed_id" = "$profile_id" || exit 1
APP_ID_PREFIX=${signed_id%.app.caloritracker.beta}
test "$signed_id" = "$APP_ID_PREFIX.app.caloritracker.beta" || exit 1
printf '%s\n' "$APP_ID_PREFIX" | grep -Eq '^[A-Z0-9]{10}$' || exit 1
plutil -extract 'com\.apple\.developer\.associated-domains' json -o - "$review/entitlements.plist"
```

Cotejar que ambos identificadores de aplicación sean iguales y terminen en `.app.caloritracker.beta`. Verificar localmente Team ID, expiración del perfil, identidad firmante, dispositivo registrado y autorización de Associated Domains en el perfil. El único dominio en la firma debe ser `applinks:api-beta.caloritracker.app`. Inspeccionar el `Info.plist` firmado para confirmar ATS sin excepciones y ausencia de `CFBundleURLTypes`. Confirmar que `public/calori-distribution.json` corresponde a Beta, a los retornos exactos y a ventas desactivadas. Registrar sólo versión, SHA, resultado y huellas públicas aprobadas. [Contenido de perfiles de aprovisionamiento](https://developer.apple.com/documentation/technotes/tn3125-inside-code-signing-provisioning-profiles)

Instalar el producto verificado desde Xcode → Devices and Simulators o Device Hub, en la lista de apps del iPhone emparejado. Abrir Calori Beta desde la pantalla de inicio y registrar el primer arranque. Para el ensayo en frío, cerrar el proceso después de iniciar la solicitud desde la app. Evitar desinstalar una copia que conserva el verificador o la sesión de ensayo. [Instalación en dispositivos](https://developer.apple.com/documentation/xcode/distributing-apps-to-your-development-devices)

### Preparar la publicación de AASA

Con el prefijo real cotejado en el producto firmado, generar la salida local en una carpeta privada. `CALORI_BETA_APPLE_APP_ID_PREFIX` es el prefijo público efectivo. El proceso mantiene AASA fuera del bundle y no prepara una implementación del servidor.

```bash
CALORI_BETA_APPLE_APP_ID_PREFIX="$APP_ID_PREFIX" node scripts/mobile/association-contract.mjs --prepare-ios > "$review/association.json"
node --input-type=module -e 'import { readFileSync } from "node:fs"; const { files } = JSON.parse(readFileSync(process.argv[1], "utf8")); const aasa = files["/.well-known/apple-app-site-association"]; if (!aasa) process.exit(1); process.stdout.write(JSON.stringify(aasa, null, 2) + "\n")' "$review/association.json" > "$review/aasa.json"
sudo swcutil verify -d api-beta.caloritracker.app -j "$review/aasa.json" -u https://api-beta.caloritracker.app/mobile/auth/callback
sudo swcutil verify -d api-beta.caloritracker.app -j "$review/aasa.json" -u https://api-beta.caloritracker.app/mobile/auth/recovery
```

Cotejar que `applinks.details` contiene únicamente el identificador firmado y las dos rutas, y que una ruta ajena como `/mobile/auth/other` queda fuera. Con aprobación separada, preparar un candidato del adaptador de Vercel Beta que sirva ese JSON, preserve Digital Asset Links de Android y los dos retornos, y conserve las restricciones de host, API y JWT. El origen debe servir AASA con TLS, `200 application/json` directo, accesible para el CDN de Apple, sin redirección ni autenticación en esa ruta. Registrar la asociación Android vigente y el despliegue previo para poder revertir. [Diagnóstico de Universal Links](https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links)

Después de una publicación autorizada, cotejar la respuesta directa y el JSON con la copia local y verificar la asociación en el iPhone. Contemplar la caché del CDN y del dispositivo.

```bash
curl --silent --show-error --fail --dump-header "$review/aasa-headers.txt" \
  --output "$review/aasa-hosted.json" https://api-beta.caloritracker.app/.well-known/apple-app-site-association
sudo swcutil dl -d api-beta.caloritracker.app
```

## Revisión de exposición y prueba en iPhone

La aceptación previa de registros cubrió el ensayo interno Android. Para iOS se requiere una revisión propia antes de solicitar correo alojado. Reusar los controles y evidencia de [8D.6B](mobile-beta-android-auth-8d6b.md#aceptación-acotada-del-riesgo-en-8d6b2) y repetir con marcadores sintéticos en las superficies específicas del nuevo recorrido. Comprobar Mail o el visor de Mailtrap, Safari y sus datos de navegación, Console/Xcode, diagnóstico de fallos del dispositivo y cualquier captura o telemetría del WebView. En Vercel Beta, cotejar acceso, parámetros, trazas, exportaciones y retención vigente. Identificar quién puede ver esas superficies y desactivar el seguimiento de enlaces del buzón de prueba. Los fallbacks mantienen `no-store`, `no-referrer` y HTML fijo. El borde, el navegador y los servicios de correo pueden haber recibido la URL antes de esas medidas. Conservar sólo evidencia saneada y pedir aceptación explícita del riesgo residual para la Beta interna iOS. Detener el ensayo ante un código reflejado, exportación fuera de control o canje sin verificador.

Tras aprobar asociación, revisión y correo, cotejar en **Staging** las dos Redirect URLs exactas que 8D.6B.2 registró, Site URL, plantillas, buzón y límites actuales de envío. Mantener cerradas las altas públicas y anónimas. Usar cuentas sintéticas independientes para confirmación provisionada pendiente y recuperación con cuenta confirmada. La solicitud se inicia desde el mismo iPhone que abrirá el mensaje. Preparar el buzón antes del reenvío y abrir el enlace original dentro de cinco minutos de la solicitud. El vencimiento de la solicitud PKCE y el del enlace de correo se observan por separado. [PKCE de Supabase](https://supabase.com/docs/guides/auth/sessions/pkce-flow)

| Caso físico | Criterio |
| --- | --- |
| Universal Link directo, marcador ficticio | Tocar ambas URLs exactas desde Mail o Notas en frío y en caliente. Beta recibe el enlace, Lab sigue separado y el marcador no habilita sesión. La comprobación directa no reproduce el 303 original de GoTrue. |
| Confirmación con correo real de ensayo, frío y caliente | «Reenviar confirmación» aparece en Beta con las altas cerradas, genera verificador en ese iPhone y mantiene respuesta neutra. Tocar el mensaje original, verificar el salto de Supabase a Beta, usuario correcto, un solo canje y persistencia tras cerrar y volver a abrir. |
| Recuperación con correo real de ensayo, frío y caliente | Solicitar y abrir desde Beta. Sólo el retorno verificado de la misma sesión habilita el formulario. Completar el cambio y verificar que la contraseña nueva permite entrar y la anterior falla. |
| Enlaces expirados o reutilizados | Registrar rechazo y ausencia de sesión nueva. Si el correo ya se confirmó, probar acceso por contraseña. Ante fallo de recuperación, solicitar un enlace nuevo desde la instalación que lo abrirá. |
| Verificador ausente, otro dispositivo o cambio de cuenta | Sin verificador, no se canjea el código. Un cambio de cuenta invalida el permiso de recuperación anterior. Validar una interrupción sin exponer tokens. |
| Safari, app ausente o elección de abrir en web | Verificar la guía fija de confirmación o recuperación y ausencia de canje web. Usar un teléfono de prueba sin esa app para el caso ausente. Un retorno mediante redirección puede pasar por el navegador, aunque el enlace directo abra la app. |
| Sesión y destinos | Verificar restauración tras arranque en frío y actualización firmada. Lab y Production quedan fuera de este flujo. Registrar API sintética, ventas desactivadas, aislamiento A/B y ausencia de tráfico ajeno al entorno. |

Para cada caso, guardar versión de iOS, compilación y resultado por fase (recepción, validación, canje, persistencia) sin URL, código, verificador, contraseña ni tokens. Si iOS deja el 303 en Safari, registrar el navegador/visor y la ruta aparente con el marcador ficticio y conservar el fallback. El resultado exacto del enlace original es condición de aceptación, también si funcionaron los enlaces directos. [Comportamiento en navegadores y redirecciones](https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links)

## TestFlight posterior

Después de la prueba interna en iPhone y con aprobación separada, preparar en App Store Connect el registro ligado a `app.caloritracker.beta`, validar acceso y roles, versión y número de build. Desde la copia aislada en Release, seleccionar dispositivo iOS genérico y usar Product → Archive con la firma y perfil de distribución autorizados. Revisar identificador, entitlement y destinos en el archivo y usar Validate App. Para el grupo interno usar TestFlight Internal Only, cotejar el build procesado y agregar sólo los usuarios internos autorizados. Repetir instalación, arranque y ambos recorridos en el build entregado por TestFlight. La invitación externa y la publicación en tienda requieren su propia revisión y autorización. [Distribución Beta con Xcode](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases) · [Testers internos](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers)
