# 7D.1 · Identidad comercial independiente del proveedor

Base de #157 en `409305af854040c952bc0fa6849890287cf45a5d`. La certificación de Paddle Sandbox en la Mac continúa con ese candidato y su laboratorio hasta 016. Esta propuesta se prueba en otra base descartable. No requiere integrar un SDK, crear clientes en RevenueCat ni habilitar ventas.

## Contrato

Una cuenta de Auth tiene a lo sumo una fila por ambiente en `commercial_private.commercial_identities`. La clave es el par `(environment, user_id)`. El `app_user_id` es un UUID opaco, único incluso entre ambientes dentro de la base. Sólo el servidor decide el ambiente y PostgreSQL genera los UUID nuevos. No se infiere propiedad por correo, dispositivo, producto ni recibo. El UUID no acredita identidad ni autoriza consumo.

| Situación | Efecto |
|---|---|
| Paddle anterior a 017 | Se copia el UUID exacto de 004, incluso si todavía no se vinculó un cliente. |
| Primera solicitud sin proveedor | Se crea una sola identidad, sin filas de Paddle, cobros, cola de sincronización ni derechos. |
| Primer checkout después de 017 | El trigger de la cuenta Paddle recupera o crea esa misma identidad bajo el bloqueo de 001. La reserva de 004 sigue devolviendo el UUID habitual. |
| Repetición o acceso desde otro dispositivo | Se devuelve la misma fila del titular autenticado en el mismo ambiente. |
| Mismo titular en otro ambiente | Se conserva un UUID separado. La operación habilitada en el laboratorio sólo resuelve Sandbox. |
| Eliminación | El control de 8C bloquea tanto altas como lecturas de identidad durante una operación pendiente. La eliminación de Auth borra la fila local en cascada. Una cuenta nueva obtiene otro UUID. Con referencias comerciales se conserva el bloqueo previo de 8C. |

La clave foránea compuesta de 017 mantiene la columna histórica de Paddle como referencia al registro de Calori. Las claves de 008 y 014 siguen apuntando al mismo valor. Se preservan la cola y las comprobaciones de [RevenueCat](paddle-revenuecat-7c2.md), los informes, la liquidación y las intenciones de 016. Las coberturas, operaciones de IA y reservas de cuota continúan bajo el titular de Auth. El catálogo y los límites de [monetización](monetizacion-7a.md) no cambian.

## Migración propuesta

1. Verificar en una copia aislada que 001–016 están completas y que se conservan las restricciones originales. Detener escritores y conservar una copia recuperable. Comparar conteos y huellas privadas por ambiente de cuentas, precios, cola, pagos, coberturas, operaciones e intenciones. No poner UUID ni recibos en informes.
2. Sólo tras aprobar esa copia, aplicar [017](../supabase/proposals/commercial-v7-a/017_commercial_identity.sql) una vez con `psql -X -v ON_ERROR_STOP=1` contra el perfil local comprobado. La transacción bloquea las tablas de origen, valida asociaciones, copia los UUID y sustituye el generador de Paddle por el vínculo central. El cambio puede bloquear escrituras. No forma parte del arranque automático.
3. Si un UUID coincide con una cuenta Auth, es nulo o inválido, está duplicado o contradice la cola o una intención, detenerse. Un fallo revierte la transacción. Revisar la fuente original con el responsable y verificar el titular antes de cualquier corrección. No rotar, fusionar ni transferir automáticamente. No reejecutar una instalación confirmada.
4. Antes de reabrir la copia, verificar una identidad por cada par histórico y cero diferencias al unir Paddle con el registro por ambiente, titular y UUID. Comparar las huellas del primer paso. Si la comprobación falla tras el commit, aislar la copia y volver a la referencia sin descartar evidencia ni restaurar sobre operaciones posteriores.

## Acceso del servidor

El runner local admite un modo exclusivo de identidad con `CALORI_COMMERCIAL_IDENTITY_MODE=synthetic-only`, `CALORI_COMMERCIAL_REQUIRE_SCHEMA=true`, la clave de servicio local en memoria y el proyecto aislado configurado en `http://127.0.0.1:56321`. Requiere el esquema comercial habilitado en esa copia y cuentas sintéticas de `example.test`. No requiere claves de proveedores. Dejar ausentes los modos de cotización y upgrade y las ventas desactivadas. El checkout versionado con Supabase alojado rechaza este modo.

Ejecutar `node scripts/staging/run-paddle-sandbox.mjs` únicamente en esa copia. Usar `POST /api/commercial/identity` desde `http://127.0.0.1:4230`, sesión Bearer y cuerpo vacío, sin parámetros. Rechaza origen ajeno y entradas de selección. Verifica la sesión con Auth antes de pasar el titular a la RPC. La respuesta privada contiene únicamente `appUserId` y usa `no-store`. No incluirlo en logs, URL ni analítica. `GET /api/commercial/status` no crea ni publica identidades.

La tabla tiene RLS y carece de permisos directos para clientes y rol de servicio. Sólo el servidor invoca la RPC con su credencial de servicio. La función interna que acepta el ambiente no se concede al rol de servicio. El trigger impide reasignar titular, ambiente o UUID. El modo de inscripción queda fuera del backend móvil y se rechaza en Vercel.

## Evidencia reproducible

Con Node 24 y PostgreSQL 17 local ejecutar `node --test tests/commercial-identity.test.mjs tests/commercial-identity-api.test.mjs`. Verificar que la prueba de concurrencia no se omita. Se usan tres sesiones reales de PostgreSQL descartable, PGlite, el SQL de 8C con contratos locales de Auth y Storage y HTTP simulado para la sesión y RevenueCat. Se comparan los datos antes y después de migrar, se comprueban los tres planes, un consumo, una intención pendiente, dos ambientes, aislamiento, rechazos, reversión y eliminación. No certifica servicios alojados.

## Próximo trabajo para Apple y Google

- Definir el acceso autenticado del backend móvil y el manejo de cambio de cuenta, cierre de sesión y restauración. Usar el mismo UUID de Calori en el SDK dentro del ambiente correcto. Revisar [identificación de clientes](https://www.revenuecat.com/docs/customers/identifying-customers) y [política de restauración](https://www.revenuecat.com/docs/projects/restore-behavior) antes de permitir alias o transferencias.
- Verificar por separado aplicaciones, proyectos, productos, ofertas y derechos de las tiendas. Establecer una asociación verificable por transacción original, titular y ambiente. Impedir doble cobertura o compras simultáneas incompatibles.
- Diseñar validación de recibos, webhooks autenticados y deduplicados, restauraciones, renovaciones, reembolsos y conciliación canónica. Mantener los derechos y las cuotas bajo las reglas de Calori.
- Extender 8C para detectar referencias nativas y decidir retención y desvinculación antes de crear un cliente externo. Validar después en dispositivos y entornos de prueba con autorización separada.
