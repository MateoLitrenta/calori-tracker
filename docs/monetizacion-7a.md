# Monetización 7A · costes y transición

Modelo económico v2, 7 de diciembre de 2026. La proyección usa los precios comerciales aprobados en USD, los límites vigentes y los supuestos de uso, conversión, mezcla de planes e infraestructura de 7A. La aprobación de los importes es independiente de la activación de las ventas. [Suscripciones y landing](suscripciones-landing.md)

## Capacidades comprobadas en la base de Calori

- **Registro e historial.** Inicio permite cargar comidas, entrenamientos, pasos, agua y peso y consultar el calendario. Datos incluye gráficos de Semana, Mes y Año. Perfil permite editar datos personales y la preferencia energética y consultar logros y objetivos históricos. El registro manual usa sus contratos de escritura y confirmación habituales sin consumir IA. [Inicio](../src/components/DailyPanel.tsx) · [Datos](../src/components/ChartsView.tsx) · [Perfil](../src/components/ProfileView.tsx)
- **Coach, estimaciones y dictado.** Existen conversación, estimaciones nutricionales por texto y foto, estimaciones deportivas, transcripción y propuestas de registros que requieren confirmación. El dictado transcribe por separado del envío posterior del texto. La revisión, el guardado y las operaciones manuales de los registros son determinísticos tras la propuesta. [API de IA](../api/ai/chat.ts) · [Coach](../src/components/ChatView.tsx)
- **Observaciones y evidencias.** Calori calcula observaciones a partir de los registros y, cuando están disponibles, los objetivos confirmados. Las tarjetas muestran hoy o los últimos siete días. El análisis de hábitos ya construye ventanas de 7, 14 y 30 días, comparaciones con la ventana anterior y sus denominadores de cobertura. Las respuestas largas usan esa evidencia en texto. [Observaciones](../src/utils/coachProactive.ts) · [Ventanas y comparativas](../src/utils/habitInsights.ts)
- **Objetivos deportivos.** El producto cuenta con objetivos de sesiones y días con pasos, propuestas separadas, confirmación, actualización, cancelación y cierre histórico. Su disponibilidad sigue dependiendo del control de objetivos del entorno. La autorización comercial para altas y el límite de activos complementan ese control. Una reducción de plan conserva los objetivos confirmados y su seguimiento. [API de objetivos](../api/coach/goals.ts) · [Ciclo persistido](../server/coachGoals.ts)
- **Planificación y recomendaciones.** El Coach puede responder con recomendaciones de una jornada, propuestas de comidas y una sesión de entrenamiento. La distinción comercial de Pro y Ultra se apoya en la evidencia histórica autorizada. Pendientes para la planificación avanzada de Ultra quedan el contrato estructurado, la validación de planes de varios días y programas semanales, su revisión, ajuste y eventual persistencia. Las indicaciones actuales del modelo generan texto conversacional para esos pedidos. Las modalidades y el acceso a registros deben autorizarse en el servidor antes de invocar el proveedor. [Instrucciones de planificación](../server/coachCoaching.ts) · [Contrato de conversación](../api/ai/chat.ts)

El historial propio sigue disponible desde Inicio, Datos y Perfil con cualquier plan. El historial de conversaciones se conserva en el almacenamiento del navegador por cuenta. La capa comercial debe mantener disponible su consulta y conservar la clave y el contenido ya guardado al cambiar de plan. [Almacenamiento de Coach](../src/lib/coachConversation.ts)

## Catálogo y contrato comercial

| Capacidad | Gratis | Pro | Ultra |
| --- | ---: | ---: | ---: |
| Precio mensual aprobado en USD | 0 | 4,99 | 9,99 |
| Precio anual anticipado aprobado en USD | 0 | 35,93 | 71,93 |
| Solicitudes de IA por día UTC | 2 | 10 | 30 |
| Solicitudes de IA por mes calendario UTC | 30 | 100 | 200 |
| Fotografías por día UTC | 1 | 2 | 6 |
| Dictados por día UTC | 0 | 3 | 10 |
| Objetivos deportivos activos | 0 | 3 | 8 |
| Coach y estimación de entrenamientos | — | Sí | Sí |
| Ventanas de análisis de Coach | — | 7 días | 7, 14 y 30 días |
| Planificación comercial acordada | — | Básica | Avanzada |

