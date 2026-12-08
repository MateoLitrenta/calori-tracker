# Calori · Solicitudes de consumidores y eliminación de cuenta

**Estado: implementación de laboratorio y PR Draft.** No está habilitada en Production ni certificada para cobros Live. No ejecutar SQL en Supabase Production ni activar la variable de entorno sin autorización y ensayo completo.

## Tres solicitudes independientes

| Recorrido | URL pública | Qué hace | Qué NO hace |
| --- | --- | --- | --- |
| Arrepentimiento | `/arrepentimiento` | Solicita revocación de contratación | No reembolsa ni revierte el cargo automáticamente |
| Baja del servicio | `/baja` | Solicita detener la prestación/renovación | No cancela Paddle o una compra en tienda por sí sola |
| Eliminación de cuenta | `/delete-account` | Solicita gestión de privacidad | No elimina datos ni credenciales hasta verificar titularidad |

Las páginas en inglés tienen URLs `/withdrawal`, `/cancel-service` y `/delete-account-en`. No requieren crear una cuenta Calori.

## Arquitectura preparada

- `public/legal/requests.js`: formulario público progresivo. Si falta configuración, **no aparece el formulario web** y queda el correo como alternativa; enviar un borrador de correo depende del usuario y no produce número de gestión web.
- `GET /api/consumer/requests`: declara solo el estado de activación y sitekey público de Cloudflare Turnstile. Nunca devuelve secretos.
- `POST /api/consumer/requests`: exige origen correcto, tamaño acotado, validación, honeypot y desafío antiabuso validado en servidor mediante Turnstile. No admite nombres, datos de tarjetas ni registros de salud en la solicitud.
- `supabase/proposals/consumer-requests/001_intake.sql`: tabla de casos protegida con RLS. `anon` y `authenticated` carecen de SELECT/INSERT/UPDATE/DELETE. Escritura/lectura solo desde servidor con secreto de soporte.
- Respuesta con código `CAL-...` **solo después** de confirmar persistencia. El UUID aleatorio de idempotencia evita registros duplicados al reintentar. Ante un rechazo o un fallo previo a la escritura, no se emite número de gestión.
- Correo transaccional mediante Resend al correo declarado. El mensaje confirma recepción, **no** cancelación/reembolso/eliminación. Notificación independiente a soporte. Cuando el correo no se confirma, la pantalla entrega el número de gestión guardado y deja constancia del fallo de envío.

## Configuración necesaria (ninguna creada ni activada)

| Variable Vercel server-side | Función |
| --- | --- |
| `CALORI_CONSUMER_REQUESTS_ENABLED` | Debe ser `true` solo tras validación final |
| `CALORI_TURNSTILE_SITE_KEY` | Sitekey público del dominio probado |
| `CALORI_TURNSTILE_SECRET_KEY` | Secreto privado Turnstile |
| `CALORI_TURNSTILE_ALLOWED_HOSTS` | Lista exacta, separada por comas, de dominios autorizados por Turnstile |
| `SUPABASE_SUPPORT_SECRET_KEY` | Clave privada server-side de Supabase con permisos de soporte, **nunca `VITE_`** |
| `RESEND_API_KEY` | API de email transaccional, privada |
| `CALORI_SUPPORT_FROM_EMAIL` | Remitente de dominio verificado en Resend |
| `CALORI_SUPPORT_NOTIFY_EMAIL` | Correo de recepción y atención del operador |

La implementación deliberadamente no habilita el endpoint si la configuración está incompleta. No configurar la API en modo público ni asumir que el servicio de Resend está preparado.

### Validación previa al go-live

