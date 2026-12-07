# Monetización 7A · costes y transición

Modelo económico v1, 4 de diciembre de 2026. Los importes comerciales en esta proyección corresponden al catálogo inicial en USD. Las cifras de uso, conversión, mezcla de planes e infraestructura variable son supuestos para decidir si procede la activación comercial.

La propuesta de precios y límites para la tercera entrega está en revisión. Esta especificación conserva los valores del catálogo del laboratorio que sustentan el modelo. [Suscripciones y landing](suscripciones-landing.md)

## Capacidades comprobadas en la base de Calori

- **Registro e historial.** Inicio permite cargar comidas, entrenamientos, pasos, agua y peso y consultar el calendario. Datos incluye gráficos de Semana, Mes y Año. Perfil permite editar datos personales y la preferencia energética y consultar logros y objetivos históricos. El registro manual usa sus contratos de escritura y confirmación habituales sin consumir IA. [Inicio](../src/components/DailyPanel.tsx) · [Datos](../src/components/ChartsView.tsx) · [Perfil](../src/components/ProfileView.tsx)
- **Coach, estimaciones y dictado.** Existen conversación, estimaciones nutricionales por texto y foto, estimaciones deportivas, transcripción y propuestas de registros que requieren confirmación. El dictado transcribe por separado del envío posterior del texto. La revisión, el guardado y las operaciones manuales de los registros son determinísticos tras la propuesta. [API de IA](../api/ai/chat.ts) · [Coach](../src/components/ChatView.tsx)
- **Observaciones y evidencias.** Calori calcula observaciones a partir de los registros y, cuando están disponibles, los objetivos confirmados. Las tarjetas muestran hoy o los últimos siete días. El análisis de hábitos ya construye ventanas de 7, 14 y 30 días, comparaciones con la ventana anterior y sus denominadores de cobertura. Las respuestas largas usan esa evidencia en texto. [Observaciones](../src/utils/coachProactive.ts) · [Ventanas y comparativas](../src/utils/habitInsights.ts)
- **Objetivos deportivos.** El producto cuenta con objetivos de sesiones y días con pasos, propuestas separadas, confirmación, actualización, cancelación y cierre histórico. Su disponibilidad sigue dependiendo del control de objetivos del entorno. La autorización comercial para altas y el límite de activos complementan ese control. Una reducción de plan conserva los objetivos confirmados y su seguimiento. [API de objetivos](../api/coach/goals.ts) · [Ciclo persistido](../server/coachGoals.ts)
- **Planificación y recomendaciones.** El Coach puede responder con recomendaciones de una jornada, propuestas de comidas y una sesión de entrenamiento. La distinción comercial de Pro y Ultra se apoya en la evidencia histórica autorizada. Pendientes para la planificación avanzada de Ultra quedan el contrato estructurado, la validación de planes de varios días y programas semanales, su revisión, ajuste y eventual persistencia. Las indicaciones actuales del modelo generan texto conversacional para esos pedidos. Las modalidades y el acceso a registros deben autorizarse en el servidor antes de invocar el proveedor. [Instrucciones de planificación](../server/coachCoaching.ts) · [Contrato de conversación](../api/ai/chat.ts)

El historial propio sigue disponible desde Inicio, Datos y Perfil con cualquier plan. El historial de conversaciones se conserva en el almacenamiento del navegador por cuenta. La capa comercial debe mantener disponible su consulta y conservar la clave y el contenido ya guardado al cambiar de plan. [Almacenamiento de Coach](../src/lib/coachConversation.ts)

## Catálogo y contrato comercial

| Capacidad | Free | Pro | Ultra |
| --- | ---: | ---: | ---: |
| Precio mensual en USD | 0 | 3,99 | 5,99 |
| Precio anual anticipado en USD | 0 | 16,99 | 22,99 |
| Solicitudes de IA por día UTC | 2 | 10 | 30 |
| Solicitudes de IA por mes calendario UTC | 30 | 100 | 200 |
| Fotografías por día UTC | 1 | 2 | 6 |
| Dictados por día UTC | 0 | 3 | 10 |
| Objetivos deportivos activos | 0 | 3 | 8 |
| Coach y estimación de entrenamientos | — | Sí | Sí |
| Ventanas de análisis de Coach | — | 7 días | 7, 14 y 30 días |
| Planificación comercial acordada | — | Básica | Avanzada |

