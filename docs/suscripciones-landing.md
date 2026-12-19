# Etapa 3 · Mi suscripción y landing

La landing y Mi suscripción muestran los precios aprobados en USD y permiten alternar entre mensual y anual. El precio anual se cobra completo por adelantado. Su equivalente mensual se redondea a centavos y el ahorro se calcula contra doce mensualidades del mismo plan. Las ventas siguen desactivadas en Vercel. En Perfil, el plan vigente, la vigencia y el consumo salen del estado autenticado de Calori. La oferta mostrada corresponde a nuevas suscripciones. Cada suscripción existente conserva su precio y su período.

| Plan | Mensual | Anual anticipado | Equivalente mensual | Ahorro anual |
| --- | ---: | ---: | ---: | ---: |
| Gratis | USD 0 | USD 0 | USD 0 | — |
| Pro | USD 4,99 | USD 35,93 | USD 2,99 | Aproximadamente 40 % |
| Ultra | USD 9,99 | USD 71,93 | USD 5,99 | Aproximadamente 40 % |

Gratis incluye registro manual ilimitado, dos solicitudes de IA al día y 30 al mes, y una foto al día. Gratis carece de acceso a Coach, dictado y creación de objetivos deportivos. Pro conserva 10 solicitudes de IA al día y 100 al mes, dos fotos y tres dictados al día, hasta tres objetivos activos y análisis de Coach de siete días. Ultra conserva 30 solicitudes al día y 200 al mes, seis fotos y diez dictados al día, hasta ocho objetivos activos y ventanas de 7, 14 y 30 días. Las fotos y los dictados comparten los límites de IA y tienen sus propios topes. Los reinicios son en UTC. Consultar directamente el historial y registrar datos manualmente queda fuera de los cupos de IA. [Modelo, comisiones y rentabilidad](monetizacion-7a.md)

## Precios y asociaciones de Paddle Sandbox

Paddle permite varios precios para un mismo producto. Se agregaron cuatro precios y se mantuvieron los anteriores activos para suscripciones, transacciones y renovaciones históricas. Los precios nuevos son recurrentes, con frecuencia de un período, una unidad y los impuestos de la ubicación. [Productos y precios de Paddle](https://developer.paddle.com/build/products/create-products-prices/) · [Precio pactado en cada suscripción](https://developer.paddle.com/changelog/2024/subscription-item-complete-price-object/)

| Precio de Calori | Producto Paddle Sandbox | Precio anterior conservado | Precio nuevo Sandbox | Producto y entitlement en RevenueCat |
| --- | --- | --- | --- | --- |
| `pro-month-usd-v2` | `pro_01m91j166ctvykmdwfs7cmd564` | `pri_01m91jdcjd9afhh6fpd040d81s` | `pri_01m9909726jnnxvsf40yz09d5f` | `prod2af157c99c` → `calori_pro` |
| `pro-year-usd-v2` | `pro_01m91j166ctvykmdwfs7cmd564` | `pri_01m91jekeb3bsdqn38yc2cnp61` | `pri_01m990a14gbea2c2zjs3grt7ds` | `proddc3f0b0422` → `calori_pro` |
| `ultra-month-usd-v2` | `pro_01m91jh8gf275kgb2pn28fycyp` | `pri_01m91jkvh9rea08rgph8ffy1vm` | `pri_01m990atr6n35ys32efntgknrp` | `prod3985090d93` → `calori_ultra` |
| `ultra-year-usd-v2` | `pro_01m91jh8gf275kgb2pn28fycyp` | `pri_01m91jmze2byjh236yyq094wj0` | `pri_01m990bheg4te52s8d1axrp3we` | `prod914b5fcd63` → `calori_ultra` |

La propuesta `009_approved_prices.sql` agrega las versiones de los precios al PostgreSQL del laboratorio. Aplicarla después de preparar el catálogo anterior y conservar las correspondencias históricas. Las referencias Paddle son datos del laboratorio Sandbox y se cargan separadamente después de verificar cada precio. El checkout exige el switch local, las cuatro correspondencias vigentes y el precio confirmado por Paddle. La disponibilidad del portal sigue ligada a la cuenta web que hizo la compra. El proyecto de RevenueCat usa un producto por cada precio Paddle y vincula las compras confirmadas al UUID comercial. Calori determina acceso y cuotas con su historial autenticado. [Propuesta de precios](../supabase/proposals/commercial-v7-a/009_approved_prices.sql) · [Paddle Sandbox](paddle-sandbox-7c1.md) · [RevenueCat Sandbox](paddle-revenuecat-7c2.md)

El 7 de diciembre se verificaron los ocho precios activos por la API de Paddle Sandbox. RevenueCat publicó las cuatro nuevas importaciones en la app Sandbox, con seguimiento Manual y restauración que conserva la cuenta original. Los productos del Test Store y las importaciones históricas conservaron su configuración. El entitlement Pro mantiene su identificador `entl590e81dfc0`. El nuevo entitlement Ultra usa `entlf4f3387d1a`. La importación confirma el catálogo. La asociación de un pago al UUID de la persona se verifica por separado con una compra sintética.

## Límites y decisiones de lanzamiento

- El portal permite gestionar la renovación de una suscripción web vinculada a Paddle Sandbox. La cotización de 7C.3D.1 prepara el prorrateo simulado y muestra como proyección la fecha de los cambios diferidos. [Cotización y validación pendiente](paddle-subscription-quotes-7c3d1.md)
- La procedencia de Apple App Store o Google Play se muestra cuando está disponible. Las compras, cancelaciones y restauraciones nativas requieren su integración y certificación en prueba.
- El coste de IA supera el margen de los dos planes anuales en el escenario de usuarios que agotan su cuota con la carga técnica máxima supuesta. Confirmar el consumo y la tarifa contractual antes de activar ventas. [Supuestos, escenarios y mitigaciones](monetizacion-7a.md#reducir-el-coste-de-ia-con-las-cuotas-vigentes)
