# NUT.2 · Fórmulas para decisión del propietario

**Propuesta separada.** Ninguna de las alternativas numéricas de este documento está activa. El laboratorio NUT.1 comparó cálculos con datos sintéticos. No midió gasto real ni certificó seguridad clínica.

## Decisiones pendientes

| Magnitud | Regla que sigue vigente | Problema | Alternativa para evaluar |
|---|---|---|---|
| Reposo | Mifflin simplificada, redondear 10 × kg + 6,25 × cm − 5 × años + 5 para Masculino o −161 para Femenino | La estimación individual puede diferir del gasto medido. El reposo por sí solo tampoco representa todo un día. | Conservarla para adultos con entradas aplicables. Contrastar Harris–Benedict revisada y 370 + 21,6 × kg de masa libre de grasa sólo con composición fiable. No inferir esa masa del IMC. |
| Actividad habitual | `calculateTDEE` multiplica el reposo por 1,20 / 1,375 / 1,55. No es el cálculo de la tarjeta diaria. | El nivel de ONB excluye entrenamiento y se reducen cuatro opciones a tres. | Pedir confirmación separada de la actividad total habitual. Comparar las ecuaciones EER de mantenimiento en adultos con seguimiento y con categorías plausibles. |
| Gasto del día | Reposo completo + kcal de pasos + kcal de entrenamientos. NUT.2 sólo consolida evidencia de duplicación. | Omite componentes de actividad cotidiana y el efecto térmico. Mezcla 24 h de reposo con un día abierto. | Plan habitual estable. Mostrar por separado movimiento registrado. Probar en paralelo un híbrido que añada únicamente la desviación respecto al movimiento ya incluido, al cerrar días comparables. |
| Pasos y sesiones | redondear(pasos × 0,04) y sumar kcal declaradas de sesiones | Un mismo paso no tiene un costo individual fijo. Puede haber sesiones brutas, netas o de procedencia incierta. | Estudiar distancia, intensidad y procedencia antes de aprobar otra conversión. Sólo descontar reposo de una sesión bruta si se conoce esa convención. No acreditar una sesión ya incluida en el total activo. |
| Déficit | −400 kcal | Equivale al 31,6 % de 1.264 y al 13,2 % de 3.019. | Ensayar un porcentaje de una referencia estable, con control de suficiencia y opción de mantener. −10 % es una hipótesis. No reinterpretar el ritmo organizativo del alta. |
| Superávit | +300 kcal | En bases pequeñas puede ser desproporcionado. | Comparar +5 % y mantenimiento en personas elegibles que entrenan fuerza. Revisar la evolución con ellas antes de modificar la meta. |
| Macros | Registro y objetivos manuales. Control aritmético 4/4/9. No hay reparto personalizado automático. | Un porcentaje puede dejar gramos inadecuados y una regla por kg puede exceder el presupuesto. | Probar proteína en g/kg, carbohidratos según carga y grasa dentro de un intervalo compatible. Verificar el cierre y omitir el reparto si no es viable. Conservar los datos originales y su calidad. |

## Seis casos del laboratorio

Valores de energía en kcal/día. La columna original reproduce el SHA `668c0fc`. A utiliza el factor de actividad. D es la estimación de mantenimiento habitual de National Academies. C representa el ensayo híbrido de NUT.1. La última meta es un experimento sobre D que incluye el ajuste porcentual, nunca sobre C. Las columnas A, D y C quedan fuera del motor activo. Los contrastes de macros son gramos de proteína / carbohidratos / grasa, con 30 % de energía como grasa, proteína de prueba de 1 a 1,6 g/kg según caso y carbohidratos residuales.

