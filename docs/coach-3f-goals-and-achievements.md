# Coach 3F · Objetivos inteligentes y logros

Base de la iteración `59bb9b52982edbf6ea46067f7366f4a63e6c8477`, merge del PR #114. «Mis objetivos» permite preparar una meta manual y confirmarla. Coach puede preparar propuestas deportivas independientes. Perfil muestra el historial, el total de objetivos cumplidos y los filtros Todos, Cumplidos y No alcanzados.

## Calendario, evidencia y correcciones

- El calendario de objetivos usa la fecha de Buenos Aires. «Esta semana» abarca lunes a domingo. Los meses son calendarios completos y el período personalizado admite hasta 31 días. La fecha inicial más antigua es el comienzo del mes actual o seis días antes, la que ocurra primero. Puede comenzar hasta 31 días hacia adelante y el último día debe ser hoy o posterior al confirmar un alta.
- La aplicación comparte las cinco categorías de los chips de ejercicio. Se reconocen los nombres canónicos y alias completos. Una etiqueta como «Gimnasio y running» cuenta para la meta general, y queda sin clasificar para una meta específica. El servidor calcula su propio progreso con los registros del propietario.
- Una meta se sigue contando hasta su último día inclusive. La primera consulta autenticada de Coach o Perfil posterior al período ejecuta el cierre idempotente. Se guarda la última meta confirmada, el conteo verificable, su porcentaje, la cobertura, la cantidad de registros sin resolver y el instante de materialización. Perfil agrupa por el mes de fin del período y, para cancelaciones, por el mes de cancelación.
- Con registros íntegros, una meta de 12 sesiones termina «Cumplido» con 14/12 (117 %) y «No alcanzado» según tus registros con 8/12 (67 %). Los días sin entradas conservan su lugar en la cobertura. Para pasos cuentan los días registrados que alcanzan el umbral, incluso si sólo hubo pasos registrados algunos días. La cobertura describe lo que quedó en la app.
- Una fila pertinente con vínculo o fecha contradictorios, actividad sin clasificar o medición de pasos inválida se registra como evidencia sin resolver. Si los datos verificables ya llegan a la meta, el logro muestra el mínimo confirmado. Si quedan por debajo, la tarjeta muestra «Evidencia insuficiente» y el conteo verificable disponible, sin presentar un porcentaje definitivo. Una falla temporal de lectura interrumpe el cierre y permite consultarlo de nuevo.
- El cierre usa los registros disponibles al materializarse, incluido todo el período si supera la ventana reciente del Coach. Las ediciones o eliminaciones posteriores afectan los registros y las metas en curso. El resultado archivado conserva la evidencia que se utilizó al cerrarlo. Una eventual rectificación de un resultado histórico requiere una decisión explícita y una operación auditable.

## Revisión de datos

La migración amplía `coach_goals` y conserva los objetivos existentes con actividad general. El ámbito del cálculo es la cuenta autenticada. La función de regularización y el disparador ejecutan con los permisos del propietario y sus políticas RLS. La escritura de estado solo puede cerrar un objetivo vencido, y el disparador calcula sus cifras. El límite de ocho metas vigentes, la unicidad y las versiones siguen en la base.

El borrado de registros diarios tiene alcance sobre los registros diarios. Conservar un logro durante ese borrado mantiene el significado de la constancia histórica. El borrado de la cuenta elimina las metas y sus resultados mediante la clave foránea. El repositorio carece de un flujo general de exportación de datos personales. Una exportación autorizada debe incluir las metas y sus campos de cierre junto con los demás datos de la cuenta. El resultado almacena agregados y evita copiar nombres o identificadores de entrenamientos.

## Aplicación y despliegue autorizados

1. Revisar la evidencia y la CI sobre el candidato exacto. El ensayo aislado aplica la migración sobre el esquema previo con metas y registros sintéticos.
2. Antes de cualquier cambio remoto, identificar un proyecto aislado y compatible. La configuración actual de Preview referencia el mismo proyecto Supabase que la app. La conformidad de una build de Vercel no verifica el nuevo esquema.
3. Con autorización para el entorno elegido, revisar tamaño de tablas y ventana del DDL. La migración `20261201131600_coach_goal_lifecycle.sql` es transaccional y usa `lock_timeout` de cinco segundos. Agrega campos e índices. Los cierres se materializan al consultar después de publicar la aplicación compatible.
4. Tras la aplicación de la migración en el entorno autorizado, publicar la revisión de aplicación correspondiente y comprobar acceso propio, aislamiento, confirmación y cierre con cuentas sintéticas. Aplicar la migración en Production y publicar Production son dos decisiones que requieren autorización explícita.
5. Si hay que retirar la aplicación después de materializar cierres, adoptar un lector que acepte `closed` o suspender el acceso a objetivos mediante el mecanismo existente con una autorización propia. Preservar resultados ya materializados.

[Validación del entorno y orden de aplicación](coach-3f1-validation-and-rollout.md)

Referencias de plataforma. [Políticas RLS de Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Permisos de funciones](https://supabase.com/docs/guides/database/functions)
