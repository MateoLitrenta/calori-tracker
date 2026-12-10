# 8C · Eliminación de cuenta en Calori Lab

La etapa parte del merge de 8B.2B `e047f3ca5f8ebf9f1101f0af8e9d310f94c6c54e`. El botón de Perfil prepara la operación con la contraseña actual y una confirmación explícita. El borrado de registros diarios y las páginas públicas de solicitud por correo siguen disponibles. El alcance de la implementación y las pruebas es un stack local separado con cuentas sintéticas.

[Inventario y retención](account-deletion-8c-data.md) · [Propuesta SQL versionada](../supabase/proposals/account-deletion-8c/001_account_deletion.sql)

## Orden de eliminación

1. El endpoint verifica el token contra Auth y valida que la sesión pertenezca a la cuenta. Una nueva autenticación por contraseña confirma la identidad. Ese segundo inicio de sesión se revoca antes de proceder. El cuerpo no acepta un identificador de usuario.
2. La base registra una operación con el hash de la prueba aleatoria, consulta dependencias comerciales y levanta un bloqueo por propietario que alcanza las escrituras de datos y archivos. Si una cuenta tiene vínculos comerciales o datos ambiguos, no avanza.
3. El servidor obtiene rutas exactas y elimina los archivos de `meal-photos` y `avatars` por la API de Storage en lotes acotados. La base comprueba que no queden archivos y limpia los datos asociados en una transacción.
4. El servidor llama a la API administrativa de Auth. La base comprueba que la identidad y sus sesiones hayan desaparecido. Sólo entonces devuelve el acuse de finalización y el cliente limpia el estado local de esa cuenta y cierra su sesión.
5. Ante interrupciones, la misma operación puede continuar con una prueba aleatoria acotada a ese borrado. Permite consultar el acuse incluso si Auth ya fue eliminado. El acuse pierde su asociación con el usuario al terminar y tiene una ventana de consulta de 24 horas. La aplicación no guarda la contraseña.

El servidor devuelve `202 pending` si no pudo confirmar todos los pasos. Esto cubre una falla después de retirar parte de los archivos y una respuesta perdida después de eliminar Auth. Evitá compartir o registrar la prueba de recuperación. Si se pierde después de iniciar, usá la vía de soporte para revisar la operación existente. Un JWT ya emitido puede seguir siendo verificable criptográficamente hasta su vencimiento. Las restricciones de sesión, las barreras de escritura, RLS y la eliminación de los datos protegen los recursos de esa cuenta.

[Consideraciones de Supabase Auth](https://supabase.com/docs/guides/auth/managing-user-data) · [Eliminación mediante la API de Storage](https://supabase.com/docs/guides/storage/management/delete-objects)

## Ejecutar en un laboratorio nuevo

- Prepará un stack sintético local dedicado con las políticas de Storage, el esquema de registros y las propuestas comerciales vigentes. Aplicá la propuesta SQL de 8C en una misma conexión que establezca `calori.account_deletion_setup = 'empty-synthetic-only'`. Sólo se admiten identidades `@example.test`.
- Cargá la configuración pública y privada de la [guía de Calori Lab](mobile-foundation-8a.md). En el servidor local agregá `CALORI_ACCOUNT_DELETION_LAB=synthetic-only` y `CALORI_ACCOUNT_DELETION_SERVICE_KEY` con la credencial administrativa del stack dedicado. Usá HTTP en `127.0.0.1` y un puerto explícito para el origen de Supabase del servidor. El proceso rechaza redirecciones. La credencial nunca se incluye en el paquete cliente.
- Iniciá `npm run mobile:lab`. `GET /api/account/deletion` informa la disponibilidad. Web usa la ruta relativa y Calori Lab la ruta autorizada del puente nativo. El modo Lab es el único canal nativo que puede invocarla. En el gateway habitual y en entornos desplegados, el borrado queda desactivado.

## Suscripciones y aprobación futura

El bloqueo comercial protege tanto una posible renovación como los registros de facturación. El ensayo no cancela compras ni modifica Paddle o RevenueCat. Antes de habilitar el botón para cuentas reales, hace falta decidir el tratamiento por proveedor, validar cancelación o gestión efectiva sin ocultar una renovación y acordar la conservación legal y los plazos de retención con su responsable. La decisión debe cubrir eventos de proveedores en tránsito y futuras integraciones de Apple o Google, incluidos los requisitos de revocación si se incorpora Sign in with Apple.

También quedan para aprobación el despliegue de la propuesta SQL, la adaptación de los controles ahora exclusivos de identidades sintéticas, la política de purga de acuses y respaldos, alertas y recuperación operativa. Las páginas públicas de eliminación conservan el correo como vía externa.

[Requisitos de Google Play](https://support.google.com/googleplay/android-developer/answer/13327111) · [Requisitos de Apple](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion)
