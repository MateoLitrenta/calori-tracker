# Calori 8D.3B · Cuota distribuida de código de barras

## Diseño

El adaptador Beta autentica contra Supabase Staging, valida el GTIN y reserva una consulta antes de invocar el catálogo sintético. Envía sólo el UUID verificado a `POST /rest/v1/rpc/reserve_beta_barcode_quota`. La credencial de servidor de Staging viaja en `apikey`. El JWT del usuario se utiliza para Auth y el cliente no puede llamar a la RPC de reserva. La web y Calori Lab conservan su limitador por instancia.

La RPC usa una ventana deslizante de 60 segundos y admite hasta 5 solicitudes por usuario y 12 agregadas. Un bloqueo transaccional compartido serializa las reservas de todas las instancias. Después de adquirirlo, PostgreSQL toma la hora, retira las reservas vencidas y evalúa los dos límites con una lectura actualizada. Una consulta admitida agrega una sola fila. Una denegación no agrega filas y calcula `Retry-After` con el mayor tiempo de espera entre los límites agotados, redondeado hacia arriba. Si la cuota falla o el bloqueo no está disponible en dos segundos, Beta devuelve `503 provider_unavailable` sin consultar el proveedor. Un timeout de red puede ocurrir después de que la base haya confirmado una reserva. El backend no vuelve a reservar automáticamente.

La tabla privada guarda el UUID y el instante de cada reserva admitida. Quedan como máximo 12 reservas vigentes y los registros expirados se retiran al siguiente intento válido. Si cesa el tráfico, pueden quedar las últimas filas expiradas hasta esa limpieza o hasta el borrado del usuario. El esquema y la tabla tienen acceso directo revocado, incluido `service_role`. La RPC usa `SECURITY DEFINER` con `search_path` vacío y concede ejecución sólo a `service_role`, aparte del propietario que administra el objeto. [Propuesta SQL](../supabase/proposals/mobile-beta-barcode-rate-limit/001_reserve_barcode_quota.sql)

## Validación local

La prueba nativa inicia PostgreSQL y PostgREST desechables. Procesos `psql` independientes esperan en una barrera y compiten por el mismo límite. Se verifican 5 admisiones de 10 intentos para un usuario y 12 de 21 repartidos entre tres usuarios, el bloqueo de un cuarto usuario cuando el cupo agregado se agota, el mayor `Retry-After`, la renovación al vencer y la reversión tras un fallo. PostgREST devuelve `401` a `anon`, `403` a `authenticated` y `200` al rol de servicio con un JWT de laboratorio. La prueba conserva los permisos del RPC de IA. [Prueba PostgreSQL/PostgREST](../tests/mobile-beta-barcode-postgres.test.mjs)

El adaptador se prueba con Auth y transporte simulados para comprobar la secuencia de autenticación, validación y reserva. La prueba verifica `429` con `Retry-After` y `503` ante respuestas inválidas, errores de RPC o fallos de conexión. La traducción de la clave moderna de Supabase a `service_role` se valida durante la activación en Staging. [Pruebas del adaptador](../tests/mobile-beta-staging.test.mjs)

## Activación posterior sólo en Staging

1. Obtener aprobación para aplicar el SQL y confirmar que la conexión de operador corresponde a `calori-staging`, ref `lydxhwudfbfpcgftvrkp`, con TLS verificado. Cotejar el SHA revisado y guardar el resultado del preflight. La propuesta se aplica una vez y espera que estos tres objetos estén ausentes.

   ```sql
   select to_regnamespace('barcode_private'),
          to_regclass('barcode_private.reservations'),
          to_regprocedure('public.reserve_beta_barcode_quota(uuid)');
   ```

2. Desde el checkout revisado, en la sesión de operador ya conectada a Staging, activar `ON_ERROR_STOP` y ejecutar solamente la propuesta. La transacción instala todos los permisos juntos y pide a PostgREST recargar su catálogo. Si falla, revisar el motivo y el estado del esquema antes de reintentar.

   ```text
   \set ON_ERROR_STOP on
   \i supabase/proposals/mobile-beta-barcode-rate-limit/001_reserve_barcode_quota.sql
   ```

