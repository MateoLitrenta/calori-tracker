# Internacionalización de la aplicación · Etapa 6B

## Inventario

- **Acceso y onboarding.** 6B.1 cubre login, registro, recuperación, sus validaciones y los cuatro pasos del onboarding. Las etiquetas se traducen al presentar los valores de perfil. [Acceso](../src/components/AuthModal.tsx) · [Recuperación](../src/components/PasswordRecoveryPage.tsx) · [Onboarding](../src/components/Onboarding.tsx)
- **Navegación e Inicio.** 6B.1 cubre la navegación privada y la carga. 6B.2 incorpora calendario e historial, balances y desgloses, hábitos y registro de comidas y entrenamientos. Los resultados de estimación distinguen las etiquetas localizadas del texto original del servicio. [Detalle diario](../src/components/DailyPanel.tsx) · [Períodos](../src/utils/historyPeriods.ts) · [Estimación](../src/components/EntryEstimateResult.tsx)
- **Datos.** 6B.2 cubre períodos, gráficos, ejes, detalle, comparativas y cobertura. La selección se conserva al ir al selector de Perfil y regresar con la misma cuenta. [Datos](../src/components/ChartsView.tsx)
- **Coach.** 6B.3 incluye conversación, historial, interpretación de pedidos, prompts y propuestas. La tarjeta compartida de objetivos ya admite el idioma de presentación solicitado desde Perfil. [Coach](../src/components/ChatView.tsx) · [Tarjeta de objetivo](../src/components/CoachGoalCard.tsx)
- **Perfil.** 6B.2 completa los datos personales, las mediciones de peso, el objetivo energético, los logros y su historial, la cuenta y la gestión de datos. Apariencia e Idioma comparten el selector de 6B.1. [Perfil](../src/components/ProfileView.tsx) · [Logros](../src/components/ProfileAchievements.tsx)
- **Capturas.** La landing en inglés muestra por ahora las demostraciones auténticas en español. Recapturar las vistas desde la aplicación en inglés con datos sintéticos al completar las traducciones internas.

Para sumar Suscripciones, crear un catálogo de dominio con `satisfies Catalog<SubscriptionMessages>` y las mismas claves en español e inglés. Usar `interpolate` para valores, `translatePlural` para cantidades y los formateadores basados en `Intl` para moneda y fechas. La infraestructura actual cubre el dominio sin dependencias nuevas. [Funciones de traducción](../src/i18n/language.ts)

## Coach en inglés

El prompt y la transcripción piden español. El intérprete verifica verbos, números y meses, rangos como «este mes», separadores, negaciones y respuestas breves como «sí» o «dale». Las decisiones ante metas superpuestas tienen su propio léxico. Hay alias deportivos en inglés, aunque el intérprete que llega a esas categorías sigue dependiendo del español. [API de Coach](../api/ai/chat.ts) · [Intérprete](../server/coachGoalConversation.ts) · [Propuestas](../server/coachGoalProposal.ts) · [Decisiones](../server/coachGoalDecision.ts) · [Deportes](../src/utils/workoutCategories.ts)

Pasar un idioma de presentación validado al servidor con compatibilidad en español para clientes existentes. Localizar prompts, transcripción, ayuda y errores. Separar la gramática y los alias por idioma y normalizar su salida hacia los mismos contratos de acción, actividad y período. Para mensajes cortos, conservar el contexto y la fecha de la solicitud a la que responden. Mantener la verificación de evidencia y el guardado tras la confirmación explícita. Cubrir en ambos idiomas las correcciones, rangos ambiguos, objetivos independientes, duplicados y decisiones de actualización o cancelación. Conservar las pruebas y conversaciones históricas en español.

## Zona horaria, unidades e indexación

El registro diario usa la fecha local del dispositivo. El cierre de objetivos usa `America/Argentina/Buenos_Aires` en cliente y base. La interfaz sigue usando kg, cm, ml, kcal y minutos. El idioma cambia el formato visible y deja independientes la zona horaria, las unidades y el cálculo. Una etapa posterior decidirá cómo elegir zona y unidades sin desplazar registros históricos ni cierres. [Fecha diaria](../src/utils/helpers.ts) · [Calendario de objetivos](../src/utils/coachGoals.ts) · [Cierre en base](../supabase/migrations/20261201131600_coach_goal_lifecycle.sql) · [Unidades](../src/types/index.ts)

La landing conserva una URL canónica. El HTML estático ofrece metadatos en español a rastreadores sin JavaScript. La inserción del contenido necesita JavaScript. El arranque actualiza `lang`, título y descripciones según la preferencia efectiva del visitante. Si se decide indexar cada idioma por separado, harán falta URLs estables, HTML rastreable por idioma, canonical propio y referencias `hreflang` recíprocas.