Las estimaciones de comidas de Free incluyen texto y foto dentro del mismo cupo total. El registro manual y el historial completo, los gráficos de Semana, Mes y Año, perfil, idiomas y temas están incluidos en todos los planes. El catálogo en PostgreSQL fija capacidades, identificadores internos y precios iniciales en centavos enteros con moneda, mercados, versión y vigencia. La tabla de esta página describe ese catálogo para revisión. [Catálogo y permisos](../supabase/proposals/commercial-v7-a/001_catalog.sql) · [Tipos compartidos](../src/types/commercial.ts)

`GET /api/commercial/status?lang=es` verifica el JWT con Auth. Devuelve `{ enabled: false }` durante la etapa compatible o bien `{ enabled: true, entitlements, usage }`. `entitlements` contiene plan, suscripción vigente o histórica más reciente, límites, capacidades y precios. `usage` contiene las cuatro bolsas `daily`, `monthly`, `photoDaily` y `audioDaily` con límite, utilizado y restante, más `nextDailyReset` y `nextMonthlyReset`. Los límites diarios y mensuales operan simultáneamente. Los valores restantes pueden ser cero aun cuando el consumo histórico supere el límite tras un downgrade. Los lectores privados pueden usar este contrato para mostrar información comercial sin decidir permisos en el navegador. [API de consulta](../api/commercial/status.ts) · [Cliente autenticado](../src/services/commercial.ts) · [Catálogo bilingüe](../src/i18n/commercial.ts)

Para `POST /api/ai/chat`, la interfaz genera un UUID por operación y lo envía en `Idempotency-Key`. Cada intento técnico de la misma operación conserva la reserva comercial. Si un cliente reintenta una solicitud HTTP, debe reutilizar el identificador y el mismo cuerpo. Un duplicado devuelve 409 sin una llamada nueva. Se conserva un resumen de la operación y una huella con clave para distinguir un cuerpo distinto con el mismo ID. Los clientes anteriores reciben una referencia generada por solicitud cuando omiten el encabezado. El cupo comercial se devuelve si el servidor detecta que no se produjo un resultado utilizable. Si el proceso termina sin liquidar, a los cinco minutos la reserva caducada deja de ocupar cupo. `reconcile_commercial_ai` materializa esas expiraciones por lotes desde un rol privilegiado. Un resultado ya procesado cuyo envío se perdió se registra como consumido. La API deja fuera del ledger el contenido del resultado.

La protección técnica vigente de Gemini aplica por intento, incluso si se devuelve una reserva comercial. Antes de activar, verificar que los techos técnicos del entorno permiten alcanzar todos los cupos anunciados con margen para reintentos. La reserva vuelve a verificar la capacidad de análisis con el plan vigente, incluida la ventana de comparación que se adjuntará a Gemini. Pro envía evidencia de su ventana de siete días. Los fallos de verificación devuelven 503 en las operaciones comerciales. Confirmar, editar o eliminar registros manuales o resolver una decisión de objetivo determinística sigue sin consumir IA. [Reservas, reconciliación y metas](../supabase/proposals/commercial-v7-a/002_ai_quota.sql)

## Validación y handoff de integración

