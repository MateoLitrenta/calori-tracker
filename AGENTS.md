# Calori Tracker

- Consultá [el estado actual](docs/ESTADO_ACTUAL.md) y confirmá los PR en GitHub cuando haya discrepancias.
- Comprobá el árbol y el upstream antes de sincronizar. Usá `git fetch origin` y `git pull --ff-only` si la rama está limpia y sin commits exclusivos. Preservá los cambios y consultá en caso de divergencia.
- Desarrollá desde `main` en ramas `codex/*`. Presentá los cambios mediante PR en Draft y dejá la decisión de merge al responsable.
- Compartí resultados de pruebas, TypeScript, lint y build. Para móvil, seguí las guías de [laboratorio](docs/mobile-foundation-8a.md) y [distribución](docs/mobile-distribution-8b1.md).
- Pedí autorización explícita antes de tocar servicios remotos de producción, publicar en tiendas, activar pagos, migrar datos o realizar operaciones destructivas. Mantené credenciales privadas fuera del repositorio y de los builds.
