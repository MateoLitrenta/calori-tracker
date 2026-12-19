# Plan de diseño, suscripciones y nutrición

## Primera entrega · Base visual

El PR #123 partió del cierre móvil 8A y quedó publicado desde el merge `3b7570faa2499d8f4f01390c31f2e74a91419d88`. El primer bloque ajustó la composición de carga de Inicio, Coach, Datos y Perfil, el espacio final de Datos y los colores de selección de Calori. El selector de período de Datos y el de Apariencia en Perfil incorporan la lente de Liquid Glass. Las ventas siguen desactivadas. [Integración y licencia](../src/vendor/liquid-glass/README.md) · [Comparativas y laboratorio](evidence/visual-foundation/README.md)

## Segunda entrega · Refinamiento integrado

El PR #124 partió del merge del PR #123 y se integró en `445c847b31e125605b4ae1979ae508f3a015920b`. La versión revisada es `89886a12b662ffeca800b3c242962c729587826e`. [PR #124](https://github.com/MateoLitrenta/calori-tracker/pull/124) · [Comparativas y comprobaciones](evidence/visual-refinement/README.md)

- **Inicio.** El estado vacío ocupa menos espacio y el calendario superior conserva sus siete botones con la selección de Liquid Glass.
- **Coach.** El resumen, las sugerencias y el campo de escritura están más cerca. El ajuste del teclado en iOS conserva el borrador y mantiene visible el campo durante el desplazamiento de WebKit.
- **Datos.** El detalle del gráfico se compactó antes de seleccionar un punto. La cobertura acompaña al balance y distingue los días con comidas de los días con actividad sola. El déficit usa verde y el superávit rojizo, como en Inicio y Actividad.
- **Perfil y navegación.** Perfil distingue el peso registrado del peso base y muestra el objetivo, el idioma y la apariencia. Se aprobaron los selectores de Liquid Glass de Actividad, Datos y Apariencia y el asentamiento de la barra móvil.

La revisión estética menor previa al lanzamiento queda como deuda visual no bloqueante. La siguiente entrega continúa con suscripciones y landing.

## Tercera entrega · Mi suscripción y landing

El PR #125 está integrado en `fc83a93ec22c2726f85eac808a108f6260d68c0b`. `SubscriptionProfile` presenta el plan, los beneficios, la vigencia y el consumo que confirma el servidor. `CommercialPlans` compara los planes y permite revisar cómo cambiarían sus límites. En el laboratorio, el portal de Paddle se habilita para la cuenta web correspondiente. La fecha efectiva de los cambios, el prorrateo y la integración de gestión y restauración de Apple y Google siguen pendientes. [Mi suscripción](../src/components/SubscriptionProfile.tsx) · [Comparador](../src/components/CommercialPlans.tsx)

La landing presenta Gratis, Pro y Ultra. Muestra los precios aprobados y el ahorro anual aproximado de 40 %. Gratis conserva el registro manual ilimitado, dos solicitudes diarias de IA y un acceso a Coach desactivado. La activación de ventas y la política de cambios de plan siguen pendientes. [Alcance comercial y decisiones](suscripciones-landing.md) · [Evidencia](evidence/subscriptions-landing/README.md)

## Cuarta entrega · Macronutrientes integrados

El PR #126 quedó integrado en main mediante `36d83a3ec554fc7b041cdd860630cbb22732adc0`. La entrega se verificó manualmente en Production.

Registrar proteínas, carbohidratos y grasas en gramos en los flujos de texto, foto, ingreso manual y propuestas de Coach. Revisar, confirmar, editar y consultar esos valores en el detalle y el resumen diario. Conservar el origen, la cantidad y la unidad. Los registros anteriores pueden carecer de nutrientes y los totales deben mostrar esa cobertura parcial.

La implementación separa persistencia, registro y revisión, visualización y contexto del Coach. Datos incorpora la evolución por semana, mes y año. [Contrato y etapas verificables](macronutrientes.md)

## Quinta entrega · Código de barras integrado

El PR #127 se integró en `main` como `f0513bde627da44939e04acd7afbeb16413154b8`. [PR #127](https://github.com/MateoLitrenta/calori-tracker/pull/127) · [Arquitectura, límites y licencia](codigo-de-barras.md)

Escanear con la cámara o ingresar el código, buscar el producto y mostrar su información nutricional. Pedir la cantidad consumida y su unidad, recalcular los valores y presentar la revisión antes de confirmar una vez. Contemplar producto desconocido, datos incompletos, red y permisos de cámara. La verificación de lectura con envases corresponde a dispositivos físicos.

## Arreglos previos al lanzamiento en Android

Hallazgos del ensayo 8D.6A en un Samsung SM-A055M con Android 15. [PR Draft #142](https://github.com/MateoLitrenta/calori-tracker/pull/142)

- [ ] Respetar el estado de altas de Beta en la pantalla de acceso. El formulario muestra «Crear cuenta» aunque Staging tiene el registro público cerrado. Ocultar o deshabilitar esa opción con una explicación cuando las altas estén cerradas. Verificar que el acceso con cuentas confirmadas siga disponible.
- [ ] Identificar el catálogo sintético de Beta como datos de prueba. La búsqueda del código `2000000000015` devuelve «Cereal de laboratorio» con marca «Calori Beta», pero la ficha muestra «Datos de Open Food Facts (ODbL)». Diferenciar el origen del catálogo sintético y conservar la atribución donde los datos sí provengan de Open Food Facts.

- [ ] Revisar la privacidad y la retención de los códigos de autenticación antes del lanzamiento público. Verificar si la query PKCE queda en los registros de solicitudes de Vercel, qué roles acceden, cuánto tiempo se conservan los datos y si existen exportaciones. Documentar las mitigaciones y aprobar el riesgo residual para el lanzamiento. [Alcance de la aceptación en Beta interna](mobile-beta-android-auth-8d6b.md#aceptación-acotada-del-riesgo-en-8d6b2)
- [ ] Validar el transporte transaccional antes del lanzamiento público. Confirmar remitente, entrega, límites y seguimiento de enlaces desactivado. Mailtrap Email Sandbox sólo sirve para capturar mensajes de ensayo. [Configuración del correo de Beta interna](mobile-beta-android-auth-8d6b.md#correo-de-ensayo-en-8d6b2a)
- [ ] Resolver el canje PKCE al confirmar el correo en Android Beta. El enlace real abrió Calori Beta y confirmó el correo en Staging, que emitió el código sin registrar una sesión. Verificar en el Samsung el canje, el perfil correcto y la persistencia antes de cerrar la entrega. [Resultado físico](mobile-beta-android-auth-8d6b.md#primer-ensayo-físico-de-correo-en-8d6b3)


## Arreglos previos al lanzamiento en web

- [ ] Corregir la advertencia de React por claves duplicadas en Perfil. Se observó al abrir Perfil con una cuenta sintética autenticada en el ensayo web 7C.3D.2, antes de confirmar una mejora. El panel de cuenta de `ProfileView` monta como hermanos a `AccountDeletionControl` y `SignOutButton`, ambos con `key={user.id}`. Para reproducir, abrí Perfil en el Vite de desarrollo del laboratorio y revisá la consola, o usá el recorrido de navegador del ensayo. En el arreglo, mantené claves diferentes entre hermanos y el remonte al cambiar de titular. Verificá cierre de sesión, cancelación de borradores y estado del control de eliminación. [Componente](../src/components/ProfileView.tsx#L685-L696) · [Ensayo de navegador](evidence/commercial-7c3d2/README.md) · [Claves en React](https://react.dev/learn/rendering-lists#keeping-list-items-in-order-with-key)

