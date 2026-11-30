# Apertura de Año con una compilación optimizada

La comparación utiliza la segunda iteración (`7f966511`), la tercera (`62a3dd27`) y el candidato de este PR. Se construyó cada versión con Vite en modo producción, con minificación y React de producción. Los tres paquetes se sirvieron como archivos estáticos locales. Se mantuvieron la aplicación y su CSS reales con los mismos datos sintéticos y con las solicitudes externas bloqueadas.

## Qué trabajo se repite

Antes de esta iteración, cada render de `Heatmap` llamaba a `buildHistoryPeriods`. El generador construye las semanas, doce meses y dos años de fechas a partir del día local. Seleccionar otro día o pasar de Semana a Año repetía ese trabajo aunque el día local siguiera siendo el mismo.

Una memoización en el componente reutiliza los intervalos hasta que cambia la fecha de hoy. Los balances, la cobertura y los pesos por fecha siguen leyendo los registros actuales. La prueba de cambio de año conserva Inicio montado, adelanta el reloj del 31 de diciembre al 1 de enero, recupera el foco y comprueba los 31 días de enero, el balance del primer día y la condición futura de los treinta restantes.

## Método

- Chrome y WebKit de escritorio con ventana de 375 × 812, tacto emulado, Oscuro, texto al 100 % y movimiento normal. Misma zona horaria, 13 de noviembre de 2026, perfil y escenario abundante. Se comprobaron los doce nombres accesibles de mes, incluidos sus recuentos y promedios, y cero solicitudes externas, escrituras o llamadas de IA.
- Se calentó cada versión con una vuelta completa. Después se recorrieron seis vueltas por versión y motor, alternando el orden para que cada versión ocupara dos veces cada posición. Se esperó el fin de la transición entre acciones.
- El cronómetro toma el evento `click` de un toque y termina en el primer callback de animación que encuentra el contenido solicitado y mide su geometría. Mide el tiempo hasta disponer de la nueva vista en el navegador. La pantalla física, el arranque en frío y las redes remotas quedan fuera de esta medición.

## Resultados

Mediana en milisegundos de seis vueltas por celda. En total se midieron 216 acciones después del calentamiento. [Muestras de Chrome 158](rendimiento-chrome.json) · [Muestras de WebKit 26](rendimiento-webkit.json)

| Acción | Chrome 2E.2 | Chrome 2E.3 | Chrome 2E.4 | WebKit 2E.2 | WebKit 2E.3 | WebKit 2E.4 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Seleccionar fecha | 94,7 | 92 | 55,6 | 242 | 205 | 192,5 |
| Abrir Semana | 108,2 | 86,1 | 64,8 | 203,5 | 323 | 123 |
| **Abrir Año** | **143,9** | **131** | **114,7** | **295** | **390** | **182** |
| **Abrir octubre desde Año** | **161** | **157,6** | **143,7** | **347,5** | **379** | **353,5** |
| Mes anterior | 162,7 | 177,1 | 141,6 | 366,5 | 498 | 356 |
| Volver a Hoy | 152,7 | 156 | 113,5 | 299,5 | 372,5 | 274 |

En Chrome, la diferencia entre segunda y tercera iteración observada en desarrollo cambió de sentido en estos paquetes optimizados. WebKit sí registró una apertura de Año más lenta en 2E.3. En ambos motores, 2E.4 mostró una mediana inferior a 2E.3 al entrar y salir de Año. El recorrido anual de WebKit sigue por encima de los 180 ms en este equipo y abrir octubre supera los 350 ms.

La memoización elimina una reconstrucción redundante comprobable al inspeccionar el código. La diferencia entre las tres versiones incluye también el trabajo de estilo y composición del motor. Seis muestras en un equipo compartido tienen dispersión. Por ejemplo, abrir Año en Chrome 2E.4 osciló entre 92,9 y 180,9 ms. La validación pendiente en Safari de iPhone debe incluir consultas repetidas sobre un año con varios meses de actividad.

## Reproducción

Con las dependencias del repositorio y los navegadores de Playwright instalados, ejecutar desde la raíz del proyecto. La opción `--build-qa` deja los paquetes en el caché de QA hermano del repositorio. El runner abre tres orígenes de loopback en puertos disponibles y los cierra al terminar. `PLAYWRIGHT_BROWSERS_PATH` puede indicar la instalación local de WebKit.

```sh
node scripts/home-mobile/serve-qa.mjs --history-data --glass-home-2e-v3=second --build-qa
node scripts/home-mobile/serve-qa.mjs --history-data --glass-home-2e-v4=before --build-qa
node scripts/home-mobile/serve-qa.mjs --history-data --glass-home-2e-v4=after --build-qa
node scripts/fitness-global/liquid-glass-home-2e-v4-performance.mjs --results=../optica-chrome.json
node scripts/fitness-global/liquid-glass-home-2e-v4-performance.mjs --webkit --results=../optica-webkit.json
```
