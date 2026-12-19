# INT.1 · Base de revisión de CALORI V1.0

## Procedencia y resolución

| Línea | Decisión |
|---|---|
| main b6d11ab8 | Incluye #154, #145 y #146. Se conserva Android, incluido PKCE físico. |
| #174 b68bc284 | Avance directo desde main. Incluye #165–172, ONB.1/1A #173 y NUT.2. Se conservan los componentes visuales, textos, temas, idiomas, modelo y cálculos. |
| #164 a6458286 | Unión de la historia comercial completa. #163 comparte HEAD con #162. Queda el 016 de #157, sin aplicar el alternativo de #159. La convergencia de #161 ya incluye material seleccionado. |
| iOS 33b983b2 | La comparación directa con #153 sólo difiere en dos documentos y vercel.json. Se incluye una vez y se preserva la referencia local original. |

Los filtros de CI y las exclusiones Vercel son la unión de ambas listas. La rama de INT.1 tiene deploymentEnabled en false. Se conservaron ambos historiales y pendientes de lanzamiento. En server/commercial.ts coexisten la resolución de identidad posterior a la autenticación y la cuota del dictado. package.json agrega el empaquetado iOS sin sustituir el laboratorio de registro. MobileEntry trata la expiración en ambas Betas. AuthModal conserva el ticket ONB para altas y prioriza el reenvío sin contraseña en Beta nativa. RegistrationEntry ofrecía un recorrido de alta inútil en iOS. La regresión de public-entry falló antes y pasó después de aplicar el cierre de Beta también en la bienvenida. Se mantiene la reanudación con ticket.

No hay cambios intencionales en las capacidades, el catálogo, los límites, el diseño ni los destinos. No habilitar ventas. No concatenar los PR antiguos. Antes de publicar, cotejar cualquier trabajo exclusivo de Windows por SHA, patch y árbol. No se puede descartar trabajo sin publicar.

## Ensayo reproducible

Node 24, npm ci, PostgreSQL 17 y PostgREST local. Definir COACH_TEST_POSTGRES_BIN, COACH_TEST_POSTGRES_TMP (directorio vacío exclusivo) y SECURITY_TEST_POSTGREST_BIN como en el workflow de esquema. Ejecutar en una máquina aislada sin credenciales reales.

```sh
node --test tests/int1-schema.test.mjs
npm test
npm run lint
npm run build
for p in api/*/tsconfig.json; do node_modules/.bin/tsc -p "$p" --noEmit || exit 1; done
```

El manifiesto ejecutable es tests/helpers/int1-schema.mjs. Solo construye una instancia nueva con los contratos ficticios de Auth y Storage del repositorio. El segundo caso crea un perfil y un registro antes de agregar los módulos pendientes. Comprueba usuarios antiguos y nuevos, aislamiento, denegación privada, rechazo de reactivación, doble recuperación de solo lectura, reanudación y conservación. No certifica una copia exacta de Staging. El ensayo GoTrue de Linux es independiente y cubre objetivos. El navegador de la Mac usa sesiones sintéticas, PostgREST y PostgreSQL reales, sin proveedores de pago. Ver también las guías móviles 8A y 8B.1. Los checks del SHA del Draft son la referencia de CI.

### Orden y dependencias bajo supabase/proposals

