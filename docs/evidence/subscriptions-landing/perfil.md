# Mi suscripción

Perfil muestra el estado que confirma Calori con la sesión autenticada. El precio del comparador corresponde a suscripciones nuevas. Un cambio de período modifica la comparación y conserva el plan vigente, el acceso y las cuotas del usuario. El servidor autoriza de forma separada el checkout de prueba y el portal del titular.

| Captura | Estado revisado |
| --- | --- |
| [Perfil Pro en escritorio](perfil-pro-oscuro-es.png) | Cuenta sintética, proveedor Web, ES, tema oscuro |
| [Comparador anual en escritorio](comparador-anual-oscuro-es.png) | Las dos ofertas anuales y el plan vigente, ES, tema oscuro |
| [Pro anual en móvil](comparador-pro-anual-claro-en.png) | Ventas desactivadas, EN, tema claro, 390 px |
| [Ultra anual en móvil](comparador-ultra-anual-claro-en.png) | Ventas desactivadas, EN, tema claro, 390 px |
| [Vigencia y beneficios de Ultra App Store](perfil-ultra-claro-en.png) y [cuotas](perfil-ultra-cuotas-claro-en.png) | Capturas de la primera revisión con una cuenta sintética, EN, tema claro |

Chromium y WebKit verificaron los cuatro recorridos de checkout simulado, rechazo y abandono, actualización del estado sólo después de confirmación del servidor, el portal de la cuenta propia, el historial de Coach en Gratis y navegación por teclado al abrir y cerrar el comparador. La regresión también verifica que el estado de ventas desactivadas muestra los precios sin acciones de compra y que una oferta Paddle anterior o de otro mercado no activa el botón.

El ejecutor intercepta Paddle y Auth. La instalación y restauración real de Apple y Google sigue pendiente.

~~~sh
PLAYWRIGHT_MODULE=/ruta/local/playwright/index.mjs \
CALORI_COMMERCIAL_QA_ORIGIN=http://127.0.0.1:4336 \
CALORI_PADDLE_UI_EVIDENCE=/tmp/calori-precios-perfil \
node scripts/staging/check-paddle-ui.mjs
~~~
