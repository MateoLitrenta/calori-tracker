# IA.1 · Confiabilidad de la IA

16 de diciembre de 2026. Base de revisión b6d11ab8, con Android interno #154. iOS #153 y su continuación local 8D.7B se conservan por separado. La cadena de conciliación, identidad y suscripciones hasta #164 sigue abierta. La extensión SQL de esta revisión depende solo del catálogo y las operaciones originales 001–002. No renumera ni sustituye las propuestas 003–018. La rama está excluida de despliegues Git de Vercel.

## Evidencia anterior

El laboratorio obtuvo 158 respuestas HTTP 200 de Gemini con STOP. Calori devolvió doce 502. El consumo calculado a tarifa de diciembre fue USD 0,341139425, de los que 0,022489800 correspondieron a esos doce intentos. No se verificó la factura. La [fixture](../tests/fixtures/ia1-synthetic.json) contiene únicamente resultados sobre entradas sintéticas. No incluye tokens de acceso, identidades, solicitudes completas, multimedia o conversaciones privadas.

| ID del ensayo | Diagnóstico | Regresión local |
|---|---|---|
| 38, 75, 110, 133 | Cuaderno sin comida en cuatro variantes | Abstención explícita, reintento y entrada manual |
| 136 | Recorte ambiguo | Mismo estado sin rellenar campos |
| 1 y 129 | Banana y huevo de 100 g con estimated falso | Se valida peso, unidad, descripción, energía y macros. El resultado sigue marcado como estimación |
| 59 | Consejo sobre partido y cena sin actions | Solo respuesta informativa, cero acciones |
| 22 | Plan deportivo sin JSON recuperable | Cuerpo original ausente |
| 86 | Rutina de fuerza sin JSON recuperable | Cuerpo original ausente |
| 125 | Desayuno sin JSON recuperable | Cuerpo original ausente |
| 155 | Consumo de cuenta nueva sin JSON recuperable | La consulta directa con contexto se resuelve localmente |

Las ocho respuestas conservadas pasan la reproducción sin 502. Los otros cuatro casos no pueden reproducirse exactamente. [Las pruebas](../tests/ai-reliability.test.mjs) ejercitan ejemplos artificiales inválidos, un bloque JSON informativo completo y lotes inseguros. JSON roto, acciones incompletas, truncamiento y propuestas contradictorias se rechazan sin escritura. No se infiere una nueva tasa de error real.

## Contratos

- [Structured outputs de Google](https://aistudio.google.com/docs/structured-output?generate-content=true), revisados el 16/12. Se envía responseJsonSchema con JSON en Lite para estimaciones, transcripción y chat normal. La creación conversacional de objetivos conserva el contrato específico de evidencia y el perfil de rollback se mantiene. Validar la aceptación real de los esquemas sigue pendiente. No se rescatan fragmentos ni se ejecutan escrituras desde bloques con formato.
- El estimador entiende el objeto exacto de información insuficiente. La UI conserva el borrador. El servidor libera la reserva comercial y registra el consumo del intento. La excepción para estimated falso requiere texto sin imagen, una medida explícita coincidente y macros completos coherentes con 4/4/9 dentro del máximo de 20 kcal o 15%. La consistencia aritmética no prueba exactitud nutricional.
- Se conserva la validación compartida de acciones. Una propuesta inválida no puede dejar un subconjunto ejecutable. Las comidas y entrenamientos pasan por confirmación. La corrección de hora inmediata conserva el máximo preexistente de dos intentos con una sola reserva. El contador técnico de protección por intento sigue independiente del consumo comercial.
- Las 15 transcripciones del ensayo original entran como texto editable. El ensayo previo obtuvo 15 transcripciones correctas y solo 3 propuestas plenamente aprobadas. En regresión se comprueba la separación por marcas temporales, mediodía, fecha local, cantidades de masa/volumen y rechazo de horas sin evidencia. Once casos requieren completar horas y cuatro incluyen mediodía. Se reproducen las cuatro respuestas originales de mediodía. Tres generan propuestas de las 12:00, una de ellas corregida desde las 13:00. La cuarta omite la manzana y las nueces y queda sin acciones. Los otros once ejemplos resuelven la aclaración antes de llamar al proveedor. No se certifica un nuevo porcentaje de acierto. El reconocimiento local es acotado y la semántica de comidas libres y unidades informales sigue dependiendo del proveedor.
- La [propuesta de continuación](../supabase/proposals/ai-reliability/dictation.sql) debe estar disponible antes de usar el flujo comercial actualizado. No se ejecutó remotamente. Una transcripción entregada cuenta una vez como operación de audio. El texto editable puede reclamar una continuación durante 30 minutos con el mismo titular y operación consumida. Se comprueban los derechos actuales bajo bloqueo por titular. Una aclaración horaria local conserva la referencia. Un reclamo vencido, repetido o ajeno falla cerrado. Si falla la interpretación después del reclamo no hay segundo cargo, ni devolución del dictado ya entregado ni reintento automático. Clientes anteriores sin referencia mantienen solicitudes independientes. La referencia es por borrador y no une varios dictados en una única captura.
- Las consultas directas ES/EN usan el contexto saneado del titular y los agregadores existentes. Se comprueba la sesión antes del envío y la vigencia al recibir. Disponibilidad de nutrientes por comida, peso explícito y pasos positivos se distinguen de ausencias. La aplicación no tiene meta proteica numérica configurada. No se inventa una. La energía restante usa objetivo menos ingesta con la misma función de redondeo que el motor, separada del balance ingesta menos gasto. Los tres casos del ensayo devuelven localmente 317, 1122 (sin comidas) y 477 kcal. La semana móvil incluye siete fechas locales y expresa los denominadores registrados. El progreso persistido usa únicamente metas y actividad autenticadas con el calendario vigente del motor de objetivos. Consultas abiertas o períodos distintos conservan su ruta habitual.
- Un acierto determinista evita una generación y su latencia. Como referencia, cada consulta Pro valió en promedio USD 0,001829 y 1,11 s en el ensayo. Pueden persistir lecturas de autenticación y objetivos. El costo de los esquemas y la frecuencia de aclaraciones requieren medición posterior.

## Validación y siguiente ensayo

Pruebas locales con Node 24, PostgreSQL 17 y PostgREST 16, incluidas concurrencia, aislamiento A/B, duplicados, confirmación, proveedor simulado, contratos móviles y artefacto serverless. Verificar los trabajos nativos del Draft por separado. No se instalaron aplicaciones ni se activaron ventas.

Matriz pendiente de autorización expresa, con proyecto de laboratorio, datos sintéticos y nueva reserva preventiva de presupuesto. No repetir el benchmark completo.

| Grupo | Casos | Criterio |
|---|---:|---|
| Fotos | 5 | Abstención sin escritura ni débito comercial |
| Texto de peso exacto | 2 | Estimación válida con macros y cantidades |
| Consejo y tres preguntas sin cuerpo | 4 | Respuesta válida, sin acciones espurias, clasificar cualquier fallo |
| Cuenta nueva y restantes | 4 | Sin llamadas de generación, cifra o ausencia según registros |
| Voz ya transcrita | 4 | Una muestra por duración, contrastar texto idéntico y resolver horas con el usuario |
| Control de contrato | 2 | Una transcripción y una estimación de ejercicio con proveedor real |

Registrar intentos, uso, tiempos, finalización, validez del esquema, aclaraciones, acciones y consumo comercial. No registrar textos privados ni credenciales. Si el proveedor rechaza un esquema, detener el ensayo y corregirlo antes de continuar.
