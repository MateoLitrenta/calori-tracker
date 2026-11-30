# Verificación de «Tu actividad» y de la navegación compartida

La referencia es `62a3dd27587b8f1da63751e7adf00a9f717d91cf`. Se comparó con la aplicación candidata mediante el mismo perfil sintético y el reloj de Buenos Aires del 13 de noviembre de 2026. En ambas se bloquearon los destinos externos.

## Qué se comprueba

- El recorrido de Historial cruza siete anchos (320, 375, 390, 430, 768, 1024 y 1440 px), dos temas, tres escalas y texto al 100 y al 200 %. Se mide desborde de página, texto recortado, separación del signo, blancos de 44 × 44 px y acceso al último control por encima de la navegación.
- Se recorren fechas por teclado y toque sintético. Se prueban el foco, el regreso a Hoy a 320 px, los doce meses, límites entre semana, mes y año, el 29 de febrero y una fecha local distinta de UTC. El modo de movimiento reducido interrumpe la animación en curso. El registro editable cambia al activar **Ver y editar**.
- Para medir contraste se toma el color computado del primer plano y se muestrea una captura del fondo con la tinta retirada. La muestra incluye los reflejos, tintes y filtros aplicados por el motor. Se miden también las celdas con −1.360 y +1.240 kcal seleccionadas y en reposo. En Año se cotejan las 30 marcas de septiembre y las 30 de noviembre con sus días en Mes.
- En Claro, se compara la huella de Inicio completa (contenido, dimensiones, estilos de texto y pintura). En Oscuro se comparan contenido, dimensiones, radios, padding y tipografía. El material se verifica por separado en las dos apariencias.

## Resultados del candidato

| Motor | Configuraciones | Muestras de contraste en Historial | Mínimo texto / iconos | Mínimo texto del saldo seleccionado | Espacio inferior mínimo en móvil |
| --- | ---: | ---: | --- | ---: | ---: |
| Chrome 158.0.8127.37 | 84/84 | 566 | 5,56:1 / 5,91:1 | 5,62:1 | 12 px |
| WebKit 26.0 | 84/84 | 554 | 5,62:1 / 5,91:1 | 5,62:1 | 11 px |

En los 168 casos se conservaron las áreas táctiles y el contenido quedó dentro del ancho de página. Los signos de las cifras completas caben en sus controles. Con la fecha seleccionada, entre el 99,7 y el 100 % del interior muestreado mantuvo el verde o rojo correspondiente. El contorno naranja ocupó entre el 11,3 y el 13,2 % de toda la celda. La medición usa la captura renderizada y descarta la tinta de números e iconos. En ambos motores «Hoy» desplazó 28 px el calendario a 320 px para revelar el domingo. El scroll vertical varió 0 px y el botón conservó el foco.

### Dos secuencias de WebKit a 320 px

En el primer intento, la comparación con el resultado de 2E.3 encontró una altura de 60 frente a 48 px para las acciones de alta. Se aislaron dos recorridos en la referencia inmutable y en el candidato. Con carga directa a 320 px, los botones **Agregar comida** y **Agregar ejercicio** miden 139 × 60 px en ambas versiones y ambos temas. Al partir de 375 px con el encabezado y las fuentes ya montados y reducir a 320, miden 139 × 48 px en las dos versiones. Fuente, padding y blancos táctiles también coincidieron. Se conservó el control estricto del layout y se agregó el caso de carga directa. La matriz final de WebKit aprobó las 84 configuraciones. Al llegar a 1440 px en cada tema se observó el aviso heredado `ResizeObserver loop completed with undelivered notifications.`; los controles posteriores de foco, geometría y navegación aprobaron.

## Navegación, preferencias y composición

En cada motor se recorrieron Inicio, Coach, Datos y Perfil a 375 × 812 y 1440 × 900 px, en Claro y Oscuro, sobre los dos commits. Los 16 estados por versión conservaron el nombre y el orden de los cuatro destinos, el indicador de la pestaña activa, el área que recibe el toque y los blancos mínimos. El foco de teclado tuvo un contorno de al menos 2 px. En cada pantalla, las dimensiones y la tipografía de la superficie principal coincidieron con la referencia. En Claro también coincidieron las pinturas computadas de los controles de período, el mes seleccionado, la navegación, el balance y el detalle.

