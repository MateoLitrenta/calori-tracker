# CALORI V1.0 · IA.2A.3A · Validación local de porciones

## Alcance y continuidad

Trabajo local en la rama `codex/v1-ia2a2a` sobre los 14 archivos preservados de IA.2A.2A. La referencia publicada sigue siendo el [Draft #189](https://github.com/MateoLitrenta/calori-tracker/pull/189), rama `codex/v1-ia2a1-provider-readiness`, base de trabajo `11f8880cf64ef5159adf4fefe4e9ace068c47eaf`. La rama local carece de upstream. No hay commit nuevo, push, ejecución de Actions, migraciones ni despliegue. La autorización previa de CI móvil permanece sin utilizar.

## Decisiones y límites de confianza

El problema anterior era de alcance. Detectar una cifra admisible en el mensaje no demostraba que describiera el alimento, la persona y la medida de la propuesta. Las marcas del proveedor tampoco demuestran la cantidad ingerida.

- El proveedor interpreta la escena y el lenguaje abierto y estima nutrientes. En imágenes se solicita una observación estructurada opcional con identidad del alimento, porción completa, escala, referencia y confianza. Sigue vigente el contrato anterior de `quantityEvidence`. La ruta de texto no necesita describir la imagen.
- `src/utils/mealPortions.ts` representa cada observación mediante rol, alimento, dimensión y valor. Distingue consumo, contexto del envase, preparación, servicio, terceros, negación e incertidumbre. Segmenta eventos y verifica correcciones y foco. Convierte masa y volumen por separado. Cuenta piezas sin derivar gramos de utensilios, tazas o unidades. Los términos culinarios y lingüísticos tienen cobertura finita.
- `server/photoEvidence.ts` y `server/visualPortion.ts` contrastan los datos del usuario con descripción, nombre, detalles, supuestos y respuesta. Una afirmación visual contradictoria no sustituye la cantidad personal. Sin cantidad aportada, se admite una porción visible completa con evidencia suficiente. La referencia visual sirve para aproximar. Los mensajes heredados con `visible` pueden omitir observaciones y se validan por contradicciones. El servidor carece de una segunda medición de los píxeles.
- El manejador del Coach y el estimador conservan el límite de una invocación por operación en los flujos comprobados. Si falta evidencia, se retiran cifras y acciones, se pide aclaración y se libera la reserva. Al responder sobre cantidad, hora o preparación solo se considera la solicitud de usuario inmediatamente vinculada, con controles de cambio de alimento, cierre y consentimiento. Una respuesta previa del asistente no acredita una cantidad.
- El validador de acciones conserva las restricciones de fecha, duplicados, titularidad y consentimiento. En un mensaje con varios sujetos requiere evidencia positiva del consumo propio para considerar una comida. Los validadores de platos corregidos y de comidas con horarios controlan las medidas por alimento. Se conserva la revisión humana, la escritura idempotente, los recibos, el descarte y la recuperación ante respuesta perdida. No cambiaron tarifas, planes, fórmulas, controles visuales ni rutas de navegación.
- Todavía es posible que una ración físicamente incorrecta esté descrita de manera coherente en todas las salidas del modelo. Si falta una cifra en una salida heredada, verificar que no haya contradicción no permite auditar el peso realmente usado en su cálculo calórico.

## Experimentos reproducibles y separación de muestras

Respuestas prefijadas, transporte en memoria y datos sintéticos. En ambas muestras se fijaron los casos y criterios antes de evaluar. Las dos muestras fueron elaboradas independientemente. Se preservaron las 37 intervenciones de la futura validación. Cada comparación utiliza el mismo estado inicial de IA.2A.2A.

| Prueba | Antes | Después | Lectura |
| --- | ---: | ---: | --- |
| Primera muestra independiente, 144 casos | 84 | 122 | Primera versión congelada. Quedaron dos estimaciones ajenas o compartidas con consumo simulado. |
| Repetición dirigida de esos 144 | 84 | 143 | Segunda versión. Los casos ya se conocían. Un caso mantiene la aclaración de fecha de preparación frente a consumo. |
| Segunda muestra independiente, 112 casos | 71 | 102 | Resultado estricto final del laboratorio. 35 mejoras, 4 regresiones y 6 fallos persistentes. |
| Navegadores, 108 recorridos | 42 | 108 | Nueve guiones, dos idiomas, tres anchos y dos motores. No son 108 frases independientes. |

La segunda reserva tiene huella SHA-256 `38954d8b0df56ee63b3fb70e9cad37066d28359222dc59be0f79b5cb68aedbd8`. Cumplimiento estricto de 52/56 en el estimador, 50/56 en el Coach, 49/56 en español y 53/56 en inglés. Las estimaciones injustificadas pasaron de 5 a 0 de 24, las cantidades incompatibles aceptadas de 26 a 0 de 32 y las aclaraciones innecesarias permanecieron en 7 de 56. Se observaron cero escrituras y cero recibos antes de confirmar. El protocolo computó 8 rechazos de declaraciones válidas sobre 48, 1 rechazo visual sobre 8 y 2 consumos indebidos finales. Al inspeccionar los datos, dos propuestas conservaron todas las cantidades y se normalizó «al mediodía» a las 12:00 en vez de la hora de prueba 12:30. Ambas cuotas estaban previstas. Se mantienen las penalizaciones originales. Las siete aclaraciones reales corresponden a cantidades declaradas. Otro mensaje quedó detenido por aislamiento antes de reservar. Hubo 111 llamadas simuladas en cada versión y 49 consumos y 62 liberaciones en la final.

Las regresiones afectan dos actores con verbos indirectos, la cantidad cocinada para la semana y el volumen del plato frente a la sopa ingerida. También queda fricción en abreviaturas inglesas, servicio seguido de ingesta y caldo frente a hidratación. No se ajustó el código con la segunda muestra. La proporción estricta de 102/112 no estima el acierto general del producto. Son ejemplos elegidos y respuestas simuladas. Se recomienda revisar la fricción antes de promover el candidato y separar cualquier futura validación real.

## Controles técnicos

- Node 24.22.2, PostgreSQL 17.11 y PostgREST 16.5 descartables. Suite completa de 2.351 pruebas aprobadas, incluidas las 2.331 existentes y 20 añadidas. Se conservaron los criterios anteriores. Las selecciones de pruebas se solapan con el total.
- 98 decisiones y 76 liquidaciones correctas, con 18 consumos y 58 liberaciones. Los 22 casos restantes ejercitan peso sin liquidación. Se reprodujeron 30/30 variantes, 16/16 contrastes de titularidad, 28/28 de escala y 12/12 adicionales de encuadre.
- GoTrue local con imagen ya disponible, contenedor aislado, puerto de loopback y Chromium. La primera ejecución final agotó los 30 s de espera de respuesta de la prueba de objetivos en español. El mismo guion aislado pasó 7/7 sin cambiar el tiempo ni las aserciones. La adaptación local de arranque de Docker se mantiene fuera del repositorio. La causa de esa intermitencia no quedó demostrada.
- TypeScript web y cuatro APIs, lint sin errores, build web, Mobile Lab e INT.2 offline correctos. Persisten 20 advertencias de lint y el aviso de importación de Capacitor. El build de laboratorio y sus contratos no acreditan una compilación nativa distribuible.
- Chromium y WebKit con escritorio de 1440 px, móvil de 390 y 320 px. Ninguna escritura previa y 24 confirmaciones con una escritura cada una por versión. El estimador mantiene el aviso genérico heredado. En 320 px las propuestas largas pueden requerir desplazamiento vertical.
- El banco original recuperado coincide en 186 pares, con 168 de texto y 18 de imagen. Huella neutral `863ab4f435e007253d6661baac63d64642a265aeb915351c577cb91d7f4930dc`. El comparador deja fuera del análisis de calidad los 186 originales sin identidad efectiva suficiente. La copia derivada sintética admite 186 pares y excluye mediciones económicas reales. Se verificaron 19 contrastes y el límite de vigencia de las tarifas con reloj simulado. Un costo desconocido conserva valor nulo. El costo incremental externo de esta etapa es USD 0.

## Reanudación en Mac y Windows

Verificar la rama, el árbol, el upstream y el Draft antes de sincronizar. Las huellas de fuentes excluyen la documentación de cierre. En Mac se preservan tanto la copia inicial como ambos candidatos de laboratorio. En Windows, partir de una copia limpia aislada del SHA de referencia, con finales de línea LF. Validar con `git apply --check IA.2A.3A-completo.patch` antes de aplicar el acumulado. Si ya están los 14 cambios iniciales idénticos, usar únicamente `IA.2A.3A-incremental.patch`. No aplicar ambos. Ante diferencias preservar el trabajo local y contrastar las huellas.

Usar Node 24 y dependencias del lockfile. Las pruebas dirigidas se ejecutan con `node --test tests/v1-ia2a1-photo.test.mjs tests/v1-ia2a3a-portions.test.mjs tests/v1-ia2a3a-visual.test.mjs`. Las suites de datos requieren binarios de PostgreSQL y PostgREST solo locales. Para reproducir las muestras usar las instrucciones de cada carpeta privada sobre una copia de los archivos. Evitar realimentar los casos conocidos como muestras independientes. Ninguna acción de publicación forma parte de este cierre.
