# Inicio 2E.4 · Materiales de Claro y Oscuro

La referencia es la tercera iteración del PR #110, `62a3dd27587b8f1da63751e7adf00a9f717d91cf`. El refinamiento conserva el calendario de balances, el mapa anual y la composición de Inicio. La comparación emplea la misma cuenta sintética en ambas versiones. [Comparativas y videos](visual.md) · [Accesibilidad y navegadores](navegador.md) · [Rendimiento con la compilación optimizada](rendimiento.md)

## Diagnóstico

| Zona | Qué se observó en el candidato revisado | Decisión |
| --- | --- | --- |
| Semana / Mes / Año y anterior / Hoy / siguiente | Las dos cápsulas superponían una elipse blanca al 22 % de 16 px de alto y una segunda iluminación al 5,5 % hasta la mitad de la superficie. El brillo ancho seguía visible sobre el carril aun sin contenido debajo. | En Oscuro ambas usan un único reflejo de 4 px. La franja de luz queda junto al borde superior y la sombra de contacto define el inferior. |
| Navegación móvil y lateral | Los dos indicadores utilizaban el mismo naranja con luminosidad HSL de 34,5 % a 28,5 %. En el lateral su extremo oscuro contrastaba mucho con el naranja claro del selector y de Agregar comida. | El intervalo pasa a 36–33,5 %. La tinta clara sigue siendo legible al quedar sobre el carril durante el arrastre. El indicador de escala emplea un naranja más luminoso con tinta oscura. |
| Mes seleccionado de Año | El 25 % de naranja se mezclaba con una **superficie opaca** y producía un marrón RGB(83, 63, 44). El mapa diario quedaba sobre un fondo distinto al de los otros meses. | Un tinte naranja al 6 % sobre fondo transparente deja pasar la lámina común. El borde naranja sostiene la selección y la franja conserva los signos, intensidades y marcas parciales. |
| Balance, Hábitos, Registros y detalle | Un mismo borde de regla continua delimitaba tanto paneles de contenido como controles. La sombra ancha aportaba poca separación sobre el fondo oscuro. | Las placas usan un borde más cercano a su superficie, con una sombra de contacto corta. El detalle conserva el tinte semántico y el calendario superior continúa visualmente en la placa de balance. |
| Hojas de entrada, confirmaciones y recibos | Algunas superficies de primer plano reutilizaban el mismo color de página que el fondo de Inicio. El reflejo superior se repetía en cabeceras, campos y botones. | La página de la hoja, sus controles y su cabecera usan tres niveles opacos de mayor luminosidad. El reflejo compartido es más tenue. Se conserva la diferenciación semántica de éxito y eliminación. |

## Cómo aplicar el material

| Capa | Claro | Oscuro |
| --- | --- | --- |
| Página y contenido | La página cálida, el tablero y la superficie clara usan la paleta Fitness Moderno. | La página parte de `#101515` y el contenido de `#1a211f`. Los valores energéticos y las listas descansan sobre una base estable. |
| Borde de placa | `--home-plate-edge` resuelve a la regla original. | Mezcla el 62 % de la regla con la superficie. El borde de los campos y el anillo de foco conservan sus tokens de control. |
| Elevación | Se conserva la combinación original de borde, sombra de contacto y sombra ambiental. | `--glass-nav-contact` define la sombra corta de unión. `--glass-nav-shadow` define la sombra de elevación, con 6 px de desplazamiento, 16 px de desenfoque y expansión de −4 px. En las hojas, la página usa `#202725`, los controles `#29312e` y la cabecera `#303834`. |
| Controles | Se mantiene el reflejo original del carril y el indicador naranja claro. | `--glass-nav-glint` se reserva para un filo interior. `--glass-nav-reflection` ilumina suavemente el material. `--ah-track-light` concentra esa luz y `--ah-selection-tint` define el segmento activo. Los separadores de «Hoy» toman el borde óptico del carril. |
| Selección y datos | La fecha consultada conserva el contorno naranja, además del signo y el color del balance. | La selección de fechas mantiene el centro verde, rojo o neutro. El naranja de navegación usa tinta clara, y el de las acciones principales y el selector de escala usa tinta oscura. |

