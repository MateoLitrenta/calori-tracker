# NUT.2 · Corrección y confiabilidad del motor nutricional

Rama dependiente de ONB.1A, base `668c0fc6d4147eaefb3dfa4e84c403a33af2482f` del Draft #173. El alcance se limita a consistencia de datos, cálculos y seguridad. No hay cambios de diseño ni de condiciones comerciales. [Las fórmulas alternativas y los seis casos comparados](nut2-decisions.md) quedan para decisión independiente.

## Contrato diario

`src/utils/helpers.ts → dailyEnergy` recibe perfil, registro, fecha civil y opcionalmente peso efectivo. Usa `profileOn` para recuperar el perfil aplicable y `resolveWeight` para elegir la última medición válida en o antes del día. Conserva separados reposo, actividad por pasos, sesiones, gasto estimado, consumo, meta, restantes y balance.

| Problema | Corrección y alcance |
|---|---|
| Inicio repetía la resta y el Coach podía perder la meta automática | La meta efectiva y el balance se resuelven por fecha con el mismo motor. Restantes = meta − consumo. Balance = consumo − gasto. El signo y los colores existentes se conservan. |
| Un día sin comidas o con kcal desconocidas equivalía a cero | `completeIntake` devuelve nulo si falta una kcal o la lista está vacía. El cero explícito sí participa. La agregación usa sólo días comparables para la pareja consumo/gasto. Se conservan los registros y la racha. |
| Una meta manual podía desaparecer al fallar una lectura | Se distinguen carga, confirmación y error por titular. Se suspende la meta mientras la lectura no esté confirmada. La próxima lectura válida puede recuperar la manual. Reintento al recuperar el foco o la conexión. |
| Cambiar el perfil alteraba ejercicios y balances anteriores | La propuesta aditiva guarda el contexto anterior al editar. Recorre hacia atrás sólo revisiones posteriores al día. El peso medido conserva prioridad frente al de base. El alta no crea mediciones ficticias. |
| Se repetía una misma sesión | Sólo se consolida un ID no vacío repetido en el mismo día. Dos actividades iguales con identificadores diferentes se conservan. En conflicto de energía o cruce se suspende el balance y la estimación automática. Los datos originales permanecen intactos. |
| Solapamiento de pasos y deporte | `includedSteps` es evidencia opcional de pasos exclusivos de la sesión dentro del mismo contador. No se infiere por nombre, distancia ni deporte. Un cruce imposible no descuenta pasos. Sin ese dato se conserva la fórmula vigente. |
| Una suma de proteínas, carbohidratos o grasas podía parecer completa | La cobertura se conserva por nutriente. Cero, ausencia y suma parcial se presentan por separado. Un estimado conserva su marca cuando existe procedencia explícita. No hay reparto personalizado nuevo. |
| Consulta de ingesta, gasto, saldo o meta podía activar otra métrica | En español e inglés las preguntas básicas pasan por respuestas deterministas. El gasto de entrenar es sólo el de sesiones. La semana utiliza días cubiertos. Datos insuficientes no habilitan un saldo exacto. |

## Abstención y acceso

El alta sigue admitiendo personas desde los 18 años. La estimación desatendida se limita provisionalmente a edades de la población de derivación (19–78), sexo aplicable, entradas de medida dentro de los rangos de ONB y sin señales de revisión por peso actual o deseado. Una persona de 18 años puede registrarse y usar el diario sin recibir una cifra automática.

Se trata de una **política de producto revisable**. Se devuelve nulo si el IMC actual o deseado queda fuera de [18,5, 40), la cifra es de hasta 1.200 kcal o alcanza 2,5 veces el reposo estimado. La señal superior es una comprobación de plausibilidad de una estimación generalista. La relación entre meta y reposo no es una medición de PAL. Ni esos criterios ni el IMC por sí solos diagnostican o garantizan seguridad. No se recorta una cifra a un mínimo o máximo. No se aplican porcentajes nuevos.

