# Inicio, Datos y Perfil bilingües · 6B.2

## Capturas de revisión

| Pantalla | Vista |
| --- | --- |
| Inicio | [Balance y actividad en inglés, escritorio oscuro](01-inicio-ingles-oscuro.jpg) |
| Alta de comida | [Formulario en inglés, móvil claro](02-comida-ingles-claro.jpg) |
| Datos | [Gráfico en inglés, móvil claro](datos-en-movil-claro.jpg) · [Gráfico en inglés, escritorio oscuro](datos-en-escritorio-oscuro.jpg) |
| Perfil | [Logros en español, móvil](perfil-espanol-logros-movil.jpg) · [Perfil en inglés, escritorio oscuro](perfil-ingles-escritorio-oscuro.jpg) |

## Laboratorio

Las pantallas cargaron el código de la aplicación en el laboratorio local de CALORI. Se usaron cuentas, registros, estimaciones y objetivos sintéticos. Los navegadores bloquearon solicitudes externas. La matriz combinó Chrome y WebKit, Claro y Oscuro y anchos de 320, 390 y 1440 px. El texto ampliado se comprobó al 200 % a 320 px.

- **Inicio y comidas.** En 24 combinaciones se creó, editó y eliminó una comida. Al cambiar el idioma desde una segunda pestaña, el formulario mantuvo la fecha, la descripción, el tipo y las calorías. «Lunch» guardó `Almuerzo`, y la edición a «Dinner» guardó `Cena` en el mismo registro. Las cifras del balance coincidieron después de normalizar los separadores visibles. En seis recorridos adicionales del calendario se comprobó la selección, el historial y la devolución del foco al cerrar con Escape.
- **Entrenamientos.** En Chrome de escritorio y WebKit móvil, «Running» guardó `Correr`. La distancia escrita como `5,25` se guardó como el número 5.25 y luego se editó como `6.5` en el mismo registro. La categoría «Gym» conservó el nombre libre introducido en el formulario. El resultado sintético y sus supuestos permanecieron intactos. Un fallo temporal mostró el aviso y la alternativa de ingreso manual en ambos idiomas.
- **Datos.** Doce combinaciones recorrieron Semana, Mes y Año y cambiaron de idioma con una selección activa. Los valores y las alturas de las barras coincidieron. En cuatro recorridos adicionales se cambió el idioma con el selector real de Perfil y se volvió a Datos. La cuenta recuperó el período y el detalle. La segunda cuenta abrió Semana sin la selección de la primera.
- **Perfil.** Doce combinaciones cubrieron datos personales, objetivo energético, cuenta y logros. En los recorridos interactivos, el formulario conservó los campos durante el cambio de idioma y guardó peso y altura como números. Se probaron dos cuentas, errores y reintentos, cancelación y confirmación, historial sintético y la respuesta de objetivos suspendidos.

Para reproducir el recorrido de comidas, iniciar el laboratorio con `node scripts/home-mobile/serve-qa.mjs --i18n-internal --port=4212` y ejecutar `node scripts/fitness-global/i18n-entry-flow.mjs` con `PLAYWRIGHT_MODULE` apuntando a la instalación de Playwright del laboratorio. La opción `--capture` genera únicamente las dos capturas de Inicio.

## Pendientes

Los objetivos siguen suspendidos en Preview. Los textos libres del estimador conservan el idioma devuelto por el servicio. El Coach bilingüe y las capturas comerciales de la landing corresponden a 6B.3. La entrega de correos reales de recuperación y sus destinos de retorno siguen pendientes.