En un laboratorio independiente, instalar primero el esquema de la rama base y cargar registros sintéticos. Aplicar en orden `001_catalog.sql` y `002_ai_quota.sql`. Verificar precios y vigencia, permisos de lectura, conservación de datos preexistentes y límites desactivados. Para probar el modo comercial, utilizar `CALORI_COMMERCIAL_REQUIRE_SCHEMA=true` en el proceso aislado y activar el singleton de base exclusivamente en esa copia de datos. Antes de una futura activación, verificar el esquema y la configuración en todas las revisiones que reciban tráfico, retirar las revisiones del modo anterior y dejar que terminen sus solicitudes en curso. La lectura del contrato pertenece a la sesión actual y los errores del servidor usan códigos localizados en el cliente. En 7B la interfaz puede consultar y presentar ese contrato para la cuenta activa. La autorización permanece en los puntos de ejecución respaldados por la base. [Pruebas de catálogo](../tests/commercial-catalog.test.mjs) · [Pruebas de cuotas y concurrencia](../tests/commercial-quota-postgres.test.mjs) · [Pruebas de API](../tests/commercial-api.test.mjs)

## Medición de Gemini

Se usa la tarifa Standard de pago de Gemini Developer API para `gemini-3.5-flash-lite`, verificada el 4 de diciembre de 2026. Por millón de tokens, la entrada de texto, imagen, vídeo o audio cuesta USD 0,30, la lectura de entrada en caché USD 0,03 y la salida con pensamiento USD 2,50. La tabla oficial también lista USD 1,00 por millón de tokens-hora para almacenar caché de contexto. La proyección usa la tarifa de pago, sin depender de créditos, cupo gratuito, Batch o Flex. Las solicitudes actuales usan `generateContent` sin aprovisionar caché explícita ni habilitar búsquedas. [Tarifas de Google](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)