| Motor | Muestras de navegación por versión | Texto de navegación en Oscuro, antes → después | Iconos de navegación en Oscuro, antes → después |
| --- | ---: | ---: | ---: |
| Chrome | 128 | 5,49:1 → 4,89:1 | 5,32:1 → 4,83:1 |
| WebKit | 128 | 5,53:1 → 4,89:1 | 5,32:1 → 4,80:1 |

El aumento de luminosidad del indicador ámbar reduce el contraste de su tinta clara. El menor resultado sigue superando el umbral de 4,5:1 para texto pequeño y el de 3:1 para iconos. Se comprobó la diferencia de material entre reposo y presión en **Hoy**, junto con la inhabilitación del avance al año futuro. El icono y el texto continuaron legibles sobre la cápsula al navegar entre secciones.

Con **contraste elevado**, ambos motores pasaron la navegación y el selector a superficies sólidas, sin gradiente ni filtro de fondo. En Chrome se verificó además `prefers-reduced-transparency: reduce` directamente mediante el protocolo del navegador. Playwright no ofrece ese ajuste para WebKit; la preferencia de macOS/iOS queda para la revisión en Safari. El mismo bloque de CSS atiende ambas preferencias.

En cada tema y ancho se recorrieron diez posiciones del scroll real de Inicio. Las superficies de navegación conservaron su posición con variación inferior a 1 px, su opacidad y el hit-test del destino activo. Con **Hoy** centrado, el selector y la cápsula conservaron al menos 16 px frente a los ancestros con recorte oculto o explícito. La sombra del control necesita aproximadamente 6 px. Las pruebas verifican el espacio de pintura y la posición en los callbacks del motor. Las [grabaciones y capturas comparativas](visual.md) permiten inspeccionar la continuidad entre esos estados.

En Oscuro, el mayor intervalo entre callbacks durante los saltos programados de scroll a 375 y 1440 px fue, respectivamente, 18 y 27 ms en Chrome (17 y 39 ms en la referencia), y 63 y 236 ms en WebKit (117 y 313 ms en la referencia). Se trata de un recorrido por posiciones muy separadas en el servidor de desarrollo. Las barras dinámicas de Safari, gestos con inercia, reflejos perceptibles y cadencia del compositor en un teléfono físico siguen pendientes. El tiempo de apertura de Año en la compilación optimizada se mide por separado. [Comparativa de rendimiento](rendimiento.md)

## Reproducción

Se usa un servidor para cada árbol. La bandera `--liquid-glass` monta el propietario de conversación sintético necesario para visitar Coach. Las acciones de la prueba se limitan a la navegación.

```sh
node scripts/home-mobile/serve-qa.mjs --history-data --liquid-glass --glass-home-2e-v4=before --port=5193
node scripts/home-mobile/serve-qa.mjs --history-data --liquid-glass --glass-home-2e-v4=after --port=5194
```

El runner puede producir la referencia desde el commit archivado. Para WebKit, añadir `--webkit` y apuntar `PLAYWRIGHT_BROWSERS_PATH` al navegador instalado. Usar rutas de salida distintas para cada motor.

```sh
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=fourth --before --section=matriz --results=../referencia.json
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=fourth --section=matriz --reference=../referencia.json --results=../candidato.json
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=fourth --webkit --before --section=geometria320 --results=../frio-referencia.json
node scripts/fitness-global/liquid-glass-home-2e.mjs --iteration=fourth --webkit --section=geometria320 --reference=../frio-referencia.json
node scripts/fitness-global/liquid-glass-home-2e-v4-materials.mjs --before --results=../materiales-referencia.json
node scripts/fitness-global/liquid-glass-home-2e-v4-materials.mjs --reference=../materiales-referencia.json --results=../materiales-candidato.json
```
