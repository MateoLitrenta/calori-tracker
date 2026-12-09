# Calori Tracker

Calori registra comidas y actividad, estima el balance energético y muestra la evolución en Inicio y Datos. El Coach ayuda a interpretar registros y preparar propuestas. La aplicación usa React, TypeScript y Vite en web, y Capacitor en Android e iOS.

## Desarrollo local

Usá Node.js 24 y npm 11.

```bash
npm ci
npm run dev
```

Vite sirve la interfaz. Para recorridos autenticados con datos sintéticos, usá el laboratorio documentado. La configuración pública web está versionada y usa el proyecto web existente.

```bash
npm run lint
npx tsc -b
npm test
npm run build
```

## Desarrollo móvil

- [Calori Lab y sus requisitos locales](docs/mobile-foundation-8a.md)
- [Entornos beta y producción y preparación de enlaces](docs/mobile-distribution-8b1.md)
- [Estado actual del proyecto](docs/ESTADO_ACTUAL.md)

Los scripts `mobile:android` y `mobile:ios` preparan el APK Debug y la app de simulador de Calori Lab. Los cambios se presentan en ramas `codex/*` mediante PR en Draft.
