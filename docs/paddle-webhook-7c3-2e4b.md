# 7C.3 · Recepción de webhooks en Sandbox · 2E.4B

Base #161, propuesta 016. El gateway sólo reenvía POST exacto de /api/commercial/paddle/webhook a loopback. El único origen admisible para el túnel es 127.0.0.1:4231. Usar Node 24 y un único runner por intención.

## Recepción y recuperación

En sandbox_once el runner verifica HMAC sobre los bytes originales, tiempo, tipo y correlación de suscripción e intención. Rechaza los prefijos de simulación. Para los tres eventos admitidos persiste datos mínimos en SQLite local antes del 200. Un fallo de persistencia devuelve 503. El 200 acredita recepción, sin conceder cobertura. La ruta general conserva su comportamiento.

La carpeta privada ~/.calori-paddle-inbox debe quedar fuera del proyecto, en almacenamiento local protegido. Conservar la base y su WAL juntos. El registro se vincula al secreto del destino, UUID y suscripción mediante MAC. No rotar el secreto ni cambiar usuario, carpeta o destino con trabajo pendiente. Con el runner detenido, respaldar la carpeta privada según la política del laboratorio. Consultar sólo conteos de estado mediante SELECT done,count(*) FROM inbox GROUP BY done. Un registro terminado puede corresponder también a un evento ignorado o duplicado.

El trabajador recupera pendientes al iniciar, serializa entregas y reintenta errores con espera creciente hasta 60 segundos entre intentos. Mantener disponible la misma copia PostgreSQL. Para recuperar, arrancar con el mismo contexto, secreto y clave sólo de lectura, sin clave de cambio. La bandeja SQL y 016 deduplican incluso tras interrupción entre aplicar y marcar localmente. La recuperación nunca repite el cambio. Si hay discrepancias o reintentos persistentes, detener el trabajador y revisar estado y evidencia antes de continuar. No eliminar filas, fabricar firmas ni restaurar una copia para reenviar. Exigir liquidación confirmada, identidad, captura, vencimiento y cuotas.

## Certificación

El ensayo sintético mensual en loopback con 5,4 segundos inyectados pasó de 5409 ms a 9 ms en el primer acuse válido. Se usaron consultas de Paddle simuladas y PGlite aislado. El duplicado y el evento atrasado conservaron un solo pago nuevo. Estos tiempos no miden la red externa.

Usar Simulation exclusivamente para el simulador oficial, con receptor sin credenciales comerciales ni acceso a 016. No mezclar su destino, secreto ni bandeja con Platform. La entrega oficial, el HTTPS público y la liquidación de una transacción efectiva requieren evidencia independiente. El cambio efectivo sigue pendiente de autorización.