3. Comprobar que `SECURITY DEFINER` esté activo, que `search_path` esté vacío, que sólo `service_role` tenga permiso de ejecución entre los roles de API y que la tabla privada tenga RLS. La lectura de control debe devolver `false, false, true, false`.

   ```sql
   select has_function_privilege('anon', 'public.reserve_beta_barcode_quota(uuid)', 'EXECUTE'),
          has_function_privilege('authenticated', 'public.reserve_beta_barcode_quota(uuid)', 'EXECUTE'),
          has_function_privilege('service_role', 'public.reserve_beta_barcode_quota(uuid)', 'EXECUTE'),
          has_table_privilege('service_role', 'barcode_private.reservations', 'SELECT');
   ```

4. Desde dos procesos de laboratorio, usar el artefacto del SHA aprobado y sesiones sintéticas de Staging. Confirmar que la clave privada de servidor, manejada en memoria, reserva a través del gateway real. Con cada cuenta sintética, verificar cinco solicitudes admitidas y la siguiente rechazada. Para comprobar 12 agregadas con un límite de cinco por cuenta hacen falta al menos tres cuentas sintéticas autorizadas. Confirmar el `429` con `Retry-After`, la apertura tras 60 segundos y el rechazo directo de la RPC con un JWT de usuario. El preflight y la aplicación por Vercel deben verificarse por separado según el procedimiento de dominio.
5. Registrar las pruebas de Staging antes de autorizar cualquier despliegue o asociación del dominio. Si la reserva falla con el dominio abierto, cortar primero el acceso público a la ruta o al dominio por el procedimiento de reversión aprobado. La propuesta es aditiva y puede quedar instalada mientras se corrige el backend. Un despliegue anterior con limitador por instancia no es una reversión apta para servir tráfico público. [Preparación del dominio](mobile-beta-api-8d2b.md)

## Exposición y costos

El estado leído del proyecto Vercel Beta el 10 de diciembre de 2026 mostró reglas de sistema activas y SSO Standard. El firewall personalizado, Attack Challenge, Bot Protection y AI Bots estaban inactivos. Había cero reglas personalizadas, bloqueos IP o excepciones. La mitigación DDoS automática cubre ataques L3/L4/L7. Vercel exime de cobro el tráfico mitigado, y el tráfico servido puede consumir recursos antes de detectarse o si no se clasifica como ataque. Standard deja fuera del SSO los dominios de producción y mantiene protegidas las URL generadas. [DDoS en Vercel](https://vercel.com/docs/vercel-firewall/ddos-mitigation) · [Tráfico mitigado](https://vercel.com/changelog/web-application-firewall-mitigated-traffic-is-free-on-vercel) · [Standard Protection](https://vercel.com/docs/deployment-protection#standard-protection)

Esta cuota se aplica después de Auth. El tráfico anónimo aún puede llegar a la función y las solicitudes con JWT de firma inválida pueden consumir una verificación de Supabase Auth. Una regla perimetral específica para Beta por host, ruta y método podría limitar tráfico antes de Auth. Sus contadores regionales por IP o JA4 complementan la cuota global por usuario autenticado. Vercel publica precios regionales desde USD 0,50 por millón de solicitudes permitidas con rate limiting, según plan y región. Los desafíos y la protección contra bots requieren verificar compatibilidad con el cliente nativo. [Rate limiting de Vercel](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) · [Protección contra bots](https://vercel.com/docs/vercel-firewall/vercel-waf/managed-rulesets)

La propuesta reutiliza el PostgreSQL y el gateway existentes y no contrata servicios. Cada solicitud válida a Beta agrega un RPC de Staging, incluso si el cupo está agotado. El bloqueo agrega espera bajo carga y el tráfico servido puede consumir cómputo, invocaciones y transferencia del plan existente. La auditoría no cambió reglas, protección, DNS ni despliegues.