Las estimaciones de comidas de Gratis incluyen texto y foto dentro del mismo cupo total. El registro manual ilimitado y el historial completo, los gráficos de Semana, Mes y Año, perfil, idiomas y temas están incluidos en todos los planes. La tabla combina los precios aprobados con las capacidades vigentes del servidor. La propuesta original de PostgreSQL conserva los importes históricos de Sandbox, Pro a USD 3,99 y 16,99 y Ultra a USD 5,99 y 22,99. Cada precio tiene moneda, mercado, versión y vigencia. [Catálogo original y permisos](../supabase/proposals/commercial-v7-a/001_catalog.sql) · [Precios y estado de la etapa](suscripciones-landing.md) · [Tipos compartidos](../src/types/commercial.ts)

`GET /api/commercial/status?lang=es` verifica el JWT con Auth. Devuelve `{ enabled: false }` durante la etapa compatible o bien `{ enabled: true, entitlements, usage }`. `entitlements` contiene plan, suscripción vigente o histórica más reciente, límites, capacidades y precios. `usage` contiene las cuatro bolsas `daily`, `monthly`, `photoDaily` y `audioDaily` con límite, utilizado y restante, más `nextDailyReset` y `nextMonthlyReset`. Los límites diarios y mensuales operan simultáneamente. Los valores restantes pueden ser cero aun cuando el consumo histórico supere el límite tras un downgrade. Los lectores privados pueden usar este contrato para mostrar información comercial sin decidir permisos en el navegador. [API de consulta](../api/commercial/status.ts) · [Cliente autenticado](../src/services/commercial.ts) · [Catálogo bilingüe](../src/i18n/commercial.ts)

Para `POST /api/ai/chat`, la interfaz genera un UUID por operación y lo envía en `Idempotency-Key`. Cada intento técnico de la misma operación conserva la reserva comercial. Si un cliente reintenta una solicitud HTTP, debe reutilizar el identificador y el mismo cuerpo. Un duplicado devuelve 409 sin una llamada nueva. Se conserva un resumen de la operación y una huella con clave para distinguir un cuerpo distinto con el mismo ID. Los clientes anteriores reciben una referencia generada por solicitud cuando omiten el encabezado. El cupo comercial se devuelve si el servidor detecta que no se produjo un resultado utilizable. Si el proceso termina sin liquidar, a los cinco minutos la reserva caducada deja de ocupar cupo. `reconcile_commercial_ai` materializa esas expiraciones por lotes desde un rol privilegiado. Un resultado ya procesado cuyo envío se perdió se registra como consumido. La API deja fuera del ledger el contenido del resultado.

La protección técnica vigente de Gemini aplica por intento, incluso si se devuelve una reserva comercial. Antes de activar, verificar que los techos técnicos del entorno permiten alcanzar todos los cupos anunciados con margen para reintentos. La reserva vuelve a verificar la capacidad de análisis con el plan vigente, incluida la ventana de comparación que se adjuntará a Gemini. Pro envía evidencia de su ventana de siete días. Los fallos de verificación devuelven 503 en las operaciones comerciales. Confirmar, editar o eliminar registros manuales o resolver una decisión de objetivo determinística sigue sin consumir IA. [Reservas, reconciliación y metas](../supabase/proposals/commercial-v7-a/002_ai_quota.sql)

## Validación y handoff de integración

En un laboratorio independiente, instalar primero el esquema de la rama base y cargar registros sintéticos. Aplicar en orden `001_catalog.sql` y `002_ai_quota.sql`. Verificar precios y vigencia, permisos de lectura, conservación de datos preexistentes y límites desactivados. Para probar el modo comercial, utilizar `CALORI_COMMERCIAL_REQUIRE_SCHEMA=true` en el proceso aislado y activar el singleton de base exclusivamente en esa copia de datos. Antes de una futura activación, verificar el esquema y la configuración en todas las revisiones que reciban tráfico, retirar las revisiones del modo anterior y dejar que terminen sus solicitudes en curso. La lectura del contrato pertenece a la sesión actual y los errores del servidor usan códigos localizados en el cliente. En 7B la interfaz puede consultar y presentar ese contrato para la cuenta activa. La autorización permanece en los puntos de ejecución respaldados por la base. [Pruebas de catálogo](../tests/commercial-catalog.test.mjs) · [Pruebas de cuotas y concurrencia](../tests/commercial-quota-postgres.test.mjs) · [Pruebas de API](../tests/commercial-api.test.mjs)

## Medición de Gemini

