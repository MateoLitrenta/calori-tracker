# Calori 8D.2B · API HTTPS para Beta

La base revisada es `bbd499200f53120ed99d3de53aaa67a281169d84`. El destino es el proyecto existente `calori-mobile-beta-api` (`prj_RiSAhVeACi39ND2d3NQTLrUKQz4w`) del equipo `mateolitrenta-gmailcoms-projects` (`team_69PooBaEaIT5Kd1mqaL87ztK`). El dominio asignado al proyecto es `https://calori-mobile-beta-api.vercel.app`. Queda pendiente verificar su respuesta HTTPS después de una publicación autorizada.

## Alcance e identidad

- `POST /api/ai/chat` ofrece Coach, estimaciones de comidas y entrenamientos y dictado sintéticos. Staging aplica cupos diarios de 10 solicitudes de texto, 3 de imagen y 3 de audio por usuario.
- `GET /api/coach/goals` y `POST /api/coach/goals` utilizan el JWT autenticado y las políticas RLS de Staging.
- `POST /api/foods/barcode` utiliza el catálogo sintético y el limitador existente por instancia. Su alcance distribuido se debe revisar antes de ampliar el acceso a la beta.
- `GET /api/commercial/status` requiere autenticación y devuelve `enabled: false`. Checkout, webhooks y eliminación de cuentas quedan fuera del paquete.

El adaptador admite el hostname estable de Beta y el hostname exacto del despliegue que Vercel informa en `VERCEL_URL`. Para admitir el segundo, exige el nombre generado del proyecto y equipo esperados, `VERCEL=1`, `VERCEL_ENV=production` y el `VERCEL_PROJECT_ID` de Beta. Ignora `X-Forwarded-Host` y cualquier alias de rama. Ambos hosts aprobados usan el mismo dispatcher, que verifica la identidad del proyecto, el origen de Staging y las huellas SHA-256 de sus claves. Las solicitudes salientes se limitan al origen exacto `https://lydxhwudfbfpcgftvrkp.supabase.co` y a los métodos y rutas explícitos de Auth y PostgREST. Se rechazan redirecciones salientes. Auth verifica la firma y la identidad. El emisor del token se comprueba antes de enviarlo a Staging. El RPC administrativo de cuotas recibe la clave moderna exclusivamente en `apikey`. Las consultas de usuario usan la clave publicable en `apikey` y el JWT de sesión en `Authorization`. Los proveedores sintéticos se resuelven dentro del proceso. Los logs de IA contienen métricas técnicas y códigos de resultado.

## Configuración de Vercel

Estas tres variables ya existen en el ambiente **Production del proyecto Beta**.

- `CALORI_MOBILE_STAGING_ACK`
- `CALORI_MOBILE_STAGING_SUPABASE_URL`
- `CALORI_MOBILE_STAGING_PUBLISHABLE_KEY`