`gemini-developer-standard-2026-12-04-v1` expresa cada estimación en nanoUSD enteros, con un nanoUSD igual a una milmillonésima de dólar. Cuenta la entrada en caché como parte del prompt y descuenta esa porción antes de aplicarle su tarifa. La salida suma candidatos y pensamiento una vez. Cuando falta uno de esos dos contadores, el total coherente menos el prompt y la entrada de herramientas permite recuperar la salida conjunta. Los subcontadores ausentes conservan el valor nulo. La caché sin informar se valora como entrada ordinaria. Si faltan datos para valorar la salida, el total es inconsistente, el modelo difiere o se reporta otro nivel de servicio, el coste queda sin estimar. Cada intento técnico medido tiene su propia estimación. [Referencia de uso de Google](https://aistudio.google.com/api-reference/generate-content#Resource:GenerateContentResponse) · [Cálculo versionado](../server/aiCost.ts)

El coste monetario se estima con el precio versionado y los contadores informados. Un intento con error o timeout puede haber generado coste incluso cuando el proveedor omite el recuento. En revisiones de gasto, comparar intentos con estimación disponible e intentos totales y conciliar con la facturación del proveedor. Conservar versión e importe en las observaciones históricas y publicar una nueva versión cuando cambie la tarifa. Los registros técnicos deben incluir únicamente identificadores autorizados, modalidad, modelo, conteos, latencia y resultado.

## Ingreso equivalente y comisiones

La mensualidad se cobra mes a mes. El anual se cobra por adelantado y otorga doce meses. Dividir el cobro anual por 12 da el equivalente mensual para comparar costes, mientras el flujo de caja conserva el cobro al comienzo del período. Esta tabla usa porcentajes hipotéticos aplicados proporcionalmente al bruto y redondea sólo al presentar importes.

| Plan y período | Cobro USD | Equivalente mensual bruto | Neto con 5 % | Neto con 15 % | Neto con 30 % |
| --- | ---: | ---: | ---: | ---: | ---: |
| Free | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 |
| Pro mensual | 3,99 | 3,99 | 3,79 | 3,39 | 2,79 |
| Pro anual | 16,99 | 1,42 | 1,35 | 1,20 | 0,99 |
| Ultra mensual | 5,99 | 5,99 | 5,69 | 5,09 | 4,19 |
| Ultra anual | 22,99 | 1,92 | 1,82 | 1,63 | 1,34 |

Las doce mensualidades cuestan USD 47,88 para Pro y USD 71,88 para Ultra. Los anuales ahorran 64,5 % y 68,0 % respectivamente sobre esos importes.

## Supuestos reproducibles

Los tokens por intento se indican como entrada / candidatos / pensamiento. Para estimar prudentemente, todos los escenarios suponen caché nula. El escenario de cupo máximo usa 30 días UTC y una carga de tokens alta, con todos los usuarios agotando su cupo. Los valores de tokens sirven como escenarios de estrés y quedarán sujetos a la distribución observada del proveedor.

| Modalidad | Bajo | Medio | Alto | Cupo máximo |
| --- | ---: | ---: | ---: | ---: |
| Comida por texto | 250 / 90 / 0 | 600 / 180 / 60 | 1200 / 300 / 120 | 1500 / 430 / 82 |
| Comida por foto | 650 / 100 / 14 | 1500 / 220 / 80 | 4000 / 300 / 120 | 8500 / 430 / 82 |
| Entrenamiento | 300 / 90 / 0 | 700 / 180 / 55 | 1000 / 300 / 120 | 1500 / 430 / 82 |
| Coach | 6000 / 350 / 70 | 11000 / 500 / 240 | 22000 / 1000 / 650 | 35000 / 1500 / 548 |
| Dictado | 200 / 120 / 40 | 650 / 200 / 110 | 1800 / 350 / 250 | 3200 / 600 / 424 |

En los tres primeros niveles, la mezcla porcentual por modalidad sigue el orden de la tabla. Para Free es 75 / 25 / 0 / 0 / 0, para Pro 25 / 15 / 10 / 40 / 10 y para Ultra 18 / 15 / 12 / 45 / 10. En el máximo, Free usa una foto diaria y Pro y Ultra dedican el cupo a Coach, la opción más cara de la muestra. El factor de intentos técnicos incluye reintentos y trabajo que pudo ser facturado aunque la solicitud comercial se haya devuelto. Es un multiplicador esperado en la proyección. En operación, los reintentos internos de una misma acción comparten su solicitud comercial.

| Uso | Solicitudes Free / Pro / Ultra al mes | Intentos por solicitud Free / Pro / Ultra | Foto y archivos retenidos por 1000 usuarios activos | IA por Free / Pro / Ultra, USD |
| --- | --- | --- | ---: | --- |
| Bajo | 5 / 15 / 25 | 1,02 / 1,02 / 1,02 | 50 GB | 0,0018 / 0,0209 / 0,0381 |
| Medio | 12 / 40 / 75 | 1,05 / 1,05 / 1,05 | 150 GB | 0,0112 / 0,1097 / 0,2229 |
| Alto | 24 / 80 / 160 | 1,15 / 1,15 / 1,15 | 400 GB | 0,0447 / 0,4893 / 1,0642 |
| Cupo máximo | 30 / 100 / 200 | 1,25 / 2,00 / 2,00 | 800 GB | 0,1436 / 3,1240 / 6,2480 |

Calcular cada fila con estas expresiones, usando importes antes de redondear:

```text
USD/intento = (tokens_entrada × 0,30 + (tokens_candidatos + tokens_pensamiento) × 2,50) / 1.000.000
IA por usuario = solicitudes × intentos_por_solicitud × suma(peso_modalidad × USD/intento)
Ingreso bruto = suma(usuarios_plan × (precio_mensual × fracción_mensual + precio_anual / 12 × fracción_anual))
Ingreso neto = bruto × (1 - comisión)
Infraestructura = 45 + 0,02 × usuarios_activos + máximo(0, GB_archivos - 100) × 0,0213
Contribución = ingreso neto - infraestructura - suma(usuarios_plan × IA por usuario)
Margen de contribución = contribución / ingreso neto
```

Una consulta media de Coach estima USD 0,00515 por intento a partir de 11.000 tokens de entrada y 740 de salida conjunta. Los USD 45 fijos son una referencia de Vercel Pro de un asiento más un proyecto Supabase Pro inicial. El modelo añade USD 0,02 por usuario activo como supuesto de sobrecostes variables de cómputo, base de datos y transferencia. Los archivos están separados de esos sobrecostes. Supabase incluye 100 GB en Pro y calcula exceso según GB-hora, aproximado aquí con GB medios durante el mes. En la operación real hay que medir el inventario total, incluidos archivos conservados de cuentas inactivas. El modelo cubre proveedor, comisión, infraestructura y archivos. Quedan fuera de la contribución proyectada impuestos, reembolsos, soporte, adquisición, salarios y otros gastos de operación. [Vercel Pro](https://vercel.com/docs/plans/pro-plan) · [Supabase Pro](https://supabase.com/pricing) · [Almacenamiento Supabase](https://supabase.com/docs/guides/platform/manage-your-usage/storage-size)

## Resultados para 1000 usuarios activos

El caso central tiene 900 Free, 70 Pro y 30 Ultra, con mitad de suscriptores anuales en cada plan de pago. Genera USD 307,79 brutos mensuales equivalentes y USD 292,40 / 261,62 / 215,45 después de comisiones de 5 % / 15 % / 30 %.

| Uso | IA total | Infraestructura y archivos | Contribución 5 % | Contribución 15 % | Contribución 30 % |
| --- | ---: | ---: | ---: | ---: | ---: |
| Bajo | 4,19 | 65,00 | 223,22 | 192,44 | 146,27 |
| Medio | 24,40 | 66,07 | 201,94 | 171,16 | 124,99 |
| Alto | 106,42 | 71,39 | 114,59 | 83,81 | 37,64 |
| Cupo máximo | 535,38 | 79,91 | −322,89 | −353,67 | −399,84 |

Con comisión de 15 %, el margen de contribución del caso central es 73,6 % en uso bajo, 65,4 % en medio, 32,0 % en alto y −135,2 % en el máximo. La siguiente sensibilidad mantiene uso medio y las mismas tarifas e infraestructura. La proporción anual se aplica a ambas categorías pagas.

| Conversión y mezcla | Free / Pro / Ultra | Anuales | USD bruto mensual | Contribución 5 % | Contribución 15 % | Contribución 30 % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 3 % | 970 / 24 / 6 | 70 % | 71,34 | −13,08 | −20,21 | −30,91 |
| 10 % | 900 / 70 / 30 | 50 % | 307,79 | 201,94 | 171,16 | 124,99 |
| 20 % | 800 / 120 / 80 | 80 % | 450,13 | 321,64 | 276,63 | 209,11 |

El punto de equilibrio de conversión del caso central es cerca de 3,1 % con uso medio y 5,8 % con uso alto, manteniendo el reparto de pago 70 % Pro y 30 % Ultra, mitad anual y comisión de 15 %. Sale de dividir el coste de cada cuenta Free más infraestructura por usuario por la diferencia entre el ingreso neto medio de cada suscriptor y su coste de IA, añadiendo el coste Free evitado al convertir. En el estrés máximo el coste de IA del usuario pago medio supera su ingreso neto aun antes de financiar el grupo Free.

Los precios y límites pueden sostener la mezcla central con demanda moderada. Los anuales tienen riesgo de pérdida con uso intensivo. En el estrés máximo, un único intento de Coach por solicitud ya costaría USD 1,56 por Pro y USD 3,12 por Ultra, por encima de sus ingresos anuales equivalentes con una comisión de 15 %, antes de infraestructura. Antes de la activación, medir percentiles de tokens, casos con costes ausentes, intentos por operación, consumo de fotos y audio, tasa de conversión y coste por cohorte. Si se confirma el riesgo, revisar junto al equipo la compactación de contexto, el uso de respuestas determinísticas cuando corresponda y el crecimiento gradual de la cohorte de lanzamiento. Cualquier ajuste de precios o límites requiere decisión explícita y comunicación en el catálogo.

## Transición comercial y proveedores futuros

1. **Preparación.** Mantener desactivado el switch autoritativo en la base y conservar las rutas anteriores para usuarios existentes y clientes antiguos. Validar migraciones, RPC, RLS, consumo y contratos sobre registros preexistentes del laboratorio. Una ausencia de esquema durante el despliegue compatible se maneja mediante `CALORI_COMMERCIAL_REQUIRE_SCHEMA`. Antes de habilitar cualquier cohorte, exigir el esquema y su resolución efectiva para que una falla de consulta cierre las operaciones premium. El registro manual y la lectura de datos propios conservan sus rutas de siempre.
2. **Activación futura.** Requiere aprobación explícita. Confirmar el catálogo vigente, las reglas publicadas de cambio de plan, los accesos de cuentas preexistentes y el tratamiento de fallos antes de activar en entorno autorizado. Mantener la cuota diaria y mensual UTC ligada a la cuenta y al tipo de operación. La frecuencia de cobro, el cambio de plan, el idioma y el dispositivo dejan intacto el consumo acumulado durante el período UTC. El cierre de objetivos mantiene su zona horaria del producto. Una reversión del switch deja intactos el historial y la medición ya acumulada.
3. **Vigencia y conservación.** Resolver los permisos con la identidad autenticada y la suscripción vigente leída en servidor. Conservar los precios y períodos pactados en cada suscripción y su historial. La cancelación al final del período mantiene el acceso hasta el vencimiento y desmarca la renovación. En downgrade o expiración, conservar registros, perfil, logros, conversaciones existentes y objetivos confirmados. Permitir seguir y cancelar objetivos existentes. Bloquear nuevas altas mientras la cuenta esté en el límite de activos o por encima.
4. **Modelo de pagos.** Mantener separados catálogo interno, referencia del proveedor, transacción, notificación verificada y proyección de acceso. Cada adaptador futuro debe verificar la identidad origen, ambiente, firma o consulta autenticada, producto, vigencia y titular antes de normalizar el evento. Usar referencias opacas únicas por proveedor y ambiente para compra, suscripción y evento, registrar las transiciones una sola vez y reconciliar fuera de orden con el estado autorizado del proveedor. Tratar alta, renovación, fallo de pago, período de gracia, cancelación, expiración, reembolso y revocación como transiciones explícitas. Un cambio de precios publica una versión nueva, conservando el importe histórico. El pago web delegará la captura de tarjeta al proveedor.
5. **App Store y Google Play.** Incorporar restauración de compras como una solicitud autenticada que verifica la transacción con el proveedor y la vincula con la cuenta de Calori; una transacción existente se resuelve idempotentemente. Los conflictos entre titularidades requieren resolución explícita y no asignaciones por metadata editable. Para Apple, verificar transacciones y notificaciones de servidor. Para Google Play, confirmar el estado completo con Developer API al recibir una notificación en tiempo real. Probar sandbox y producción como ambientes separados cuando llegue la integración. [Notificaciones de App Store](https://developer.apple.com/documentation/appstoreservernotifications) · [Notificaciones de Google Play](https://developer.android.com/google/play/billing/rtdn-reference)

## Antes de la activación comercial

- Medir el gasto real de Gemini por plan y cohorte, incluidos reintentos, modalidades y recuentos ausentes. Confirmar la rentabilidad anual con consumo observado, conversión, comisiones y costes de operación.
- Completar la planificación avanzada estructurada de Ultra. Mantener la descripción comercial de 7B limitada a las capacidades comprobadas.
- Elegir los proveedores de pago y comprobar la compatibilidad con Apple App Store y Google Play. Vincular las compras, renovaciones, cambios de plan, cancelaciones y restauraciones en entornos de prueba.
- Aprobar la transición de usuarios existentes y el calendario de activación. El laboratorio de 7B usa cuentas sintéticas. Los controles de contratación, gestión y restauración quedan preparados para 7C.

## Publicidad como opción futura

Evaluar publicidad nativa discreta en Free y, de forma separada, una modalidad voluntaria con recompensa. Si se aprueba incorporarla, evaluar una experiencia premium sin anuncios. La evaluación debe medir ingreso incremental, retención, conversión y el impacto en las tareas de registro. Proteger los datos personales, nutricionales y deportivos, y excluirlos de la segmentación y de los datos enviados a terceros. El catálogo y la interfaz de 7B conservan sus capacidades actuales mientras se evalúa la propuesta.
