# Validación local de Calori Lab en macOS

La prueba del 5 de diciembre de 2026 partió de `0879372bdf8f7856914da060e8118377ed5563f5` en un checkout separado. Se usó una copia del respaldo sintético de 7C.1 empleado en 7C.2. La copia conservó los siete usuarios originales, ocho pagos y 40 eventos Paddle. Como el respaldo carecía de los RPC de registros atómicos, se aplicaron allí las propuestas `001_prepare.sql` y `002_activate.sql` de registros. El respaldo original conservó su checksum.

Supabase y Mailpit quedaron en loopback. Auth exigió confirmación y permitió `calorilab://auth/callback` y `calorilab://auth/recovery`. El gateway habilitó objetivos para ese proceso, simuló Gemini y devolvió `salesEnabled: false`. El checkout del gateway devolvió 404. Los dos paquetes incorporaron la clave pública del laboratorio y su origen local. La clave de servicio quedó en el archivo privado del servidor.

## Enlace de recuperación vencido

Se envejeció el envío de un correo sin consumir de una cuenta sintética nueva. GoTrue devolvió `otp_expired` con los mismos campos de error en la consulta y en el fragmento, más `sb=` vacío. La app se quedaba en la pantalla de confirmación. El parser corregido acepta ese formato de error y descarta sus detalles. Los campos duplicados deben coincidir y el marcador debe estar vacío. La prueba verifica que esta ruta no intercambie un código ni habilite el formulario de contraseña.

## Android · Pixel 8, Android 16 API 36 ARM64

Se reconstruyó e instaló el APK Debug con Temurin 21.0.13.1, SDK 36 y Build Tools 35.0.0.

| Recorrido | Resultado local |
| --- | --- |
| Registro, confirmación, onboarding e Inicio | Aprobado. Un alta inicial abrió el enlace del buzón en Chromium WebView Shell. En la repetición con el APK corregido, se resolvió el enlace real de Mailpit contra GoTrue y se entregó el retorno por un intent de Android porque la apertura en ese navegador fue intermitente. |
| Sesión y aislamiento | Aprobado. Dos cuentas iniciaron y cerraron sesión. Una cuenta no vio el registro de la otra. La sesión conservó el usuario al reabrir tras enviar la aplicación a segundo plano y finalizar el proceso. |
| Recuperación | Aprobó con la app abierta y después de cerrar su proceso. La contraseña anterior fue rechazada después del cambio. Repetir el mismo retorno conservó la pantalla de éxito. Un enlace nuevo vencido por tiempo mostró el aviso genérico y no abrió el formulario. |
| Datos y Coach | Se guardó y leyó un registro manual sintético de 175 kcal. La vista de objetivos cargó y Coach mostró la respuesta simulada del gateway. |
| Navegación y formularios | Inicio, Coach, Datos y Perfil cargaron. Se verificó el teclado del sistema. El retroceso cerró el teclado y el diálogo de objetivos, volvió de Datos a Inicio y minimizó la app desde Inicio. |

Para comprobar la reapertura y la recuperación en frío, se enviaba la app al fondo, se esperaban 15 segundos y se terminaba el proceso con `am kill`. Se verificó el cambio de PID. El cierre forzado inmediato mostró resultados inconsistentes y queda como caso de estrés pendiente.

[Teclado del sistema](android-local/keyboard.png) · [Registro guardado](android-local/record-saved.png) · [Recuperación en frío](android-local/cold-recovery.png) · [Aviso de vencimiento](android-local/expired-recovery.png)

## iOS · iPhone 17 Pro, iOS 26.5

Se compiló el build Debug local con Xcode 26.6 (17F113) y se instaló en el simulador con iOS 26.5 (23F77). SwiftPM terminó con los binarios oficiales de Capacitor y Cordova 8.6.3 verificados con los hashes del manifiesto. La app cargó el acceso directamente y respetó la zona de la cámara en la pantalla de acceso con el teclado cerrado. [Acceso en el simulador](ios-local/access.png)

