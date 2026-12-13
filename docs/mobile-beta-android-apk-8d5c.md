# 8D.5C · Primera instalación directa de Calori Beta

El comando `npm run mobile:android:beta` arma un APK Release sin firmar en una carpeta temporal privada. Usa el bundle Beta validado y sincroniza Capacitor dentro de esa carpeta. Copia los archivos nativos versionados, excluye las fuentes Debug y regenera los assets. El comando exige que Beta tenga destinos aprobados antes de compilar. El flujo de Calori Lab sigue en `npm run mobile:android`.

## Identidad y respaldo por aprobar

1. Reservar `~/Calori/Signing/Android/Beta/` en la Mac con FileVault y un medio externo. En Utilidad de Discos elegir **Archivo → Nueva imagen → Imagen vacía**, APFS, cifrado AES-256 y formato de lectura y escritura. Guardar la imagen en el medio externo. Guardar dos contraseñas aleatorias distintas en el gestor personal, una para el almacén y otra para la imagen. Conservar el acceso al gestor desde otro dispositivo.
2. Tras aprobar el mecanismo, generar una única identidad en Terminal privada. Usar JDK 21 completo. Ingresar la contraseña sólo en el prompt interactivo.

   ```sh
   umask 077
   signing_dir="$HOME/Calori/Signing/Android/Beta"
   mkdir -p -m 700 "$signing_dir"
   keystore="$signing_dir/calori-beta.p12"
   if [ -e "$keystore" ] || [ -L "$keystore" ]; then
     printf '%s\n' 'Ya existe una identidad en la ruta. Verificá el respaldo y el certificado.'
   else
     keytool -genkeypair -storetype PKCS12 -keystore "$keystore" \
       -alias calori-beta-internal -dname 'CN=Calori Beta Internal' \
       -keyalg RSA -keysize 3072 -sigalg SHA256withRSA -validity 10958
   fi
   ```

3. Verificar con `keytool -list -v -storetype PKCS12 -alias calori-beta-internal -keystore "$keystore"`. Registrar alias, tipo PrivateKeyEntry, vigencia y SHA-256 del certificado. Guardar además el checksum del archivo obtenido con `shasum -a 256 "$keystore"` en un registro privado. Copiar el almacén a la imagen montada y expulsarla.
4. Volver a montar la imagen desde el medio independiente. Restaurar a un directorio privado distinto, comparar el checksum y abrir esa copia con `keytool`. Crear un JAR descartable con un archivo de texto, firmarlo con `jarsigner -keystore <copia> <jar> calori-beta-internal`, ejecutar `jarsigner -verify <jar>` y cotejar el certificado mediante `keytool -printcert -jarfile <jar>`. Un certificado autofirmado de Android puede producir avisos de confianza en Java. La huella del firmante y la verificación criptográfica deben coincidir. Desmontar el medio y guardar sólo la copia cifrada independiente. Si se pierde la copia principal, repetir la verificación antes de restaurarla en la ruta original.

## APK e instalación tras autorizar Beta

Preparar JDK 21, SDK 36, Build Tools 35.0.0 y Platform Tools en la Mac. Autorizar por separado el destino exacto y la huella de la clave publicable de Supabase Staging `lydxhwudfbfpcgftvrkp` mediante el contrato existente. Proveer `mobile-beta.local` con `channel: beta`, `apiOrigin` y `authOrigin` en `https://api-beta.caloritracker.app`, `supabaseUrl` de Staging y su clave publicable. El contrato comprueba la huella, el proyecto y los orígenes.

1. Ejecutar `npm run mobile:android:beta` y guardar la ruta que imprime. Antes de firmar, inspeccionar el APK con `aapt dump badging`, `aapt dump xmltree <apk> AndroidManifest.xml` y `unzip -Z1 <apk>`. Exigir paquete `app.caloritracker.beta`, ausencia de `application-debuggable`, backup desactivado, cleartext desactivado y los dos filtros exactos del host Beta. Revisar `assets/capacitor.config.json` y `assets/public/calori-distribution.json`. Debe aparecer el bundle Beta con su destino aprobado y quedar fuera el marcador de Lab, las excepciones de red Debug, el origen y la clave web de Production y las claves privadas. La biblioteca puede contener URLs de documentación y constantes de desarrollo. Cotejar el destino efectivo y el contenido del bundle con las pruebas de distribución.
2. Alinear mediante `zipalign -P 16 -f -v 4 <unsigned.apk> <aligned.apk>` y comprobar con `zipalign -c -P 16 -v 4 <aligned.apk>`. Firmar con `apksigner sign --ks "$keystore" --ks-key-alias calori-beta-internal --out <beta.apk> <aligned.apk>`. Usar sólo el prompt de contraseña. Ejecutar `apksigner verify --verbose --print-certs <beta.apk>` y cotejar el único firmante con la huella restaurada. Repetir la inspección del paquete sobre el artefacto final.
3. Con un Android de prueba autorizado y seleccionado por serie, instalar mediante `adb -s <serie> install <beta.apk>`. Una actualización de una instalación previa requiere la misma identidad. Verificar apertura y coexistencia con Calori Lab. Esta instalación directa prescinde de Google Play Console.

## App Links y correo de Staging

Tras comprobar la huella, preparar la propuesta local con `CALORI_BETA_ANDROID_CERT_SHA256=<huella-publica> node scripts/mobile/association-contract.mjs --prepare-android`. Publicarla requiere autorización separada y revisar el despliegue conjunto del adaptador conforme a [8D.4C](mobile-beta-auth-8d4c.md). Verificar HTTP 200 JSON directo en `https://api-beta.caloritracker.app/.well-known/assetlinks.json` con el paquete y la huella del APK instalado. Ejecutar `adb shell pm verify-app-links --re-verify app.caloritracker.beta` y consultar `adb shell pm get-app-links app.caloritracker.beta` hasta observar `verified` para ese host.

En Staging, verificar el remitente SMTP, un buzón controlado y las plantillas de confirmación y recuperación. Tras autorización agregar los dos destinos exactos `https://api-beta.caloritracker.app/mobile/auth/callback` y `https://api-beta.caloritracker.app/mobile/auth/recovery`, manteniendo cerrado el registro público. Comprobar la entrega, el salto HTTPS y la política de registros con un marcador sintético antes del correo real de ensayo. Probar por separado confirmación y recuperación desde el correo, tanto con la app abierta como cerrada. Iniciar y terminar cada flujo en el mismo teléfono para conservar el verificador PKCE. Revisar también vencimiento, reuso y apertura en otro dispositivo. Si falla la apertura tras confirmar, probar inicio de sesión normal. Si falla durante recuperación, pedir un enlace nuevo desde el teléfono.

Para iPhone quedan pendientes la cuenta Apple Developer, el Team ID y App ID Prefix efectivos, Apple Development, un perfil que incluya al dispositivo, Associated Domains y la prueba de Universal Links en el equipo físico.

Referencias oficiales. [Firma del APK](https://developer.android.com/tools/apksigner) · [Verificación de App Links](https://developer.android.com/training/app-links/verify-applinks) · [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) · [SMTP](https://supabase.com/docs/guides/auth/auth-smtp) · [Discos cifrados](https://support.apple.com/guide/disk-utility/dskutl11888/mac)
