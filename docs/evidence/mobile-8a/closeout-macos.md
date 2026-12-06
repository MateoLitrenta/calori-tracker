# Cierre de la base móvil 8A en macOS

Partimos de `f561f9b631a029e9abeb34bb83a962bb29c7d6fe` en el checkout separado del PR #122. El código de los paquetes ensayados quedó en `3be4b354dcb3b020a210c78b1d169cae2d2249e9`. Se usaron el Pixel 8 con Android 16 e iPhone 17 Pro con iOS 26.5 y el laboratorio sintético local conservado. El gateway devolvió `salesEnabled: false` y el checkout respondió HTTP 404. No se repitieron los ensayos comerciales ni se aplicó SQL remoto.

## Teclado, áreas seguras y actividad

El paquete nativo administra el área segura con CSS y sigue el espacio visible del teclado. La página de acceso y recuperación tiene una cabecera fuera del área que se desplaza. El formulario entero se desplaza para alcanzar sus acciones. En Inicio, Datos y Perfil, la barra inferior ocupa un espacio propio debajo del contenido desplazable. Coach conserva su manejo del teclado.

En iPhone 17 Pro, el encabezado de Acceso quedó a 158 pt y el enlace para volver a Acceso quedó a 74 pt después de usar el teclado, con el límite superior seguro a 54 pt. El toque volvió a Acceso en el primer intento, en una comprobación visual aislada con un retorno vencido sin token. La captura usa la misma hoja CSS que el build final. La cabecera de Inicio también quedó completa debajo del área de estado después de llenar y guardar una comida con el teclado. Después de desplazar Inicio, el control de Actividad ocupó de 680 a 728 pt y el botón de navegación empezó a 766 pt. [Inicio después del teclado](closeout/ios/home-after-keyboard.png) · [Volver a Acceso](closeout/ios/back-after-keyboard.png) · [Actividad](closeout/ios/activity.png)

En Pixel 8, un desplazamiento de 141 px con el teclado abierto y el campo enfocado dejó visibles y tocables Entrar y Recuperar contraseña. Se comprobó el ingreso y el envío del correo sin ocultar el teclado antes de tocar las acciones. Al desplegar Actividad, el contenido medido terminaba a 704 px y la barra empezaba a 738 px. [Acceso con teclado](closeout/android/keyboard-login.png) · [Recuperación con teclado](closeout/android/keyboard-recovery.png) · [Actividad](closeout/android/activity.png)

## Cierre forzado inmediato en Android

En el APK de partida, después de ver Inicio y confirmar la identidad, se ejecutó el cierre forzado y se volvió a abrir Calori Lab tocando su icono. Un intento volvió a Acceso y dos conservaron la sesión. En el intento fallido, el comando se invocó al confirmar Inicio y el proceso terminó 64 ms después. El cierre se hizo sin espera artificial y la reapertura fue desde el icono, sin ayuda de un enlace.

El SDK ahora confirma la escritura de su sesión y de su estado PKCE en un archivo atómico del directorio privado excluido de copias de seguridad. Android migra solamente las claves del proyecto local, conserva el último estado al reabrir y no vuelve a importar una sesión anterior después del cierre de sesión. Se instaló la APK sobre la versión anterior conservando los datos. La app volvió a Inicio con el mismo usuario y se limpió la copia de sesión del WebView.

En la APK corregida, los tres ingresos llegaron a Inicio antes del cierre inmediato. Cada reapertura inició un proceso nuevo desde el icono y recuperó al mismo usuario. Los cierres tardaron 68, 69 y 56 ms en terminar el proceso. Tras confirmar el cierre de sesión y ver Acceso, otro cierre inmediato terminó el proceso en 48 ms. El icono volvió a abrir Acceso. [Mediciones](closeout/android/force-stop.json) · [Perfil recuperado](closeout/android/reopened-profile.png) · [Reapertura sin sesión](closeout/android/reopened-signed-out.png)

## Enlaces originales de Mailpit

Cada caso usa un correo nuevo de la cuenta sintética. El toque en el enlace original desde el navegador se distingue de los ensayos de apoyo que entregan un callback preparado.

En iOS, Safari recibió los dos enlaces originales mientras Calori no estaba en ejecución. GoTrue tenía un token sin usar antes de cada toque y dejó de tenerlo después de la verificación. Después de aceptar el aviso de iOS, Calori mostró onboarding para la confirmación. En la recuperación abrió el formulario, guardó la contraseña nueva y volvió a Inicio de la cuenta correcta. [Confirmación](closeout/ios/safari-confirmation.png) · [Recuperación en frío](closeout/ios/safari-cold-recovery.png)

En Android, Chromium del emulador abrió los dos enlaces originales y realizó la petición de verificación a GoTrue. Se comprobó que Calori no tenía proceso antes de cada toque. La confirmación llegó a onboarding e Inicio. La recuperación permitió guardar la contraseña nueva y volver a Inicio del mismo perfil. `adb reverse` dio acceso al buzón y a la verificación por loopback, conservando los enlaces originales. [Confirmación](closeout/android/chromium-confirmation.png) · [Recuperación en frío](closeout/android/chromium-cold-recovery.png)

## Web y regresiones

El cambio de diseño dejó el build web idéntico byte a byte al del candidato. En el build con la persistencia de Android, las nueve hojas CSS web siguieron coincidiendo byte a byte. Playwright comparó `/login`, `/register` y `/reset-password` a 393 y 1440 px y confirmó la misma geometría. Con una simulación de la altura visible en el paquete nativo reducida a 370 px, el desplazamiento alcanzó las dos acciones de acceso y el enlace del aviso vencido volvió a Acceso sin desplazar la cabecera.

La suite local compatible con macOS registró 996 aprobadas y ocho omitidas por dependencias de base de datos nativas. Se reservó la prueba HTTP que exige binarios PostgreSQL y PostgREST para la CI de esquema.

## GitGuardian

El control del candidato marcó `URL.password` como contraseña genérica. Es una lectura de la API `URL` para rechazar credenciales embebidas en el retorno y esa línea carece de un valor secreto. Se etiquetó ese hallazgo como falso positivo manteniendo el detector habilitado. [Control de GitGuardian del candidato](https://github.com/MateoLitrenta/calori-tracker/pull/122/checks?check_run_id=145864268410)