XCTest verificó la interfaz nativa, el registro sintético, los cuatro pasos de onboarding e Inicio. El correo se leyó de Mailpit y se verificó con GoTrue local. El simulador recibió la URL devuelta mediante `simctl` y iOS la abrió tras aceptar el aviso del sistema. La sesión se conservó al cerrar el proceso y reabrir tanto en onboarding como desde Inicio. [Onboarding](ios-local/onboarding.png) · [Inicio](ios-local/home.png)

XCTest también verificó el cierre de sesión desde Perfil y el regreso a Acceso. Se cambió la contraseña con la app abierta y después de terminar el proceso con `simctl terminate`. Se comprobó el inicio de sesión con la nueva contraseña y el retorno a Inicio con el usuario correcto. Entregar de nuevo el mismo retorno mantuvo la pantalla de éxito sin reabrir el formulario. Un enlace nuevo vencido por tiempo mostró el aviso genérico sin abrir el formulario. El primer toque en el enlace superior recortado no actuó. Un desplazamiento hacia el inicio volvió a mostrar el enlace y el toque siguiente regresó a Acceso. [Contraseña actualizada](ios-local/recovery-success.png) · [Aviso de vencimiento](ios-local/expired-recovery.png)

Se guardó y se leyó un registro manual sintético de 123 kcal. El RPC autenticado confirmó una sola fila. Desde la navegación inferior se abrió Datos, la vista de objetivos cargó con la sesión activa y Coach mostró la respuesta simulada. Para el aislamiento se usaron dos cuentas sintéticas confirmadas. La segunda ingresó después de cerrar la primera, mostró su propio perfil y no vio el registro de la primera. El RPC autenticado de la cuenta de control devolvió cero registros. [Registro guardado](ios-local/record-saved.png)

## Comprobaciones auxiliares

- Con el paquete móvil y un puente Capacitor simulado en Chrome, Auth y Mailpit reales confirmaron registro, onboarding, Inicio, persistencia al reabrir, aislamiento A/B y recuperación en frío y en caliente. La contraseña anterior se rechazó, el código repetido no hizo otro intercambio PKCE y el enlace vencido mostró el aviso genérico. Este ensayo ejecutó cuatro intercambios PKCE y cero peticiones fuera del laboratorio.
- Dos cuentas sintéticas confirmaron en PostgREST el guardado, lectura y reintento idempotente de un registro, con una sola fila de comida y sin acceso desde la cuenta de control. Los handlers reales del gateway devolvieron objetivos al usuario autenticado y una respuesta simulada de Coach.
- Pasaron 33 pruebas focalizadas móviles y 84 regresiones de acceso web, registros, objetivos y navegación. La regresión del formato vencido falló antes de la corrección y pasó después. El build web y el lint terminaron. El lint conservó sus avisos preexistentes. La invocación de la suite completa en macOS registró 993 pruebas aprobadas, ocho omitidas y una prueba de registros HTTP detenida por falta de un PostgreSQL nativo con `COACH_TEST_POSTGRES_BIN`. El ensayo de la API de registros contra el servicio de Docker se ejecutó aparte.

## Observaciones visuales

- Las barras claras del sistema cortan visualmente el tema oscuro en los dos simuladores. Conviene coordinar su apariencia con el tema de la app.
- En iOS, al abrir el teclado en acceso, la cabecera se desplaza debajo de la zona de la cámara y la barra de entrada se superpone con el enlace de recuperación. La cabecera también se superpone con la zona de la cámara tras volver a onboarding o guardar un registro con el teclado abierto. En recuperación se recortan el enlace superior y el selector de tema. Conviene conservar el margen superior y revisar el acceso a las acciones con el teclado visible. [Teclado en iOS](ios-local/keyboard.png)
- En Android, con el teclado abierto, la acción de entrar y el enlace de recuperación quedan fuera de la vista inicial. Retroceso oculta el teclado. Conviene revisar el desplazamiento del formulario en alturas compactas.
- En Inicio, la barra inferior cubre parcialmente el encabezado de actividad antes de desplazar. Conviene revisar el espacio inferior reservado en ambos sistemas y con navegación por gestos.