Se usa la tarifa Standard de pago de Gemini Developer API para `gemini-3.5-flash-lite`, revalidada el 7 de diciembre de 2026. Por millón de tokens, la entrada de texto, imagen, vídeo o audio cuesta USD 0,30, la lectura de entrada en caché USD 0,03 y la salida con pensamiento USD 2,50. La tabla oficial también lista USD 1,00 por millón de tokens-hora para almacenar caché de contexto. La proyección usa la tarifa de pago, sin depender de créditos, cupo gratuito, Batch o Flex. Las solicitudes actuales usan `generateContent` sin aprovisionar caché explícita ni habilitar búsquedas. [Tarifas de Google](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)

`gemini-developer-standard-2026-12-04-v1` expresa cada estimación en nanoUSD enteros, con un nanoUSD igual a una milmillonésima de dólar. Cuenta la entrada en caché como parte del prompt y descuenta esa porción antes de aplicarle su tarifa. La salida suma candidatos y pensamiento una vez. Cuando falta uno de esos dos contadores, el total coherente menos el prompt y la entrada de herramientas permite recuperar la salida conjunta. Los subcontadores ausentes conservan el valor nulo. La caché sin informar se valora como entrada ordinaria. Si faltan datos para valorar la salida, el total es inconsistente, el modelo difiere o se reporta otro nivel de servicio, el coste queda sin estimar. Cada intento técnico medido tiene su propia estimación. [Referencia de uso de Google](https://aistudio.google.com/api-reference/generate-content#Resource:GenerateContentResponse) · [Cálculo versionado](../server/aiCost.ts)

El coste monetario se estima con el precio versionado y los contadores informados. Un intento con error o timeout puede haber generado coste incluso cuando el proveedor omite el recuento. En revisiones de gasto, comparar intentos con estimación disponible e intentos totales y conciliar con la facturación del proveedor. Conservar versión e importe en las observaciones históricas y publicar una nueva versión cuando cambie la tarifa. Los registros técnicos deben incluir únicamente identificadores autorizados, modalidad, modelo, conteos, latencia y resultado.

## Ingreso equivalente y comisiones

El cobro anual se hace por adelantado y otorga doce meses. El equivalente mensual distribuye ingreso y comisión sobre doce meses para compararlos con los costes. El flujo de caja conserva el cobro completo al comienzo del período. Doce mensualidades cuestan USD 59,88 en Pro y USD 119,88 en Ultra. El descuento anual es aproximadamente 40 % en ambos casos.

Las condiciones públicas de los proveedores se consultaron el 7 de diciembre de 2026. El modelo aplica el mismo precio en USD a los tres canales antes de impuestos y usa el cálculo teórico de la comisión sin redondear por transacción. Los escalones de precios, impuestos, conversión monetaria, condiciones regionales y términos de cada cuenta se confirman antes de configurar las tiendas.

- **Paddle web.** Tarifa pública estándar de 5 % más USD 0,50 por cobro. El fijo se aplica una vez al cobro anual. Paddle ofrece cotizaciones para transacciones inferiores a USD 10, por lo que los dos importes mensuales requieren confirmar la tarifa contractual. [Precios de Paddle](https://www.paddle.com/pricing)
- **Apple App Store.** En las condiciones estándar, Calori recibe 70 % en el primer año de servicio pago de cada suscriptor y 85 % una vez acumulado el año, neto de impuestos aplicables. Small Business Program aplica 15 % de comisión desde el primer cobro si la cuenta está inscrita y califica según sus ingresos y los de sus cuentas asociadas. El modelo presenta ambos porcentajes y deja los regímenes regionales alternativos fuera de la proyección. [Suscripciones de Apple](https://developer.apple.com/app-store/subscriptions/) · [Small Business Program](https://developer.apple.com/app-store/small-business-program/)
- **Google Play.** Para las suscripciones autorrenovables con Play Billing, el modelo aplica 15 % total. En Australia, EEE, Japón, Reino Unido y EE. UU., el cuadro publicado desglosa 10 % de servicio y 5 % de procesamiento para suscripciones. En los demás mercados, el cuadro mantiene el 15 % de suscripciones, independiente del ingreso anual. Las opciones de facturación alternativa se rigen por programas regionales y quedan fuera de la proyección. [Comisiones de Google Play](https://support.google.com/googleplay/android-developer/answer/112622?hl=en)

| Plan y período | Cobro bruto | Bruto mensual equivalente | Neto Paddle | Neto Apple 15 % | Neto Apple 30 % | Neto Google 15 % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Gratis | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 |
| Pro mensual | 4,99 | 4,99 | 4,24 | 4,24 | 3,49 | 4,24 |
| Pro anual | 35,93 | 2,99 | 2,80 | 2,55 | 2,10 | 2,55 |
| Ultra mensual | 9,99 | 9,99 | 8,99 | 8,49 | 6,99 | 8,49 |
| Ultra anual | 71,93 | 5,99 | 5,65 | 5,10 | 4,20 | 5,10 |

Los importes de las cuatro columnas de neto son equivalentes mensuales en USD. El modelo presenta las comisiones del canal y deja separado el coste de RevenueCat. La tarifa pública Pro de RevenueCat toma el ingreso rastreado del mes antes de la comisión de tienda, con 1 % del total al superar el umbral publicado de USD 2.500. Si las 100 altas del caso central ocurren en un mes, los primeros cobros suman USD 2.661 aun cuando su equivalente mensual es USD 519,21. Si el acuerdo público se aplicara a todos esos cobros, la comisión adicional de ese mes sería USD 26,61. Las compras anuales hacen relevante esa diferencia entre cobros y equivalentes. [Tarifas y definición de MTR de RevenueCat](https://www.revenuecat.com/pricing/)

## Supuestos reproducibles

Los tokens por intento se indican como entrada / candidatos / pensamiento. Para estimar prudentemente, todos los escenarios suponen caché nula. El escenario de cupo máximo usa 30 días UTC y una carga de tokens alta, con todos los usuarios agotando su cupo. Los valores de tokens sirven como escenarios de estrés y quedarán sujetos a la distribución observada del proveedor.

| Modalidad | Bajo | Medio | Alto | Cupo máximo |
| --- | ---: | ---: | ---: | ---: |
| Comida por texto | 250 / 90 / 0 | 600 / 180 / 60 | 1200 / 300 / 120 | 1500 / 430 / 82 |
| Comida por foto | 650 / 100 / 14 | 1500 / 220 / 80 | 4000 / 300 / 120 | 8500 / 430 / 82 |
| Entrenamiento | 300 / 90 / 0 | 700 / 180 / 55 | 1000 / 300 / 120 | 1500 / 430 / 82 |
| Coach | 6000 / 350 / 70 | 11000 / 500 / 240 | 22000 / 1000 / 650 | 35000 / 1500 / 548 |
| Dictado | 200 / 120 / 40 | 650 / 200 / 110 | 1800 / 350 / 250 | 3200 / 600 / 424 |

En los tres primeros niveles, la mezcla porcentual por modalidad sigue el orden de la tabla. Para Gratis es 75 / 25 / 0 / 0 / 0, para Pro 25 / 15 / 10 / 40 / 10 y para Ultra 18 / 15 / 12 / 45 / 10. En el máximo, Gratis usa una foto diaria y Pro y Ultra dedican el cupo a Coach, la opción más cara de la muestra. El factor de intentos técnicos incluye reintentos y trabajo que pudo ser facturado aunque la solicitud comercial se haya devuelto. Es un multiplicador esperado en la proyección. En operación, los reintentos internos de una misma acción comparten su solicitud comercial.

| Uso | Solicitudes Gratis / Pro / Ultra al mes | Intentos por solicitud Gratis / Pro / Ultra | Foto y archivos retenidos por 1000 usuarios activos | IA por Gratis / Pro / Ultra, USD |
| --- | --- | --- | ---: | --- |
| Bajo | 5 / 15 / 25 | 1,02 / 1,02 / 1,02 | 50 GB | 0,0018 / 0,0209 / 0,0381 |
| Medio | 12 / 40 / 75 | 1,05 / 1,05 / 1,05 | 150 GB | 0,0112 / 0,1097 / 0,2229 |
| Alto | 24 / 80 / 160 | 1,15 / 1,15 / 1,15 | 400 GB | 0,0447 / 0,4893 / 1,0642 |
| Cupo máximo | 30 / 100 / 200 | 1,25 / 2,00 / 2,00 | 800 GB | 0,1436 / 3,1240 / 6,2480 |

Calcular cada fila con estas expresiones, usando importes antes de redondear:

```text
USD/intento = (tokens_entrada × 0,30 + (tokens_candidatos + tokens_pensamiento) × 2,50) / 1.000.000
IA por usuario = solicitudes × intentos_por_solicitud × suma(peso_modalidad × USD/intento)
Neto por cobro = precio × (1 - comisión_porcentual) - cargo_fijo
Neto mensual equivalente de una oferta = neto por cobro / meses facturados
Ingreso neto de la cohorte = suma(cuentas de cada oferta × neto mensual equivalente de la oferta)
Infraestructura = 45 + 0,02 × usuarios_activos + máximo(0, GB_archivos - 100) × 0,0213
Contribución de una cuenta = neto_mensual_de_su_oferta - IA por usuario - infraestructura / usuarios_activos
Contribución de la cohorte = ingreso neto - infraestructura - suma(usuarios_plan × IA por usuario)
Margen de contribución = contribución de la cohorte / ingreso neto
```

Una consulta media de Coach estima USD 0,00515 por intento a partir de 11.000 tokens de entrada y 740 de salida conjunta. Los USD 45 fijos son una referencia de Vercel Pro de un asiento más un proyecto Supabase Pro inicial. El modelo añade USD 0,02 por usuario activo como supuesto de sobrecostes variables de cómputo, base de datos y transferencia. Los archivos están separados de esos sobrecostes. Supabase incluye 100 GB en Pro y calcula exceso según GB-hora, aproximado aquí con GB medios durante el mes. En la operación real hay que medir el inventario total, incluidos archivos conservados de cuentas inactivas. La contribución proyectada cubre IA, comisión del canal, infraestructura y archivos. Quedan fuera los costes netos de RevenueCat, impuestos, reembolsos, licencias de desarrollador, soporte, adquisición y salarios. [Vercel Pro](https://vercel.com/docs/plans/pro-plan) · [Supabase Pro](https://supabase.com/pricing) · [Almacenamiento Supabase](https://supabase.com/docs/guides/platform/manage-your-usage/storage-size)

## Contribución por cuenta y canal

Los valores son USD mensuales equivalentes después de IA y de repartir la infraestructura de la cohorte de 1.000 cuentas por partes iguales. Se redondea sólo para presentar. Bajo, medio y alto mantienen la mezcla de modalidades. Máximo supone agotar las cuotas con dos intentos por solicitud de Coach para los planes pagos, según la tabla anterior.

| Plan y período | Canal | Bajo | Medio | Alto | Cupo máximo |
| --- | --- | ---: | ---: | ---: | ---: |
| Gratis | Todos | −0,07 | −0,08 | −0,12 | −0,22 |
| Pro mensual | Paddle | 4,15 | 4,06 | 3,68 | 1,04 |
| Pro mensual | Apple 15 % o Google 15 % | 4,16 | 4,07 | 3,68 | 1,04 |
| Pro mensual | Apple 30 % | 3,41 | 3,32 | 2,93 | 0,29 |
| Pro anual | Paddle | 2,72 | 2,63 | 2,24 | −0,40 |
| Pro anual | Apple 15 % o Google 15 % | 2,46 | 2,37 | 1,98 | −0,66 |
| Pro anual | Apple 30 % | 2,01 | 1,92 | 1,54 | −1,11 |
| Ultra mensual | Paddle | 8,89 | 8,70 | 7,85 | 2,66 |
| Ultra mensual | Apple 15 % o Google 15 % | 8,39 | 8,20 | 7,36 | 2,16 |
| Ultra mensual | Apple 30 % | 6,89 | 6,70 | 5,86 | 0,67 |
| Ultra anual | Paddle | 5,55 | 5,36 | 4,52 | −0,68 |
| Ultra anual | Apple 15 % o Google 15 % | 4,99 | 4,81 | 3,96 | −1,23 |
| Ultra anual | Apple 30 % | 4,09 | 3,91 | 3,06 | −2,13 |

Cada nivel de uso de Gratis requiere financiación. Los planes pagos dejan contribución positiva en los escenarios bajo, medio y alto. Con el coste máximo supuesto, todas las variantes mensuales siguen positivas y ambos planes anuales generan pérdida en los tres canales. Los anuales ya pierden antes de asignarles infraestructura. Pro con Apple al 30 % tiene el margen mensual más estrecho en ese escenario.

## Resultados para 1.000 usuarios activos

El caso central tiene 900 cuentas Gratis, 70 Pro y 30 Ultra, con la mitad anual en cada plan pago. Genera USD 519,21 brutos al mes equivalentes. El ingreso neto mensual equivalente es USD 466,16 con Paddle, USD 441,33 con Apple o Google al 15 % y USD 363,45 con Apple al 30 %. Cada columna supone que todas las ventas pasan por ese canal.

| Uso | IA total | Infraestructura y archivos | Contribución Paddle | Contribución Apple o Google 15 % | Contribución Apple 30 % |
| --- | ---: | ---: | ---: | ---: | ---: |
| Bajo | 4,19 | 65,00 | 396,98 | 372,14 | 294,26 |
| Medio | 24,40 | 66,07 | 375,70 | 350,86 | 272,98 |
| Alto | 106,42 | 71,39 | 288,35 | 263,52 | 185,64 |
| Cupo máximo | 535,38 | 79,91 | −149,13 | −173,97 | −251,85 |

La sensibilidad mantiene uso medio e infraestructura. La proporción anual se aplica tanto a Pro como a Ultra.

| Conversión | Gratis / Pro / Ultra | Anuales | Bruto mensual | Contribución Paddle | Contribución Apple o Google 15 % | Contribución Apple 30 % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 3 % | 970 / 24 / 6 | 70 % | 129,39 | 36,69 | 29,13 | 9,72 |
| 10 % | 900 / 70 / 30 | 50 % | 519,21 | 375,70 | 350,86 | 272,98 |
| 20 % | 800 / 120 / 80 | 80 % | 950,67 | 770,48 | 702,08 | 559,48 |

Con 70 % de Pro y 30 % de Ultra entre cuentas pagas y la mitad anual, el punto de equilibrio de conversión en uso medio es aproximadamente 1,70 % con Paddle, 1,80 % con canales al 15 % y 2,20 % con Apple al 30 %. En uso alto sube a 2,87 %, 3,06 % y 3,85 %. Se divide el coste de IA de Gratis más infraestructura por cuenta entre el ingreso neto medio por suscriptor, menos su coste medio de IA, más el coste de IA evitado de una cuenta Gratis. En el máximo con Apple al 30 %, el ingreso neto del suscriptor medio queda por debajo de su coste de IA y la conversión por sí sola no resuelve la pérdida.

## Reducir el coste de IA con las cuotas vigentes

- Compactar antecedentes de Coach y agrupar registros en resúmenes determinísticos con fechas, cobertura y origen explícitos. Evaluar regresiones de exactitud antes de reducir el contexto.
- Resolver cálculos y consultas simples con los datos de Calori. Ajustar tamaños de salida y presupuesto de pensamiento por modalidad y controlar el tamaño de fotos y audio con pruebas de calidad de las estimaciones.
- Revisar la frecuencia de reintentos por operación y los intentos facturados sin resultado. Aprovechar la idempotencia existente y reservar los reintentos internos para fallos recuperables. Conciliar la telemetría de p50, p95 y p99 con la factura de Gemini y contabilizar los intentos sin recuento.
- Probar la reutilización de prefijos estables donde el proveedor pueda aplicar caché y medir ahorro neto de lectura y almacenamiento. Mantener aislado el contexto de cada cuenta.

Con un intento por solicitud y el mismo perfil de tokens de estrés, la IA de un Pro al máximo cuesta USD 1,56 por mes y la de un Ultra USD 3,12. El equilibrio anual del escenario máximo exige reducir el coste de IA un 12,8 % para Pro y un 10,8 % para Ultra en Paddle, un 21,1 % y un 19,7 % con 15 %, y un 35,5 % y un 34,1 % con 30 %. Esos umbrales conservan el reparto de infraestructura y las cuotas actuales. La autorización comercial de las solicitudes permanece en el servidor.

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
- Aprobar la transición de usuarios existentes y el calendario de activación. El laboratorio usa cuentas sintéticas. Paddle y RevenueCat se comprueban en Sandbox, y la integración nativa queda pendiente.

## Publicidad como opción futura

Evaluar publicidad nativa discreta en Free y, de forma separada, una modalidad voluntaria con recompensa. Si se aprueba incorporarla, evaluar una experiencia premium sin anuncios. La evaluación debe medir ingreso incremental, retención, conversión y el impacto en las tareas de registro. Proteger los datos personales, nutricionales y deportivos, y excluirlos de la segmentación y de los datos enviados a terceros. El catálogo y la interfaz de 7B conservan sus capacidades actuales mientras se evalúa la propuesta.