`CALORI_MOBILE_STAGING_SERVICE_KEY` queda pendiente. Tras autorizar su carga, abrir Vercel en el equipo indicado arriba, seleccionar `calori-mobile-beta-api`, comprobar el ID en **Settings → General** y abrir **Settings → Environment Variables**. Agregar la variable al proyecto como **Secret** (o **Sensitive**, según la pantalla), elegir únicamente el ambiente **Production** del proyecto Beta y pegar en el campo privado la misma `sb_secret_` de Staging que ya validó Auth con HTTP 200. Guardar y comprobar únicamente el nombre, el tipo y el ambiente. Evitar variables compartidas, archivos `.env` y `vercel env pull`. [Variables sensibles](https://vercel.com/docs/environment-variables/sensitive-environment-variables)

Vercel documenta `VERCEL`, `VERCEL_ENV`, `VERCEL_PROJECT_ID` y `VERCEL_URL` como variables de ejecución si **Automatically expose System Environment Variables** está habilitado. `--prebuilt` omite la inyección durante la compilación local. Este artefacto lee las cuatro variables cuando se carga la función Node. Confirmar el ajuste en el panel Beta antes de subir y solicitar autorización si requiere cambios. Evitar definir sustitutos manuales. `--prod --skip-domain` apunta a `VERCEL_ENV=production` dentro de Beta y omite la asignación del dominio. La prueba con el artefacto compilado inyecta las variables después del build. Todavía falta confirmar su presencia en el primer candidato alojado. [Variables de sistema](https://vercel.com/docs/environment-variables/system-environment-variables) · [Vercel CLI](https://vercel.com/docs/cli/deploy)

## Primer despliegue tras la revisión

1. Confirmar el SHA aprobado, el destinatario exacto y la protección vigente en Vercel Beta. Desde el checkout revisado, ejecutar en PowerShell:

   ```powershell
   $betaFingerprint = Join-Path $env:LOCALAPPDATA 'Calori\8D2B\staging-service-key.sha256'
   npm run beta:api:build -- --service-fingerprint-file $betaFingerprint
   ```

   El script genera un directorio temporal con solo cuatro funciones Node.js 24 y la configuración Build Output API. Solo recibe la huella. La clave privada permanece fuera de la compilación. Sin huella el paquete devuelve 503 para rutas admitidas y sirve para comprobar el cierre seguro.
2. Revisar el contenido de ese directorio y fijar `$betaArtifact` a la ruta emitida. Usar una sesión autenticada de Vercel CLI en el equipo correcto. La ayuda de la CLI 68.9.0 confirma que `--project` acepta un ID y selecciona el proyecto sin vincular el directorio. El siguiente comando sube un candidato al ambiente Production de **Beta** sin promover sus dominios:

   ```powershell
   vercel deploy --prebuilt --prod --skip-domain --cwd "$betaArtifact" --scope mateolitrenta-gmailcoms-projects --project prj_RiSAhVeACi39ND2d3NQTLrUKQz4w
   ```

3. En **Deployments**, corroborar el ID del proyecto, el ID del despliegue, el entorno y su URL generada exacta. Usar esa URL, no el alias de equipo que pueda mostrar la CLI. Una solicitud desde fuera de una sesión Vercel debe quedar bajo SSO. Abrir `/api/commercial/status` en un navegador con la sesión Vercel de un operador autorizado. El resultado esperado es HTTP 401 JSON de Calori con código `unauthorized`, lo que verifica que la función recibió los valores de sistema y pasó la validación de Staging. Ante un 404, cotejar el hostname exacto y la identidad de Vercel. Ante un 503, revisar la exposición de variables y el estado de las variables de Beta sin mostrar sus valores. Detener la promoción si aparece un resultado inesperado. Reservar `vercel curl` para una automatización aprobada por separado, porque puede crear un secreto de bypass. [URLs generadas](https://vercel.com/docs/deployments/generated-urls) · [Vercel curl](https://vercel.com/docs/cli/curl)
4. Ejecutar en el candidato protegido el ensayo con A y B sintéticos. Verificar autenticación válida, rechazo de emisor ajeno mediante un token de prueba sin datos ni secretos de Production, rutas ausentes, cuatro rutas permitidas, cupos, proveedores sintéticos e integridad de los registros. Mantener las sesiones de Staging en memoria y fuera de comandos visibles y registros.
5. Tras revisar el resultado y aprobar la exposición exterior, promover a `calori-mobile-beta-api.vercel.app` con `vercel promote <deployment-url>` desde el mismo ámbito, con el ID del despliegue y proyecto cotejados. Probar sin cookies de Vercel que el alias estable entrega el 401 de Calori y que acepta un JWT válido de Staging. Comprobar por separado que el hostname generado sigue protegido. Si falla el control de destino o autenticación, retirar la asignación del dominio estable en Beta y conservar la evidencia técnica. [Deployment Protection](https://vercel.com/docs/deployment-protection)

## Acceso de la app móvil

El proyecto usa SSO en modo `all_except_custom_domains`. La app debe conectarse únicamente al origen estable aprobado por HTTPS y enviar su JWT de Staging a Calori. El SSO debe seguir protegiendo candidatos y previews. Si el alias estable queda detrás del login de Vercel, detener la salida móvil. La alternativa que se debe aprobar por separado es un hostname propio exclusivo de Beta, configurado como dominio de producción del proyecto Beta bajo Standard Protection. Revisar el DNS y el cambio del origen permitido en adaptador y app antes de asignarlo. No usar contraseñas, cookies de operador ni tokens de bypass en la app. [Standard Protection](https://vercel.com/docs/deployment-protection#standard-protection)

## Evidencia y móviles físicos

Las pruebas de Windows incluyen el módulo compilado y un Auth/PostgREST simulado para comprobar el hostname exacto de Vercel, el destino de las solicitudes, el contenido de las cabeceras, el rechazo de JWT ajenos, la cuota 429 y las respuestas sintéticas. La validación previa de la clave contra el Auth real de Staging es independiente del despliegue. Los controles de HTTPS, protección e integridad A/B a través de Vercel quedan pendientes.

El reintento de Android del SHA `d146b246dc0895759a283ddaf105d28a71431536` volvió a fallar durante la resolución de dependencias de Gradle con HTTP 429 de Maven Central. El job no alcanzó la compilación del APK. [Job de Android](https://github.com/MateoLitrenta/calori-tracker/actions/runs/48564664160/job/149229473392)

Después de aprobar el ensayo alojado, registrar el origen Beta y la clave publicable de Staging en la política revisada del cliente móvil. Validar el flujo de autenticación, los orígenes de Capacitor y el entorno de distribución. Generar y firmar las compilaciones Android e iOS de Beta y probarlas en dispositivos físicos con cuentas sintéticas. iOS requiere el entorno macOS de firma y compilación.
