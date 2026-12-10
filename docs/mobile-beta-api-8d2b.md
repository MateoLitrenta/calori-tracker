# Calori 8D.2B · API HTTPS para Beta

La API de Beta usa el proyecto `calori-mobile-beta-api` (`prj_RiSAhVeACi39ND2d3NQTLrUKQz4w`) del equipo `mateolitrenta-gmailcoms-projects` (`team_69PooBaEaIT5Kd1mqaL87ztK`). El PR #136 quedó integrado en `ec8e7fd3e8a99b4279b217e0d09e4e257112d353`. El segundo candidato corrigió el prefijo truncado por Vercel y devolvió 401 de Calori por HTTPS desde una sesión operadora. [PR #136](https://github.com/MateoLitrenta/calori-tracker/pull/136) · [Segundo candidato](https://vercel.com/mateolitrenta-gmailcoms-projects/calori-mobile-beta-api/746JZfCTgRGAt8L1kjZujBQHh3pU)

8D.3A prepara `https://api-beta.caloritracker.app` como origen canónico del adaptador. La asociación, DNS, TLS del subdominio y distribución móvil requieren una validación posterior.

## Alcance e identidad

- `POST /api/ai/chat` ofrece Coach, estimaciones de comidas y entrenamientos y dictado sintéticos. Staging aplica cupos diarios de 10 solicitudes de texto, 3 de imagen y 3 de audio por usuario.
- `GET /api/coach/goals` y `POST /api/coach/goals` utilizan el JWT autenticado y las políticas RLS de Staging.
- `POST /api/foods/barcode` utiliza el catálogo sintético y el limitador existente por instancia. Su alcance distribuido se debe revisar antes de ampliar el acceso a la beta.
- `GET /api/commercial/status` requiere autenticación y devuelve `enabled: false`. Checkout, webhooks y eliminación de cuentas quedan fuera del paquete.

El adaptador admite exclusivamente `api-beta.caloritracker.app` como hostname estable y el hostname exacto del despliegue que Vercel informa en `VERCEL_URL`. La excepción bajo `caloritracker.app` exige el proyecto de Beta y el ref exacto de Supabase Staging. El alias anterior `calori-mobile-beta-api.vercel.app` y la web pública quedan fuera. Para admitir el segundo, exige el nombre generado del proyecto y equipo esperados, `VERCEL=1`, `VERCEL_ENV=production` y el `VERCEL_PROJECT_ID` de Beta. Ignora `X-Forwarded-Host` y cualquier alias de rama. Ambos hosts aprobados usan el mismo dispatcher, que verifica la identidad del proyecto, el origen de Staging y las huellas SHA-256 de sus claves. Las solicitudes salientes se limitan al origen exacto `https://lydxhwudfbfpcgftvrkp.supabase.co` y a los métodos y rutas explícitos de Auth y PostgREST. Se rechazan redirecciones salientes. Auth verifica la firma y la identidad. El emisor del token se comprueba antes de enviarlo a Staging. El RPC administrativo de cuotas recibe la clave moderna exclusivamente en `apikey`. Las consultas de usuario usan la clave publicable en `apikey` y el JWT de sesión en `Authorization`. Los proveedores sintéticos se resuelven dentro del proceso. Los logs de IA contienen métricas técnicas y códigos de resultado.

## Configuración de Vercel

Estas cuatro variables están configuradas en **Production del proyecto Beta**.

- `CALORI_MOBILE_STAGING_ACK`
- `CALORI_MOBILE_STAGING_SUPABASE_URL`
- `CALORI_MOBILE_STAGING_PUBLISHABLE_KEY`
- `CALORI_MOBILE_STAGING_SERVICE_KEY` como **Sensitive**, únicamente en este ambiente.