1. Revisar con la asesoría legal el alcance de la Disposición 954/2025 y 3/2026, especialmente mecanismo de recepción sin registración, datos mínimos, número de gestión y horario del servicio de atención.
2. Verificar en un proyecto Supabase aislado la propuesta SQL, grants, RLS, no exposición por anon/authenticated, persistencia e idempotencia; registrar pruebas negativas y casos concurrentes.
3. Configurar Cloudflare Turnstile y Resend para el dominio real con secretos separados por ambiente. Ensayar un caso sintético desde un navegador móvil y escritorio.
4. Comprobar que el número de gestión aparezca **después** de la escritura y llegue por el correo facilitado en menos de 24h; verificar rebotes, errores, notificación a soporte y reintentos.
5. Probar la atención humana y la gestión efectiva en Paddle, con confirmación de resultado y logs privados. Sin supervisión operativa o forma de garantizar las 24h, **NO activar pagos**.
6. Definir plazos de conservación del registro de solicitudes, exportación/eliminación y tratamiento de datos de contacto. No conservar información de tarjetas, credenciales ni salud en los casos.
7. Decidir si el remitente de Resend debe ser `soporte@caloritracker.app` o un alias, verificando dominio. El contacto público actual de Calori puede permanecer `mateolitrenta@tay-kay.com`.

## Eliminación completa de cuenta: orden seguro pendiente de implementar

Se auditó el **catálogo de Production solo en lectura** el 8 de diciembre de 2026. `profiles`, `daily_logs`, `meals`, `workouts`, `coach_goals` y el estado/recibos V9.2 tienen FK `ON DELETE CASCADE` a `auth.users`. Hay buckets `avatars` y `meal-photos`. **El botón actual “Borrar registros” no elimina Auth, perfil, fotografías ni historial local del Coach.**

La eliminación definitiva necesita un flujo aparte de la recepción de solicitudes:
1. Verificar al titular con sesión autenticada reciente o un método seguro de revalidación por correo; nunca borrar usando solo el email escrito en el formulario público.
2. Consultar y resolver suscripciones Paddle y, cuando existan, Apple/Google. No asumir que borrar Auth cancela cobros o reembolsos; proteger registros fiscales mínimos obligatorios.
3. Inventariar fotos y avatares de Storage pertenecientes al usuario y eliminarlos mediante **Supabase Storage API**, en lotes, revisando que no queden objetos. No eliminar `storage.objects` mediante SQL.
4. Comprobar relaciones, cuentas asociadas y tablas comerciales adicionales que se añadan antes del lanzamiento. Eliminar al usuario mediante `supabase.auth.admin.deleteUser(userId)` desde servidor de confianza con clave privada **después de limpiar Storage**; no hacerlo desde el navegador.
5. Verificar cascadas, invalidación de refresh tokens y reconocer el posible período de validez de JWT emitidos. Aplicar bloqueo de acceso desde servidor para impedir reingreso durante el proceso, si corresponde.
6. Limpiar historial `localStorage` en el dispositivo autenticado. No se puede borrar remotamente el almacenamiento local de otros dispositivos desde el servidor; informarlo al usuario.
7. Retener solo los registros de soporte y facturación exigidos por ley, con minimización y plazo validado. Entregar confirmación final solo después de verificar el resultado y el proveedor de facturación.
8. Ensayar en laboratorio con usuarios sintéticos, fotos, objetivos, datos antiguos y nuevas suscripciones; cubrir fallos parciales y reintentos seguros.

**No existe todavía una acción que realice eliminación definitiva automática.** Los formularios creados son *solicitudes*, no la ejecución. La implementación final necesita pruebas de los pasos irreversibles, manejo de suscripciones y revisión legal.

## Riesgos y referencias

- Fuente normativa: https://www.argentina.gob.ar/normativa/nacional/disposici%C3%B3n-954-2025-417152/texto y https://www.argentina.gob.ar/normativa/nacional/disposici%C3%B3n-3-2026-423007/texto
- Supabase: https://supabase.com/docs/guides/auth/managing-user-data y https://supabase.com/docs/guides/storage/management/delete-objects
- Paddle: https://www.paddle.com/legal/refund-policy
- Consulta abierta de Calori a Paddle AUP: el acuse automático recibido el 8/12 **no implica autorización de venta**.
