# 8D.5A · Firma interna de Android Beta

La instalación directa utilizará `app.caloritracker.beta` y `https://api-beta.caloritracker.app`. Una actualización sobre una instalación existente necesita una firma compatible. Conservar la identidad durante toda la prueba. Lab usa `app.caloritracker.lab` con firma Debug. La futura aplicación comercial utilizará `app.caloritracker` con su propia política de firma.

## Estado y límites de la compilación

El plan que genera `node scripts/mobile/beta-native-plan.mjs` es una revisión de archivos sin firma. Rechaza ajustes explícitos de firma, herencia de Debug, variantes de paquete y permisos de depuración o backup en las plantillas. Son controles de regresión de las plantillas conocidas. También hay que inspeccionar el artefacto final.

`npm run mobile:android` genera Calori Lab Debug. El sync actual regenera recursos y configuración de Lab. Cambiar únicamente el applicationId o firmar ese APK daría un paquete incorrecto. La copia de revisión de CI tampoco sirve para distribuir. `approvedOrigins.beta` sigue en null y el build Beta se detiene antes de leer la configuración local.

## Herramientas aisladas en Windows

En una PowerShell nueva del equipo preparado, ejecutar desde la raíz del repositorio lo siguiente. Al cerrar la ventana se descartan los cambios de entorno.

```powershell
. "$env:LOCALAPPDATA\Calori\Android\Enter-CaloriAndroid.ps1"
java -version
keytool -version
adb version
apksigner.bat version
.\android\gradlew.bat --version
node scripts/mobile/beta-native-plan.mjs
node --test tests/mobile-distribution.test.mjs
```

El perfil es local y no contiene credenciales. Para reproducirlo en otro equipo usar el [ZIP de Temurin 21](https://adoptium.net/installation/archives/) x64 verificado y las [herramientas oficiales de Android](https://developer.android.com/studio#command-line-tools-only). Dentro de `%LOCALAPPDATA%\Calori\Android` se asignan `JAVA_HOME` a `jdk-21`, `ANDROID_HOME` a `sdk`, `ANDROID_USER_HOME` a `android-user` y `GRADLE_USER_HOME` a `gradle`. Añadir al PATH de esa sesión los binarios de Java, Platform Tools, Build Tools 35.0.0 y Command-line Tools. Instalar únicamente los paquetes estables `platforms;android-36`, `build-tools;35.0.0` y `platform-tools`. Usar el wrapper Gradle 8.14.3 del proyecto con AGP 8.13.0 y Capacitor Android 8.6.3.

## Detenerse antes de crear una identidad

1. El informe histórico de [8D.4B](mobile-beta-auth-8d4b.md) no encontró un certificado Android Beta verificable en la Mac. Falta comprobar el estado actual de esa máquina, los discos externos, los respaldos y las referencias del gestor de contraseñas. Ejecutar localmente la búsqueda siguiente sin copiar salidas privadas a chats o informes. Si hay carpetas sin acceso, revisarlas con el titular.

   ```sh
   find "$HOME" -type f \( -iname '*.jks' -o -iname '*.keystore' -o -iname '*.p12' -o -iname '*.pfx' -o -iname '*.pkcs12' -o -iname 'keystore.properties' -o -iname 'key.properties' \) -print
   ```

2. Si hay una candidata de Calori, abrirla sólo en una consola privada con `keytool -list -v -keystore <ruta>`. Dejar que keytool solicite la contraseña. Revisar alias, tipo PrivateKeyEntry, sujeto, validez, algoritmo y huella SHA-256 del certificado de firma. Cruzar el dato con el APK previo si existe y con el registro del titular. Ni el nombre de archivo ni el sujeto prueban por sí solos que la clave se usó para esta aplicación. Nunca reutilizar una clave de Lab, de otra app o de subida. Si hay dudas, conservarla intacta y detenerse.
3. Acordar un directorio personal con acceso restringido fuera de Git y de los artefactos de CI. Reservar un medio independiente de la computadora para una copia cifrada y un gestor de contraseñas recuperable por separado. Otra carpeta en el mismo disco o un cifrado que sólo pueda abrir la sesión Windows actual no bastan.
4. Sólo tras resolver esos puntos y recibir autorización, reutilizar la identidad verificada o generar una exclusiva de Beta. Para una nueva se propone PKCS#12, alias `calori-beta-internal`, RSA 3072, SHA256withRSA y 30 años de vigencia, con contraseña única introducida en el prompt privado. No usar argumentos de contraseña, variables de entorno, Gradle, historial de comandos ni informes para transportarla.
5. Antes de usarla, recuperar una copia cifrada desde el medio independiente en un entorno privado. Comprobar la integridad del archivo, abrirlo con el gestor, cotejar alias y SHA-256 y comprobar que la clave privada puede firmar un desafío desechable verificable con el certificado público. No sustituir el original durante la prueba.

## Asociación Android para revisión local

Tras verificar la identidad, introducir sólo la huella pública SHA-256 de 32 octetos hexadecimales separados por dos puntos.

```powershell
$env:CALORI_BETA_ANDROID_CERT_SHA256 = Read-Host 'Huella pública SHA-256 del certificado Beta'
try { node scripts/mobile/association-contract.mjs --prepare-android }
finally { Remove-Item Env:CALORI_BETA_ANDROID_CERT_SHA256 }
```

El comando valida el formato y muestra una propuesta para `/.well-known/assetlinks.json` en el host Beta. No abre la keystore, no comprueba su procedencia, no publica archivos y no requiere datos de Apple. La revisión conjunta de iOS y Android conserva todos los requisitos de 8D.4C. El servidor sigue sin identidades aprobadas.

## Después de autorizar el canal

1. Preparar una copia separada con el bundle `dist-mobile-beta`, el contrato de distribución, Capacitor Beta y los recursos Release revisados. Excluir `calori-lab.json`, orígenes locales, excepciones Debug, configuración de Production y secretos. Revisar nuevamente el manifiesto combinado antes de empaquetar.
2. Generar el APK Release sin firma. Alinear antes de firmar. Firmar localmente con [apksigner](https://developer.android.com/tools/apksigner) y prompts privados. No almacenar secretos en configuraciones Gradle ni subir el almacén a CI.
3. Ejecutar `apksigner.bat verify --verbose --print-certs <apk>` y `aapt.exe dump badging <apk>`. Exigir verificación satisfactoria, un solo firmante con la huella pública auditada, paquete exacto `app.caloritracker.beta` y ausencia de `application-debuggable`. Revisar los recursos empaquetados y ambos filtros HTTPS. No instalar si difieren.
4. Sólo después de las aprobaciones de [8D.4C](mobile-beta-auth-8d4c.md), verificar la asociación HTTPS con la misma huella, instalar en el dispositivo autorizado y comprobar ambos App Links con adb y correos de ensayo. Para una futura entrega mediante Google Play, cotejar por separado el certificado de firma efectivo de Play App Signing.
