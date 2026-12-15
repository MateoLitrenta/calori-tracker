# 7C.3 · Fase 2C · Cotización de Sandbox desde Calori

Base comercial de #155 en `460f00817bda7d479c4926522de479957b094b96`. El [ensayo privado de 2A y el contrato de 2B](paddle-preview-compat-7c3-fase2b.md) siguen siendo la evidencia de Paddle. En 2C sólo se simuló HTTP. No se aplicó SQL a la copia retenida.

## Límite de la integración

El POST autenticado local resuelve el titular, el estado comercial y la oferta con `read_paddle_quote_context` (013 y 015). El motor existente verifica identidad, catálogo, ciclo, cobertura e importes. Para una suscripción de pago puede consultar el [GET canónico](https://developer.paddle.com/api-reference/subscriptions/get-subscription/). Sólo Pro → Ultra del mismo intervalo admite el [PATCH de preview](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/). Los demás cambios admisibles siguen como proyecciones sin token.

El transporte fija `https://sandbox-api.paddle.com`, la suscripción local, una unidad de destino, `prorated_immediately` y `prevent_change`. Adjunta la ruta y el método enviados fuera del JSON. No sigue redirecciones ni reintenta. Ante resultados ambiguos se detiene sin sustituirlos por importes simulados. La firma HMAC incluye la fuente. Caduca en el vencimiento indicado y pierde validez al reiniciar el proceso. 014 sólo permite intenciones simuladas. El modo `simulated` conserva las regresiones anteriores.

Prueba reproducible con Node 24.4.1 desde la raíz

```sh
node --test tests/paddle-quote-sandbox.test.mjs tests/paddle-sandbox-preview-contract.test.mjs tests/paddle-quote-api.test.mjs
```

La muestra mensual saneada conserva Pro v1 USD 3,99, Ultra v2 USD 9,99 y USD 4,60 exigibles en aquel instante. El caso anual usa el simulador como respuesta HTTP y PGlite hasta 015 en lectura. Ninguno predice el importe de un preview futuro.

## Mac · Ensayo pendiente de autorización

1. Verificar la integridad de la copia privada, trabajar sobre una copia aislada y conservar el original. Confirmar el checkout, Auth y PostgREST locales en `http://127.0.0.1:56321`, la versión del esquema hasta 015 y el titular sintético de 2A. Detenerse si falta contexto, cambió la cobertura o hay cancelación, descuentos, varios ítems o menos de 30 minutos hasta renovar.
2. Verificar en `commercial_private.paddle_prices` la asociación Sandbox única del producto y precio de `ultra-month-usd-v2` con el catálogo vigente. En 2A se usó en memoria. Si falta, detenerse y autorizar por separado la verificación exacta del precio con `price.read` y su asociación en la copia local. Preservar v1. Confirmar que el contexto resulta elegible y tomar huellas de pagos, cobertura, eventos, intenciones y cuotas.
3. Autorizar sólo una lectura y un preview mensuales para esa cuenta. Usar una clave efímera dedicada con sólo `subscription.read` en `CALORI_PADDLE_QUOTE_API_KEY` y la clave de servicio **local** en `SUPABASE_AI_SECRET_KEY`, ambas en memoria del servidor. El prefijo no acredita permisos. Sin clave general, checkout, webhook, Vercel, variables de upgrade ni secretos VITE. Configurar el resto en el proceso privado.

```text
CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL=http://127.0.0.1:56321
CALORI_COMMERCIAL_REQUIRE_SCHEMA=true
CALORI_PADDLE_ENVIRONMENT=sandbox
CALORI_PADDLE_LAB_ACK=synthetic-only
CALORI_PADDLE_SANDBOX_SALES=false
CALORI_PADDLE_QUOTE_MODE=sandbox_preview
```

4. Ejecutar `node scripts/staging/run-paddle-sandbox.mjs` en esa copia. Desde `http://127.0.0.1:4230` usar la sesión sintética local y enviar una vez `POST /api/commercial/quote` con `{"plan":"ultra","interval":"month"}`. Controlar un GET a `/subscriptions/{id}` y un PATCH a `/subscriptions/{id}/preview`. Verificar `preview`, `paddle_preview`, importes, crédito, impuestos, renovación, presencia de firma y vencimiento. No guardar tokens, identificadores, cabeceras ni cuerpos completos. Si falla, detenerse. Comparar las huellas locales, cerrar el proceso y retirar la clave. Un GET posterior de contraste requiere incluirlo expresamente en la autorización.
5. Para el anual conservar la cancelación de la muestra actual con ciclo incompleto. Buscar otra candidata elegible y verificar Ultra anual v2 por separado. Requiere otra aprobación.

## Alcance posterior

- Windows puede preparar pruebas de confirmación con sesión, firma, vencimiento y nueva cotización obligatoria si cambian los términos. Diseñar una extensión auditada de 014 para persistir una sola intención real por cambio, con bloqueo, huella e identidad verificable antes de enviar.
- Autorizar aparte la operación efectiva con `subscription.write`. Ante timeout mantener la intención pendiente, consultar suscripción y transacción exactas y conciliar eventos antes de decidir. Nunca reenviar a ciegas.
- Adaptar la [liquidación simulada](paddle-upgrade-settlement-7c3d2.md) al webhook firmado y deduplicado. Verificar intención, titular, origen, fondos, créditos y ciclo con la transacción canónica. Sólo tras liquidación confirmada aplicar cobertura una vez conservando historial y cuotas. Mantener la anterior ante fallo o ambigüedad.
- Tras liquidar, comprobar con autorización separada la asociación de RevenueCat, la actualización idempotente del derecho y su vencimiento. Conciliar divergencias y reintentos sin duplicar el acceso. El preview no dispara sincronización.