1. Solo en vacío, staging-v9-1/010 incluye 000, las ocho migraciones históricas y preflight. security-rls-v9-1/020 valida vínculos compuestos y aplica RLS. Reservar 000, 010 y 030 de seguridad para inspección según fase y 040 para recuperación. data-integrity-v9-1/001 y 002 corresponden al camino histórico alternativo, no se superponen al bootstrap ni al escritor V9.2.
2. transactional-records-v9-2/000 inspecciona el estado. Ensayar 001, 005 y 002 una sola vez, con clientes coordinados. Guardar snapshots de control. 003 bloquea escrituras y 004 reanuda tras verificar integridad. mobile-beta-barcode-rate-limit/001 solo donde falte. El ensayo coloca aquí el corte de actualización. 006 requiere 005 y conserva macros desconocidos.
3. commercial-v7-a en orden numérico 001–018. Catálogo, reservas y lectura 001–003, checkout y eventos 004–007, enlace RevenueCat 008, precios y crédito 009–010, informe y disputas 011–012, contexto, intención, ciclo y upgrade 013–016, identidad 017 y suscripciones nativas 018. Sin activar ventas ni vincular productos reales. ai-reliability/dictation depende de 002 y mantiene una continuación por operación.
4. ia2b/001 (objetivos), ia2c_history, ia2d_memory, onb1_registration y nut2/001, 002. ONB requiere el evento de alta de Auth antes de registrar cuentas. NUT amplía perfiles e historial sobre los contratos previos. Verificar calori_history_v1, calori_memory_v1, calori_onboarding_v1, reservas y liquidación, permisos de ejecución y ventanas por titular. Mantener los esquemas privados fuera de PostgREST y separar service_role de authenticated y anon.
5. account-deletion-8c/001 se ensaya al final exclusivamente con titulares de prueba y contratos de Storage, Auth y claves compuestas. Nunca falsear su condición de entorno sintético para instalarla.

## Instalación futura en Staging · requiere nueva autorización

1. Inventariar proyecto, versión, migraciones, firmas y definiciones RPC, triggers, grants por columna, RLS y claves. Comparar contra el manifiesto y confirmar backups restaurables en copia aislada. Bloquear ante deriva, datos huérfanos o dependencias faltantes.
2. Ensayar el delta en clon sin datos personales. No ejecutar bootstrap, fixtures, DDL ya aplicado ni protecciones exclusivas del laboratorio en remoto. Revisar por separado propuestas aún solo locales, especialmente 8C, identidad y catálogos. Exigir aprobación del delta y ventana. Suspender escrituras, comprobar conteos y aplicar por dependencia con parada al primer error y registro de versión y hash.
3. Recargar PostgREST, verificar las dos cuentas cruzadas, titular antiguo y alta con consentimiento, rechazo de anon, límites atómicos, reintentos idempotentes, memoria y conservación de registros. Reabrir solo con clientes compatibles. Ante fallo detener, revertir la transacción abierta, mantener solo lectura, restaurar copia si hubo commits incompatibles y reconciliar conteos y reservas antes de reanudar. No reponer permisos antiguos.

## Preview privada futura · sin desplegar

Crear destino aislado con aprobación explícita. La web comparte src/lib/supabaseConfig.ts con el verificador. Hoy tiene una referencia fija. Es bloqueante sustituirla en un artefacto exclusivo por URL y clave publicable de Staging y comprobar que bundle, API y callbacks rechacen Production. Nunca subir el laboratorio privado. Definir SUPABASE_AI_SECRET_KEY solo en servidor de ensayo, CALORI_COMMERCIAL_REQUIRE_SCHEMA tras validar SQL, CALORI_HISTORY_MODE verificado, CALORI_MEMORY_ENABLED y AI_COACH_GOALS_ENABLED según habilitación. Verificar límites de IA existentes. Mantener GEMINI_API_KEY ausente, usar transporte simulado aislado, sin claves Paddle, RevenueCat, webhooks, borrado ni ventas. Simular planes por fixtures internos sin exponer un endpoint administrativo.

Proteger HTML y API con acceso de equipo, HTTPS y sesiones de prueba separadas. Autorizar solo el origen exacto en Auth y retornos PKCE, probar correo sintético y reapertura desde Mac, Windows y navegador móvil. Validar denegación externa y ausencia de tráfico hacia producción. Para revertir, retirar acceso y URL de retorno, invalidar sesiones, volver al artefacto compatible y aislar la base. No promover a Production.

## Continuidad del Coach

Conservar el cierre privado IA.2E.4 y sus 37 intervenciones pendientes. No reanudar ni reutilizar la reserva como ciega. La interfaz del Coach, validación de acciones, lecturas, autenticación y liquidación siguen separadas del transporte. Son reutilizables para estudiar herramientas autorizadas en otra etapa. No se ha validado Function Calling ni la calidad real del proveedor en INT.1.