Los tokens compartidos viven en `NavigationGlass.css`. Los niveles de Inicio y de sus portales viven en `FitnessHome.css`. `FitnessDaily.css` y `WeeklyDateNav.css` consumen el borde de placa. `ActivityHistory.css` resuelve el acabado del selector, «Hoy» y la selección anual.

Reservá el desenfoque de fondo para una navegación superpuesta a contenido desplazable. La cápsula inferior conserva 10 px y el lateral 12 px. El selector de escala y «Hoy» consiguen volumen con luz de borde y sombra estáticas. Con contraste elevado o transparencia reducida, los carriles utilizan el fondo sólido previsto. Los datos deben seguir leyéndose por signo, posición o texto además del color. [Materiales, HIG de Apple](https://developer.apple.com/design/human-interface-guidelines/materials) · [Modo oscuro y superficies elevadas, HIG de Apple](https://developer.apple.com/design/human-interface-guidelines/dark-mode)

La navegación móvil mantiene su capa fija. En cada día del calendario, el pigmento se dibuja bajo el contorno y ambos debajo del texto. La ventana de movimiento del calendario conserva su recorte con margen de 6 px. Los diálogos conservan su contenedor desplazable y sus capas de foco. Estas decisiones permiten comparar las sombras sin cambiar el comportamiento del scroll ni el orden interactivo.

## Revisión de diseño

La comparación A/B/C en móvil y escritorio favoreció la base neutra de A y la separación por niveles de C. En B, el tinte cálido también aparecía en los carriles en reposo y competía con el estado activo. En las capturas finales, la mejora más visible es septiembre en Año: se puede seguir la secuencia de marcas hasta octubre sin el salto de fondo marrón. En el formulario, la nueva luminosidad distingue la hoja del fondo y conserva el anillo del campo enfocado. La navegación principal tiene un cambio más discreto. Se prefirió el ámbar con etiqueta clara porque el indicador también puede pasar entre dos destinos durante un arrastre. [Exploración y comparación en la app](visual.md)

Abrir Año reconstruía los períodos de dos años incluso al consultar otro día de la misma sesión. Ahora se reutilizan mientras la fecha local de hoy siga siendo la misma. Los saldos, los promedios y las marcas diarias siguen leyendo los registros actuales. Una prueba mantiene el historial abierto al pasar de diciembre a enero. [Mediciones optimizadas y límites del método](rendimiento.md)

En la prueba de toques rápidos de Agua y Pasos se sincronizó el reloj simulado con el temporizador. El caso comprueba que a los 399 ms todavía no se escribió y que a los 400 ms se guardaron juntos los 1.500 ml y 3.000 pasos. Antes, el tiempo real consumido por el equipo entre ambos pasos podía adelantar la escritura dentro de la simulación.

## Recorrido de revisión

1. En **Inicio** y con tema **Oscuro**, recorré el calendario superior, Balance, Hábitos y Registros. Abrí **Agregar comida**, escribí en el formulario y cancelá para revisar la confirmación.
2. Abrí **Tu actividad → Mes**. Compará déficit y superávit con un día seleccionado. Pulsá **Semana** y **Hoy** para observar el reflejo del carril y el movimiento de la selección. En las capturas, septiembre tiene treinta días con comidas.
3. En **Año**, compará el fondo del mes consultado con el de su vecino. Abrí un mes con actividad y volvé a Año. En móvil, desplazá el contenido por detrás de la navegación y repetí con texto ampliado.
4. Volvé a **Claro** y compará la misma fecha. Para revisar otras pantallas basta cambiar de pestaña y observar el indicador de navegación. En Safari de iPhone conviene repetir el recorrido con las barras del navegador visibles, con Movimiento reducido y con VoiceOver.
