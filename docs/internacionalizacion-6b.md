# Internacionalización de la aplicación · Etapa 6B

## Inventario

- **Acceso y onboarding.** Login, registro y recuperación necesitan campos, validación, estados de espera y confirmaciones en ambos idiomas. Onboarding incluye pasos, unidades y etiquetas de los valores de perfil. [Acceso](../src/components/AuthModal.tsx) · [Onboarding](../src/components/Onboarding.tsx)
- **Navegación e Inicio.** Traducir navegación privada, etiquetas accesibles, estados de carga, calendario, períodos, balances, hábitos y registros. Los formatos visibles están repartidos entre los componentes y `helpers.ts`. [Navegación](../src/components/BottomNav.tsx) · [Detalle diario](../src/components/DailyPanel.tsx) · [Períodos](../src/utils/historyPeriods.ts)
- **Coach y Datos.** Traducir tarjetas, historial, acciones y propuestas del Coach, y en Datos gráficos, leyendas, comparativas y textos sobre cobertura. [Coach](../src/components/ChatView.tsx) · [Datos](../src/components/ChartsView.tsx) · [Gráficos](../src/components/Heatmap.tsx)
- **Perfil y formularios.** Reutilizar el selector de idioma en Perfil. Traducir cuenta, logros, edición de comidas y entrenamientos, diálogos, validaciones, avisos y toasts. El catálogo ya incluye `common[language].energyGoal` para mostrar «Calorie deficit» en inglés y seguir guardando `Déficit` cuando se conecte a Perfil. Usar códigos estables para localizar los fallos que ya los proveen y un mensaje local ante fallos desconocidos. [Perfil](../src/components/ProfileView.tsx) · [Formulario](../src/components/EntryFormShell.tsx) · [Etiquetas de objetivos](../src/i18n/common.ts) · [Errores del Coach](../src/services/aiTransport.ts)
- **Capturas.** La landing en inglés muestra por ahora las demostraciones auténticas en español. Recapturar las vistas desde la aplicación en inglés con datos sintéticos al completar las traducciones internas.

Para sumar Suscripciones, crear un catálogo de dominio con `satisfies Catalog<SubscriptionMessages>` y las mismas claves en español e inglés. Usar `interpolate` para valores, `translatePlural` para cantidades y los formateadores basados en `Intl` para moneda y fechas. La infraestructura actual cubre el dominio sin dependencias nuevas. [Funciones de traducción](../src/i18n/language.ts)

## Coach en inglés

El prompt y la transcripción piden español. El intérprete verifica verbos, números y meses, rangos como «este mes», separadores, negaciones y respuestas breves como «sí» o «dale». Las decisiones ante metas superpuestas tienen su propio léxico. Hay alias deportivos en inglés, aunque el intérprete que llega a esas categorías sigue dependiendo del español. [API de Coach](../api/ai/chat.ts) · [Intérprete](../server/coachGoalConversation.ts) · [Propuestas](../server/coachGoalProposal.ts) · [Decisiones](../server/coachGoalDecision.ts) · [Deportes](../src/utils/workoutCategories.ts)

Pasar un idioma de presentación validado al servidor con compatibilidad en español para clientes existentes. Localizar prompts, transcripción, ayuda y errores. Separar la gramática y los alias por idioma y normalizar su salida hacia los mismos contratos de acción, actividad y período. Para mensajes cortos, conservar el contexto y la fecha de la solicitud a la que responden. Mantener la verificación de evidencia y el guardado tras la confirmación explícita. Cubrir en ambos idiomas las correcciones, rangos ambiguos, objetivos independientes, duplicados y decisiones de actualización o cancelación. Conservar las pruebas y conversaciones históricas en español.

## Zona horaria, unidades e indexación

El registro diario usa la fecha local del dispositivo. El cierre de objetivos usa `America/Argentina/Buenos_Aires` en cliente y base. La interfaz sigue usando kg, cm, ml, kcal y minutos. El idioma cambia el formato visible y deja independientes la zona horaria, las unidades y el cálculo. Una etapa posterior decidirá cómo elegir zona y unidades sin desplazar registros históricos ni cierres. [Fecha diaria](../src/utils/helpers.ts) · [Calendario de objetivos](../src/utils/coachGoals.ts) · [Cierre en base](../supabase/migrations/20261201131600_coach_goal_lifecycle.sql) · [Unidades](../src/types/index.ts)

La landing conserva una URL canónica. El HTML estático ofrece metadatos en español a rastreadores sin JavaScript. La inserción del contenido necesita JavaScript. El arranque actualiza `lang`, título y descripciones según la preferencia efectiva del visitante. Si se decide indexar cada idioma por separado, harán falta URLs estables, HTML rastreable por idioma, canonical propio y referencias `hreflang` recíprocas.