| Caso | Reposo | Original gasto / meta | A | D | C | Meta de ensayo | Macros de ensayo |
|---|---|---|---|---|---|---|---|
| A · hombre 26, 80 kg, 175 cm, gimnasio y fútbol | 1.769 | 3.019 / 3.019 | 2.742 | 3.137 | 3.597 | 3.137 | 128 / 420 / 105 |
| B · mujer 25, 55 kg, 160 cm, mantenimiento | 1.264 | 1.264 / 1.264 | 1.517 | 1.969 | 1.889 | 1.969 | 55 / 289 / 66 |
| C · hombre 35, 95 kg, 180 cm, pérdida | 1.905 | 2.125 / 1.725 | 2.619 | 3.116 | 3.056 | 2.804 | 114 / 378 / 93 |
| D · mujer 30, 65 kg, 168 cm, fuerza | 1.389 | 1.929 / 1.929 | 1.910 | 2.263 | 2.357 | 2.263 | 104 / 293 / 75 |
| E · hombre 22, 70 kg, 178 cm, ganancia | 1.708 | 2.328 / 2.628 | 2.349 | 3.041 | 3.187 | 3.193 | 112 / 448 / 106 |
| F · mujer 32, 60 kg, 168 cm, resistencia frecuente | 1.329 | 3.019 / 3.019 | 2.060 | 2.565 | 2.743 | Abstención del laboratorio | Revisar alta carga |

El perfil B en déficit es un ensayo adicional diferente de B en mantenimiento. La abstención de F pertenece al laboratorio con información de carga deportiva. El perfil efectivo de la aplicación no dispone de ese cribado. En C, cambiar sólo el −400 por −10 % sobre el gasto vigente da 1.913. En E, cambiar sólo el +300 por +5 % da 2.444. Así se separa el efecto del modelo de gasto del efecto del ajuste. D incorpora actividad total. Sumarle todo el deporte volvería a contabilizarlo.

## Evidencia y límites

- [Mifflin y cols., 1990](https://pubmed.ncbi.nlm.nih.gov/2305711/), derivación con 498 adultos de 19 a 78 años. [Frankenfield y cols., 2005](https://pubmed.ncbi.nlm.nih.gov/15883556/), revisión sistemática de adultos. Apoyan conservar Mifflin como estimación con incertidumbre. [Roza y Shizgal, 1984](https://pubmed.ncbi.nlm.nih.gov/6741850/) y [Cunningham, 1991](https://ajcn.nutrition.org/article/S0002-9165%2823%2931936-1/fulltext) sustentan los contrastes de reposo.
- [National Academies, DRI 2023](https://www.ncbi.nlm.nih.gov/books/NBK591034/), regresiones de gasto total basadas en agua doblemente marcada. [Aplicación individual](https://www.ncbi.nlm.nih.gov/books/NBK591020/). Clasificar la actividad es incierto y requiere seguimiento. [Weyand y cols., 2010](https://pubmed.ncbi.nlm.nih.gov/21075938/), estudio de marcha, y [Fuller y cols., 2020](https://pubmed.ncbi.nlm.nih.gov/32897239/), revisión sistemática de dispositivos, justifican prudencia al convertir pasos a kcal.
- [Hall y cols., 2011](https://pubmed.ncbi.nlm.nih.gov/21872751/), modelo dinámico de cambio de peso, y [Helms y cols., 2023](https://pubmed.ncbi.nlm.nih.gov/37914977/), ensayo pequeño en personas entrenadas. No establecen un porcentaje ideal universal.
- [ACSM y otras organizaciones, 2016](https://pubmed.ncbi.nlm.nih.gov/26891166/), [ISSN, 2017](https://pubmed.ncbi.nlm.nih.gov/28642676/) y [Morton y cols., 2018](https://pubmed.ncbi.nlm.nih.gov/28698222/). Consensos deportivos y metaanálisis de fuerza en adultos sanos. Respaldan evaluar la carga y proteína en contexto. El [consenso del COI sobre REDs de 2023](https://bjsm.bmj.com/content/57/17/1073) aconseja atención específica en deportistas. El balance de la app no mide disponibilidad energética.

## Impacto sobre cuentas existentes

No recalcular períodos cerrados con otra fórmula. Antes de un cambio futuro, comparar en paralelo contra el plan vigente, conservar la prioridad manual, exponer el motivo de cualquier diferencia y permitir mantener el valor anterior si es compatible con la política de seguridad. Requerir aceptación explícita, versión y fecha de vigencia. La meta podría subir en una persona sin reloj o bajar cuando el deporte ya está incluido. Las mediciones y cuotas anteriores no deben cambiar. Exigir revisión profesional de la población, mensajes, magnitudes, salvaguardas y condiciones de abstención antes de activar otra metodología.
