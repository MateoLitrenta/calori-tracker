# Revisión visual de Paddle Sandbox

Las capturas se hicieron en Chrome con cuentas sintéticas. El laboratorio sirve la compilación local de Calori, genera el catálogo comercial en PostgreSQL en memoria e intercepta la autenticación, las respuestas de checkout y el portal. La prueba de navegador no procesa pagos ni envía solicitudes a Paddle.

- [Planes anuales en español, 1440 px y tema oscuro](01-planes-anuales-es.jpg)
- [Pago simulado pendiente de verificación, con Free todavía vigente](02-pago-pendiente-verificacion.jpg)
- [Coach Free sin conversaciones anteriores, en inglés a 320 px y tema claro](03-coach-free-en.jpg)
- [Acceso al portal desde Perfil en español, a 390 px y tema oscuro](04-gestion-perfil-es.jpg)

## Repetir en Chrome y WebKit

Desde la raíz del checkout, ejecutá en PowerShell la compilación y la Preview local.

```powershell
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1 --port 4230 --strictPort
```

En otra terminal, apuntá a tu instalación de Playwright y ejecutá el ensayo. Si usás un puerto distinto, definí `CALORI_COMMERCIAL_QA_ORIGIN` con esa URL de loopback. El comando no guarda nuevas capturas salvo que definas `CALORI_PADDLE_UI_EVIDENCE` con un directorio de salida.

```powershell
$env:PLAYWRIGHT_MODULE = 'C:/Users/matel/AppData/Local/ms-playwright-go/1.57.0/package/index.mjs'
$env:PLAYWRIGHT_BROWSERS_PATH = 'C:/Users/matel/Documents/ChatGPT/CALORI/.stage4-evidence/.browsers'
node scripts/staging/check-paddle-ui.mjs
```