Verificar nombres, tipos y ambiente en el proyecto Beta. Para un cambio futuro de la clave privada, usar el mecanismo de entrada segura del operador y construir con la huella correspondiente. Evitar variables compartidas, archivos `.env` y `vercel env pull`. [Variables sensibles](https://vercel.com/docs/environment-variables/sensitive-environment-variables)

Vercel documenta `VERCEL`, `VERCEL_ENV`, `VERCEL_PROJECT_ID` y `VERCEL_URL` como variables de ejecución si **Automatically expose System Environment Variables** está habilitado. `--prebuilt` omite la inyección durante la compilación local. Este artefacto lee las cuatro variables cuando se carga la función Node. Confirmar el ajuste en el panel Beta antes de subir y solicitar autorización si requiere cambios. Evitar definir sustitutos manuales. `--prod --skip-domain` apunta a `VERCEL_ENV=production` dentro de Beta y omite la asignación del dominio. La prueba con el artefacto compilado inyecta las variables después del build. El 401 de Calori observado en 8D.2C confirmó esta configuración en el candidato alojado. [Variables de sistema](https://vercel.com/docs/environment-variables/system-environment-variables) · [Vercel CLI](https://vercel.com/docs/cli/deploy)

## Candidato protegido para revisión

1. Confirmar el SHA aprobado, el destinatario exacto y la protección vigente en Vercel Beta. Desde el checkout revisado en la Mac, usar la ruta privada provista por el operador:

   ```sh
   beta_fingerprint="/ruta/privada/staging-service-key.sha256"
   npm run beta:api:build -- --service-fingerprint-file "$beta_fingerprint"
   ```

   El script genera un directorio temporal con solo cuatro funciones Node.js 24 y la configuración Build Output API. Solo recibe la huella. La clave privada permanece fuera de la compilación. Sin huella el paquete devuelve 503 para rutas admitidas y sirve para comprobar el cierre seguro.
2. Revisar el contenido de ese directorio y fijar `$beta_artifact` a la ruta emitida. Usar una sesión autenticada de Vercel CLI en el equipo correcto. La ayuda de la CLI 68.9.0 confirma que `--project` acepta un ID y selecciona el proyecto sin vincular el directorio. El siguiente comando sube un candidato al ambiente Production de **Beta** sin promover sus dominios:

   ```sh
   vercel deploy --prebuilt --prod --skip-domain --cwd "$beta_artifact" \
     --scope team_69PooBaEaIT5Kd1mqaL87ztK --project prj_RiSAhVeACi39ND2d3NQTLrUKQz4w
   ```

3. En **Deployments**, corroborar el ID del proyecto, el ID del despliegue, el entorno y su URL generada exacta. Usar esa URL, no el alias de equipo que pueda mostrar la CLI. Una solicitud desde fuera de una sesión Vercel debe quedar bajo SSO. Abrir `/api/commercial/status` en un navegador con la sesión Vercel de un operador autorizado. El resultado esperado es HTTP 401 JSON de Calori con código `unauthorized`, lo que verifica que la función recibió los valores de sistema y pasó la validación de Staging. Ante un 404, cotejar el hostname exacto y la identidad de Vercel. Ante un 503, revisar la exposición de variables y el estado de las variables de Beta sin mostrar sus valores. Detener la promoción si aparece un resultado inesperado. Reservar `vercel curl` para una automatización aprobada por separado, porque puede crear un secreto de bypass. [URLs generadas](https://vercel.com/docs/deployments/generated-urls) · [Vercel curl](https://vercel.com/docs/cli/curl)
4. Guardar el ID, la URL generada y el resultado del control. El navegador operador permite el 401 de Calori sin JWT. Con las políticas actuales, el preflight móvil desde `https://localhost` al candidato recibe 302 hacia SSO. La prueba A/B completa requiere el origen móvil autorizado y se ejecutará en la fase posterior de validación del dominio.

## Seguridad para la apertura de 8D.3A

- Staging mantiene las altas públicas cerradas. Auth valida el JWT de Staging en línea y rechaza JWT sin sesión válida o con emisor ajeno. PostgREST conserva RLS para los registros y objetivos. El RPC de cuotas admite al rol de servicio y excluye a `anon` y `authenticated`.
- Con las políticas actuales, CORS admite `capacitor://localhost` y `https://localhost`, sin cookies en las peticiones de la app. Las funciones aceptan sólo las cuatro rutas publicadas. Las respuestas de error deben contener códigos y mensajes genéricos. Vercel termina TLS y el adaptador rechaza un protocolo reenviado explícitamente distinto de HTTPS.
- **Bloqueo de apertura.** Código de barras permite 5 solicitudes por minuto por usuario y 12 agregadas en cada instancia. Varias instancias tienen contadores independientes. El proveedor de productos es sintético, pero las solicitudes todavía consumen capacidad de Vercel y Supabase Auth. Antes de asociar el dominio, aprobar y probar una cuota distribuida por usuario y agregada, o una protección perimetral equivalente para esta ruta en Beta. Probar desde más de una instancia que el límite, el 429 y el tiempo de espera se mantengan. Confirmar por separado cualquier costo antes de contratar un servicio. [Rate limiting en Vercel](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)
- La política `approvedOrigins.beta` sigue en `null`. No se habilitaron builds Beta, callbacks ni asociaciones de enlaces. La futura activación deberá aprobar el origen exacto para `apiOrigin`, asociar la clave publicable de Staging y revisar por separado un `authOrigin` que sirva los callbacks y los archivos `.well-known`. El artefacto Beta actual sólo sirve sus cuatro rutas de API. [Distribución móvil](mobile-distribution-8b1.md)

## Asociación del subdominio tras aprobación

Standard Protection (`all_except_custom_domains`) protege la URL generada con SSO y deja fuera del SSO los dominios de producción. La asociación puede abrir el acceso de red en cuanto exista un despliegue asignado. La autenticación de la API seguirá siendo el JWT de Supabase Staging. [Vercel Standard Protection](https://vercel.com/docs/deployment-protection#standard-protection)

1. Obtener aprobación de apertura y cerrar el bloqueo de código de barras. Cotejar equipo, ID de proyecto, SHA y despliegue Beta revisados, variables de Staging, SSO Standard y todos los aliases existentes. Si hay una promoción o un alias inesperado, detenerse. Comprobar que el apex y `www` pertenezcan a la web pública y que el subdominio no esté asignado a otro proyecto. El wildcard DNS de Vercel ya puede resolver el nombre. Esa resolución por sí sola no confirma asociación ni TLS.
2. En **Settings → Domains** de `calori-mobile-beta-api`, agregar sólo `api-beta.caloritracker.app` al ambiente **Production** del proyecto Beta. Si se usa CLI, apuntar al proyecto y equipo de forma explícita:

   ```sh
   vercel domains add api-beta.caloritracker.app calori-mobile-beta-api \
     --scope team_69PooBaEaIT5Kd1mqaL87ztK
   vercel domains verify api-beta.caloritracker.app \
     --project prj_RiSAhVeACi39ND2d3NQTLrUKQz4w --strict --json \
     --scope team_69PooBaEaIT5Kd1mqaL87ztK
   ```

   Si Vercel pide un registro, usar el valor que muestre para el subdominio exacto. Preservar los registros del apex, `www`, correo y wildcard. Esperar el estado de configuración válida y el certificado para el hostname exacto. [Asignación y DNS](https://vercel.com/docs/domains/working-with-domains/add-a-domain#configure-the-domain) · [TLS en Vercel](https://vercel.com/docs/domains/set-up-custom-domain#6-verify-ssl-certificate)
3. Comprobar a qué despliegue apunta ese dominio. Si falta una asignación, vincular sólo ese hostname al candidato aprobado en el equipo Beta. Una promoción general reasigna los dominios de producción del proyecto y requiere aprobación de todos los aliases afectados. [Aliases de Vercel](https://vercel.com/docs/cli/alias) · [Promoción](https://vercel.com/docs/deployments/promoting-a-deployment)

   ```sh
   vercel alias set "<URL-generada-del-despliegue-Beta-aprobado>" api-beta.caloritracker.app \
     --scope team_69PooBaEaIT5Kd1mqaL87ztK
   ```

4. Abrir `https://api-beta.caloritracker.app/api/commercial/status` con verificación TLS normal y sin cookies de Vercel. Debe devolver 401 JSON `unauthorized` de Calori. Comprobar que HTTP redirija a HTTPS y verificar por separado que la URL generada sin sesión todavía redirija a SSO. En una sesión operadora, la URL generada sin JWT debe devolver el 401 de Calori. Detenerse si aparece 404, 503, una identidad inesperada o falla TLS.
5. Ejecutar el preflight sin cookies ni JWT para cada origen móvil, usando `POST` en `/api/ai/chat`, `/api/coach/goals` y `/api/foods/barcode`, y `GET` en `/api/commercial/status`. Esperar 204 y el origen exacto para los dos orígenes móviles, y 403 para un origen ajeno.

   ```sh
   curl -q -sS -o /dev/null -D - -X OPTIONS \
     -H 'Origin: capacitor://localhost' \
     -H 'Access-Control-Request-Method: POST' \
     -H 'Access-Control-Request-Headers: authorization,content-type' \
     https://api-beta.caloritracker.app/api/coach/goals |
     rg -i '^HTTP/|^access-control-allow-(origin|methods|headers):'
   ```

6. Abrir sesiones temporales de A y B con el procedimiento de Staging y guardar los JWT sólo en memoria. Enviar los JWT por `Authorization: Bearer` al hostname exacto. Verificar 200 y `enabled: false` por cuenta. Probar que el emisor ajeno sea rechazado con 401 usando un JWT ficticio, sin usar credenciales de Production. Comparar snapshots de A/B, guardar y releer un objetivo nuevo propio, rechazar modificación cruzada, cancelar los objetivos del ensayo y cotejar cuotas antes y después de Coach sintético. Comprobar el 429 del límite distribuido, el catálogo de barras sintético, las rutas excluidas con 404 y cerrar las sesiones de ensayo. Conservar sólo evidencia saneada.
7. Si el TLS, la identidad, la autenticación, CORS o el límite no cumplen, retirar sólo la asignación exacta del dominio Beta por el procedimiento de reversión autorizado y comprobar de nuevo que el candidato generado conserva SSO. Registrar cuál fue el último paso aplicado.

## Evidencia y móviles físicos

- 8D.2A verificó el aislamiento de A/B directamente contra Supabase Staging alojado. 8D.2D ejecutó el adaptador compilado en loopback, con identidad Vercel simulada y Staging real. A/B conservaron los registros previos, escribieron y cancelaron sólo objetivos del ensayo y consumieron una unidad de texto cada uno. Los rechazos de audio conservaron el contador agotado de ese día.
- 8D.3A repite la comprobación de altas cerradas, RLS y permisos del RPC contra Staging real. Las regresiones del nuevo hostname, JWT, CORS y errores usan el adaptador y servicios simulados. La prueba real anterior de A/B conserva su alcance local.
- La validación del DNS, TLS, CORS y la matriz A/B a través del futuro hostname quedan pendientes. La compilación Beta firmada y la validación en dispositivos físicos pertenecen a la activación móvil posterior.