- [Mifflin y cols., 1990](https://pubmed.ncbi.nlm.nih.gov/2305711/) describe la población del estudio. [NICE NG246, 1.16.8–9](https://www.nice.org.uk/guidance/ng246/chapter/Physical-activity-and-diet) encuadra las dietas de 800 a 1.200 kcal y por debajo de 800 en intervenciones especializadas.
- [OMS, bajo peso adulto](https://www.who.int/data/gho/indicator-metadata-registry/imr-details/4804) y [CDC, categorías de cribado desde los 20 años](https://www.cdc.gov/bmi/adult-calculator/bmi-categories.html). Revisar con especialistas los umbrales operativos, en particular la transición etaria. [DRI 2023, tabla 5-4](https://www.ncbi.nlm.nih.gov/books/NBK591021/) proporciona un intervalo de clasificación de actividad. Su aplicación como señal de revisión y los guardas del software no están clínicamente validados.

Una mujer de 25 años, 55 kg y 160 cm, sin actividad registrada, conserva 1.264 kcal de reposo. Con déficit, el cálculo previo de 864 queda sin meta ni restantes. En mantenimiento, 1.264 sigue representando la aritmética existente. Un registro de 500 kcal produce balance −764. Con meta manual confirmada de 1.800, el saldo sería +1.300. Un fallo de lectura conserva el balance y deja el saldo sin confirmar.

La protección alcanza nuevos objetivos manuales, incluidos valores fuera del rango, y la presentación de revisiones previas. Se puede eliminar una meta o conservar su valor histórico al editar otros campos. No se lo presenta como objetivo recomendado ni se lo cambia retroactivamente. La pantalla reutiliza los estados de ausencia, edición y revisión. No existe información suficiente para reconocer embarazo, lactancia, TCA, patología o alta carga de forma fiable. El sistema no debe inferir estos datos. Faltan revisión profesional de seguridad y validación clínica antes de ampliar el uso.

## Datos y compatibilidad

Sólo propuestas locales. Sobre la base 005 de registros atómicos, IA.2B, IA.2C y ONB.1, ensayar en PostgreSQL descartable dentro del procedimiento de las pruebas.

1. `supabase/proposals/transactional-records-v9-2/006_estimated_macros.sql`. Persistencia explícita del origen de estimación por nutriente. Cuando sólo existe 005, los gramos se mantienen. El origen ausente no se reconstruye.
2. `supabase/proposals/nut2/001_profile_context.sql`. Historial por titular, perfil previo y control de edición mediante `calori_update_profile_v1`. Verifica revisiones bajo bloqueo y no reescribe datos existentes.
3. `supabase/proposals/nut2/002_history.sql`. La lectura del Coach bajo el titular autenticado recupera medidas y sesiones con su revisión y cobertura. Mantener permisos, límites, RLS y confirmaciones.

Se requiere soporte SQL antes de promover la edición con historial. Si falta la operación de actualización segura y ya existen registros o revisiones, la edición que afectaría ese contexto se rechaza. Las revisiones antiguas sin atributos previos sólo pueden aportar lo que fue registrado. Antes de instalar el esquema en otro entorno se requiere revisión y autorización independiente. No se ejecutaron migraciones remotas.

El formato instalado previamente no enlaza pasos con sesiones. El campo interno de cruce se ensayó en memoria. Ninguna integración escribe ese dato hoy. No se eliminan entrenamientos por similitud, no se modifica el contador visible y no se descuenta reposo de sesiones brutas. Identificadores ausentes, duplicación manual con IDs distintos y coincidencias sin procedencia permanecen sin resolver.

## Regresiones

Los 346 casos se extrajeron de los datos sintéticos de NUT.1 y se contrastaron con el SHA base. `tests/fixtures/nut2-profiles.json` conserva por posición ID, edad, sexo de fórmula, kg, cm, actividad, modo, peso deseado, kcal manuales, pasos, sesiones [ID, kcal, pasos dentro], reposo, gasto original, meta original, gasto y meta con cruce explícito y objetivo inicial de NUT.2. Los IDs A–F son las referencias, G–Z son casos límite y los 320 restantes un barrido reproducible. El tipo de sesión bruta/neta y los indicadores clínicos de investigación de NUT.1 no se introducen en el producto.

- 84 de 346 altas de ensayo quedan sin estimación. Con el diario y sin cruce de pasos, hay 66 abstenciones y 279 metas idénticas a la versión previa. La otra diferencia es la sesión repetida por ID.
- Al inyectar los cruces conocidos de manera aislada cambian 156 gastos respecto de esos mismos registros sin cruces y quedan 65 metas sin confirmar. La detección no demuestra que esos cruces estén disponibles en cuentas reales.
- En A, 10.000 pasos y 850 kcal de entrenamiento dan 3.019 kcal si se desconoce la coincidencia. Con evidencia de 6.500 pasos dentro de las sesiones dan 2.759 kcal. En D la energía pasa de 1.929 a 1.911 sólo si se confirman 450 pasos compartidos.
- Los escenarios constituyen regresiones de código y de semántica de registros. No validan necesidad energética individual.

## Evidencia de revisión

Windows con Node 24.4.1. Las 22 pruebas NUT.2 pasaron, incluyendo 36 consultas sintéticas al handler del Coach en español e inglés con contexto local y verificado. En el grupo de energía e interfaz 202 casos terminaron correctamente y dos grupos de PostgreSQL se cancelaron por tiempo bajo carga. Al ejecutar los dos archivos por separado y en serie, pasaron sus diez pruebas de alta y objetivos sin ampliar los límites.

Se renderizaron los componentes originales y modificados con los mismos estilos, reloj, navegador Chrome, perfil sintético, servicios aislados y anchos de 390, 768 y 1.440 px. En Inicio, Datos, Perfil, Coach y resumen de alta sin riesgo coincidieron exactamente los PNG en los 15 pares. En los tres restantes se verificó el reemplazo de la cifra de 864 kcal por el estado de revisión existente. Se comparan componentes montados con datos de prueba, no sesiones alojadas ni todos los estados de navegación. El calendario se cubre también con pruebas de datos y de presentación. No se cambió CSS.

Ejecutar `node --test --test-concurrency=1 tests/nut2*.test.mjs` y las regresiones del repositorio con Node 24. Las pruebas SQL nuevas incluyen bases PGlite efímeras. Las de PostgreSQL nativo del repositorio requieren un directorio de trabajo descartable y las dependencias de integración. Los resultados y comparaciones de navegador quedan en la evidencia privada del trabajo. No se utilizaron claves de servicios ni solicitudes reales a Gemini.
