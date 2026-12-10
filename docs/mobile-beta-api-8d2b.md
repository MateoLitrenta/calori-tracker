# Calori 8D.2B · API HTTPS para Beta

La base revisada es `bbd499200f53120ed99d3de53aaa67a281169d84`. El destino es el proyecto existente `calori-mobile-beta-api` (`prj_RiSAhVeACi39ND2d3NQTLrUKQz4w`) del equipo `mateolitrenta-gmailcoms-projects` (`team_69PooBaEaIT5Kd1mqaL87ztK`). El dominio asignado al proyecto es `https://calori-mobile-beta-api.vercel.app`. Queda pendiente verificar su respuesta HTTPS después de una publicación autorizada.

## Alcance e identidad

- `POST /api/ai/chat` ofrece Coach, estimaciones de comidas y entrenamientos y dictado sintéticos. Staging aplica cupos diarios de 10 solicitudes de texto, 3 de imagen y 3 de audio por usuario.
- `GET /api/coach/goals` y `POST /api/coach/goals` utilizan el JWT autenticado y las políticas RLS de Staging.
- `POST /api/foods/barcode` utiliza el catálogo sintético y el limitador existente por instancia. Su alcance distribuido se debe revisar antes de ampliar el acceso a la beta.
- `GET /api/commercial/status` requiere autenticación y devuelve `enabled: false`. Checkout, webhooks y eliminación de cuentas quedan fuera del paquete.

El adaptador exige el hostname Beta y el dispatcher comprueba las variables de sistema de Vercel en ejecución, el ID del proyecto y las huellas SHA-256 de sus claves. Las solicitudes salientes se limitan al origen exacto `https://lydxhwudfbfpcgftvrkp.supabase.co` y a los métodos y rutas explícitos de Auth y PostgREST. Se rechazan redirecciones salientes. Auth verifica la firma y la identidad. El emisor del token se comprueba antes de enviarlo a Staging. El RPC administrativo de cuotas recibe la clave moderna exclusivamente en `apikey`. Las consultas de usuario usan la clave publicable en `apikey` y el JWT de sesión en `Authorization`. Los proveedores sintéticos se resuelven dentro del proceso. Los logs de IA contienen métricas técnicas y códigos de resultado.

## Configuración de Vercel

Estas tres variables ya existen en el ambiente **Production del proyecto Beta**.

- `CALORI_MOBILE_STAGING_ACK`
- `CALORI_MOBILE_STAGING_SUPABASE_URL`
- `CALORI_MOBILE_STAGING_PUBLISHABLE_KEY`

`CALORI_MOBILE_STAGING_SERVICE_KEY` queda pendiente. Tras autorizar su carga, abrir Vercel en el equipo indicado arriba, seleccionar `calori-mobile-beta-api`, comprobar el ID en **Settings → General** y abrir **Settings → Environment Variables**. Agregar la variable al proyecto como **Secret** (o **Sensitive**, según la pantalla), elegir únicamente el ambiente **Production** del proyecto Beta y pegar en el campo privado la misma `sb_secret_` de Staging que ya validó Auth con HTTP 200. Guardar y comprobar únicamente el nombre, el tipo y el ambiente. Evitar variables compartidas, archivos `.env` y `vercel env pull`. Verificar la exposición de las variables de sistema `VERCEL`, `VERCEL_ENV` y `VERCEL_PROJECT_ID` en la configuración Beta. Solicitar autorización para cualquier cambio de ajuste que falte. [Variables de sistema](https://vercel.com/docs/environment-variables/system-environment-variables) · [Variables sensibles](https://vercel.com/docs/environment-variables/sensitive-environment-variables)

## Primer despliegue tras la revisión

1. Confirmar el SHA aprobado, el destinatario exacto y la protección vigente en Vercel Beta. Desde el checkout revisado, ejecutar en PowerShell:

   ```powershell
   $betaFingerprint = Join-Path $env:LOCALAPPDATA 'Calori\8D2B\staging-service-key.sha256'
   npm run beta:api:build -- --service-fingerprint-file $betaFingerprint
   ```

   El script genera un directorio temporal con solo cuatro funciones Node.js 24 y la configuración Build Output API. Solo recibe la huella. La clave privada permanece fuera de la compilación. Sin huella el paquete devuelve 503 para rutas admitidas y sirve para comprobar el cierre seguro.
2. Revisar el contenido de ese directorio y fijar `$betaArtifact` a la ruta emitida. Usar una sesión autenticada de Vercel CLI en el equipo correcto. Verificar que el proyecto y el dominio del candidato pertenezcan al ID Beta. Usar el ID explícito con el paquete precompilado para que la CLI no seleccione otro proyecto. El siguiente comando sube un candidato al ambiente Production de **Beta** sin promover sus dominios:

   ```powershell
   vercel deploy --prebuilt --prod --skip-domain --cwd "$betaArtifact" --scope mateolitrenta-gmailcoms-projects --project prj_RiSAhVeACi39ND2d3NQTLrUKQz4w
   ```

   Comprobar los metadatos de despliegue y que la URL generada conserve su protección. El ensayo funcional se realiza en el hostname estable que acepta la API. La subida del candidato y la asignación del dominio requieren autorización. [Vercel CLI](https://vercel.com/docs/cli/deploy) · [Build Output API](https://vercel.com/docs/build-output-api/primitives)
3. Tras aprobar la exposición exterior, promover a `calori-mobile-beta-api.vercel.app` con `vercel promote <deployment-url>` desde el mismo ámbito, tras verificar nuevamente el ID del despliegue y el proyecto Beta. Verificar que el host estable entregue el 401 propio de Calori sin sesión y que las URLs generadas sigan protegidas. Si Vercel exige inicio de sesión en ese dominio, detenerse y revisar una excepción de hostname con el responsable. Conservar la protección de Vercel y mantener las credenciales de automatización fuera de la app. [Deployment Protection](https://vercel.com/docs/deployment-protection)
4. Ejecutar en HTTPS el ensayo con A y B sintéticos: autenticación, emisor ajeno mediante un token de prueba sin datos ni secretos de Production, rutas ausentes, cuatro rutas permitidas, cupos, proveedores sintéticos e integridad de los registros. Si falla el control de destino o de autenticación, retirar la asignación del dominio estable en Beta y conservar la evidencia técnica.

## Evidencia y móviles físicos

Pasaron 56 pruebas en Windows, TypeScript, build web y compilación del artefacto Beta con y sin huella. Lint terminó sin errores y con avisos preexistentes. Las pruebas incluyen el módulo compilado y un Auth/PostgREST simulado para comprobar la selección de destino, el contenido de las cabeceras, el rechazo de JWT ajenos antes de contactar Auth, el cierre ante variables incorrectas, la cuota 429 y las respuestas sintéticas. La validación previa de la clave contra el Auth real de Staging es independiente del despliegue. Los controles de HTTPS, protección e integridad A/B a través de Vercel quedan pendientes.

Después de aprobar el ensayo alojado, registrar el origen Beta y la clave publicable de Staging en la política revisada del cliente móvil. Validar el flujo de autenticación, los orígenes de Capacitor y el entorno de distribución. Generar y firmar las compilaciones Android e iOS de Beta y probarlas en dispositivos físicos con cuentas sintéticas. iOS requiere el entorno macOS de firma y compilación.
