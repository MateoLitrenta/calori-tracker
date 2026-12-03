# Internacionalización de la aplicación · Etapa 6B

## Inventario

- **Acceso y onboarding.** 6B.1 cubre login, registro, recuperación, sus validaciones y los cuatro pasos del onboarding. Las etiquetas se traducen al presentar los valores de perfil. [Acceso](../src/components/AuthModal.tsx) · [Recuperación](../src/components/PasswordRecoveryPage.tsx) · [Onboarding](../src/components/Onboarding.tsx)
- **Navegación e Inicio.** 6B.1 cubre la navegación privada y la carga. 6B.2 incorpora calendario e historial, balances y desgloses, hábitos y registro de comidas y entrenamientos. Los resultados de estimación distinguen las etiquetas localizadas del texto original del servicio. [Detalle diario](../src/components/DailyPanel.tsx) · [Períodos](../src/utils/historyPeriods.ts) · [Estimación](../src/components/EntryEstimateResult.tsx)
- **Datos.** 6B.2 cubre períodos, gráficos, ejes, detalle, comparativas y cobertura. La selección se conserva al ir al selector de Perfil y regresar con la misma cuenta. [Datos](../src/components/ChartsView.tsx)
- **Coach.** 6B.3 incluye conversación, historial, interpretación de pedidos, prompts y propuestas. La tarjeta compartida de objetivos ya admite el idioma de presentación solicitado desde Perfil. [Coach](../src/components/ChatView.tsx) · [Tarjeta de objetivo](../src/components/CoachGoalCard.tsx)
- **Perfil.** 6B.2 completa los datos personales, las mediciones de peso, el objetivo energético, los logros y su historial, la cuenta y la gestión de datos. Apariencia e Idioma comparten el selector de 6B.1. [Perfil](../src/components/ProfileView.tsx) · [Logros](../src/components/ProfileAchievements.tsx)
- **Capturas.** Las siete escenas de la landing tienen capturas auténticas en inglés y español. El HTML inicial y React eligen el mismo idioma, tema y tamaño. [Capturas y protocolo](evidence/i18n-coach-6b-3/README.md)

Para sumar Suscripciones, crear un catálogo de dominio con `satisfies Catalog<SubscriptionMessages>` y las mismas claves en español e inglés. Usar `interpolate` para valores, `translatePlural` para cantidades y los formateadores basados en `Intl` para moneda y fechas. La infraestructura actual cubre el dominio sin dependencias nuevas. [Funciones de traducción](../src/i18n/language.ts)

## Conversaciones y objetivos en dos idiomas

El servidor acepta el idioma efectivo de cada solicitud y usa español para clientes anteriores. Los mensajes originales se envían en el idioma en que se escribieron. La respuesta y los supuestos de las nuevas estimaciones siguen la preferencia actual. El dictado pide transcribir literalmente incluso si se mezclan idiomas. [API](../api/ai/chat.ts) · [Cliente](../src/services/aiService.ts)

El intérprete reconoce expresiones en ambos idiomas y verifica cantidades, actividad, período y citas contra lo que escribió la persona. Una corrección puede llegar en otro idioma. Si hay ambigüedad de fecha, período u objetivo se pide una aclaración. Para editar y cancelar se identifica una meta vigente de la cuenta. La decisión sobre metas superpuestas y cada confirmación conservan sus validaciones previas. [Reglas lingüísticas](../server/coachGoalLanguage.ts) · [Intérprete](../server/coachGoalConversation.ts) · [Pruebas](../tests/coach-goal-language.test.mjs)

Los ensayos con proveedor simulado cubren mensajes, comidas por texto y foto, entrenamientos, respuestas con registros parciales, conversaciones mixtas, dictado, propuestas y confirmaciones independientes. Quedan por contrastar con Gemini real la naturalidad de las respuestas, la estimación a partir de fotos y la fidelidad de dictados con distintos acentos o ruido. También queda pendiente la validación conversacional exhaustiva en los dos idiomas. [Pruebas de contrato](../tests/coach-language.test.mjs) · [Protocolo de Gemini real](coach-3f1-validation-and-rollout.md)

## Zona horaria, unidades e indexación

El registro diario usa la fecha local del dispositivo. El cierre de objetivos usa `America/Argentina/Buenos_Aires` en cliente y base. La interfaz sigue usando kg, cm, ml, kcal y minutos. El idioma cambia el formato visible y deja independientes la zona horaria, las unidades y el cálculo. Una etapa posterior decidirá cómo elegir zona y unidades sin desplazar registros históricos ni cierres. [Fecha diaria](../src/utils/helpers.ts) · [Calendario de objetivos](../src/utils/coachGoals.ts) · [Cierre en base](../supabase/migrations/20261201131600_coach_goal_lifecycle.sql) · [Unidades](../src/types/index.ts)

La landing conserva una URL canónica. El HTML estático ofrece metadatos en español a rastreadores sin JavaScript. La inserción del contenido necesita JavaScript. El arranque actualiza `lang`, título y descripciones según la preferencia efectiva del visitante. Si se decide indexar cada idioma por separado, harán falta URLs estables, HTML rastreable por idioma, canonical propio y referencias `hreflang` recíprocas.

La comprobación de correos transaccionales incluye una recuperación real y la verificación de los destinos de retorno habilitados por el proveedor.
