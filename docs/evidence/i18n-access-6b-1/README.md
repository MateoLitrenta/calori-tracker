# Acceso y onboarding bilingües · Etapa 6B.1

## Capturas

- [Registro en inglés, escritorio Oscuro](01-registro-ingles-escritorio.jpg)
- [Onboarding en inglés a 320 px](02-onboarding-ingles-320.jpg)
- [Selector de idioma en Perfil, móvil Claro](03-idioma-en-perfil-movil.jpg)

Las capturas reflejan el alcance de 6B.1. El selector, Apariencia y la navegación responden al idioma elegido. Otros textos de Perfil se traducirán en el bloque siguiente.

## Método

Las pruebas cargan la compilación de Vite en un servidor local. Cada caso usa un contexto nuevo de navegador, una cuenta y registros sintéticos. El navegador intercepta las solicitudes de autenticación, perfil y registros. El servicio simulado devuelve también credenciales incorrectas, un enlace vencido y un fallo temporal al guardar el onboarding. Todos los cambios quedan dentro de la prueba.

Los enlaces de recuperación del laboratorio reproducen la respuesta de autenticación y validan la solicitud de cambio de contraseña. La entrega de correo y la aceptación de destinos de redirección dependen de la configuración del proveedor y quedan fuera de este ensayo.

## Resultados

Chrome y WebKit completaron cuatro casos cada uno, con español e inglés, Claro y Oscuro y anchos de 320, 390 y 1440 px.

- **Acceso.** El registro mostró el aviso de confirmación. El formulario señaló un email inválido antes de consultar el servicio. El mensaje por credenciales incorrectas usó el idioma elegido y el inicio de sesión válido abrió el onboarding.
- **Recuperación.** La solicitud mostró el aviso genérico de envío. El enlace vencido y el acceso directo con sesión abierta mostraron la pantalla de enlace inválido. Un retorno válido abrió el formulario y retiró los datos del enlace de la URL. La confirmación desigual dejó la clave intacta. Una corrección produjo una sola actualización sintética y permitió continuar a Calori.
- **Onboarding.** Los cuatro pasos funcionaron en ambos idiomas. El cambio automático de idioma conservó los campos en edición y el valor interno `Femenino`. El fallo de guardado permitió reintentar con los mismos decimales y completar el perfil.
- **Navegación y Perfil.** Cambiar el idioma desde Perfil conservó el tema, la sesión y un borrador en edición. La navegación cambió de idioma y abrió las cuatro vistas. Al recargar, la cuenta siguió completa y el registro histórico conservó su nombre. El cierre de sesión volvió a la landing con el idioma elegido.
- **Dos pestañas.** Chrome y WebKit aplicaron la preferencia en la segunda pestaña del mismo origen sin recargar. El onboarding conservó el borrador y el foco. La landing conservó su ancla con un desplazamiento de hasta 4 px.
