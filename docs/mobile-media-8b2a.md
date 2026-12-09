# Fotos y cámara móvil · Etapa 8B.2A

Esta entrega parte del merge de 8B.1 en `d5206e810b6ee63810263c31dcb7560a7bf7b364`. Los paquetes nativos construidos en CI y macOS corresponden a Calori Lab.

## Comportamiento por entorno

| Flujo | Web | Calori Lab iOS y Android |
| --- | --- | --- |
| Foto de comida | Mantiene el visor web y el selector de archivos. | Usa el selector de fotos y la cámara del sistema desde las acciones existentes. La imagen vuelve al mismo borrador. |
| Foto en Coach | Mantiene el menú, el visor y el adjunto actuales. | Cámara y galería pasan por el mismo puente de fotos. El adjunto se envía al confirmar el mensaje y la propuesta de registro conserva su revisión. |
| Avatar | Mantiene el selector de archivos y la vista previa. | La galería vuelve al paso de vista previa y guardado explícito de Perfil. |
| Lectura de fotos privadas | Mantiene las URLs firmadas del cliente web existente. | Descarga autenticada de los dos buckets existentes. La UI mantiene el recurso temporal en memoria y lo revoca al cambiar de foto o desmontarse. |
| Código de barras | ZXing y campo manual. | Conserva ZXing sobre la cámara del WebView y el campo manual. La cámara de fotos usa un control nativo separado. |

Los canales beta y producción permanecen sin habilitar. El código comparte la configuración validada por canal de 8B.1. Los destinos, firma y distribución correspondientes se comprueban cuando se habiliten esos canales. [Guía de distribución](mobile-distribution-8b1.md)

## Foto y registro

- La cámara y la galería de Android usan `@capacitor/camera` fijado en el lockfile. El permiso de cámara se solicita al elegir capturar. En iOS, un puente pequeño abre `PHPickerViewController` y recibe sólo la imagen elegida. En ambas plataformas, el selector devuelve un único archivo. Cancelar conserva el borrador. Los fallos muestran mensajes localizados y la salida del formulario invalida la respuesta pendiente.
- Se reutilizan la validación y el redimensionado existentes de comidas, Coach y avatares. La captura de la app se usa como borrador y el flujo no solicita guardarla en la galería. El sistema y el plugin pueden crear archivos temporales dentro de su caché. Calori conserva en memoria la imagen candidata y revoca las previsualizaciones al salir.
- Elegir una foto no consulta IA ni escribe una comida. El análisis por foto sigue usando el endpoint de IA y las cuotas que aplica el servidor por plan. El registro conserva la revisión, el ID de borrador, el RPC atómico y el reintento con verificación de los bytes si se perdió la respuesta de Storage.
- La autorización de esta etapa cubre el transporte cliente y las pruebas locales. Los buckets privados, sus rutas de propietario y sus políticas RLS se conservan. El cliente nativo limita las operaciones de medios al origen de Supabase configurado en el canal, verifica las rutas y usa la sesión del usuario. Esas verificaciones complementan las políticas de Supabase. [Control de acceso en Storage](https://supabase.com/docs/guides/storage/security/access-control)

## Validación

La prueba de laboratorio usa cuentas sintéticas y respuestas de IA simuladas. [Resultados por entorno y captura](evidence/mobile-8b2a/README.md). La lectura óptica sobre envases o fotografías reales, permisos y enfoque de la cámara física, continuidad al volver a la aplicación y selección de fotos de distintas bibliotecas quedan por confirmar en iPhone y Android físicos. El dictado y el micrófono corresponden a 8B.2B.
