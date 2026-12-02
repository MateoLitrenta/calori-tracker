# Liquid Glass · Perfil

Perfiles, fotografía, credenciales, registros y objetivos sintéticos en localhost, con fecha de referencia del 1 de diciembre de 2026 en Buenos Aires.

## Recorrido de revisión

1. En Perfil, compará el peso registrado con el peso base y su fecha de medición. Abrí **Cómo calculamos tu gasto** para leer el alcance de las estimaciones. [Móvil Claro](01-perfil-movil-claro.jpg) · [Escritorio Oscuro](02-perfil-escritorio-oscuro.jpg)
2. En **Editar perfil**, cambiá un dato y probá **Cancelar** o la navegación principal. Probá conservar el borrador y revisar una fotografía antes de guardarla. [Edición](03-edicion-movil-oscuro.jpg) · [Vista previa](04-vista-previa-foto.jpg)
3. Abrí **Historial de objetivos** y cambiá los filtros. La muestra incluye un objetivo cumplido al 117 %, resultados no alcanzados, cancelaciones y evidencia insuficiente. [Historial y cobertura](05-historial-logros.jpg) · [No alcanzados](06-logros-filtro-no-alcanzados.jpg)
4. Revisá **Apariencia** y **Cuenta y seguridad**. La preferencia de tema coincide con la de la navegación principal. [Cuenta](07-cuenta-y-seguridad.jpg) · [320 px y texto al 200 %](09-apariencia-320-texto-200.jpg)
5. En **Gestión de datos** y **Cerrar sesión**, revisá el alcance antes de confirmar. [Confirmación de borrado](08-confirmacion-registros.jpg) · [Confirmación de sesión](11-confirmacion-cerrar-sesion.jpg) · [Estado de carga](10-perfil-carga.jpg)

[Recorrido de 20 segundos](recorrido.webm)

## Validación

Chrome 158 y WebKit 26 en Windows, con Claro y Oscuro a 320, 390 y 1440 px. Los controles medidos alcanzaron 44 × 44 px y el contraste mínimo de las muestras de texto fue 5,73:1. A 320 px, los selectores conservan etiquetas completas con texto al 200 %. Se probaron teclado, foco, movimiento reducido, guardado y reintento, cancelación, cambio de cuenta, fotografía, contraseña, filtros, paginación, borrado y cierre de sesión. El teclado móvil se comprobó con una altura reducida emulada. Quedan pendientes el teclado nativo en un teléfono y lectores de pantalla.

El servidor sintético se inicia con `node scripts/home-mobile/serve-qa.mjs --profile-november --coach-3f --glass-home-2f=after --port=5196`. El recorrido usa 15 resultados archivados en el fixture local. El historial en Preview depende de la configuración protegida vigente.
