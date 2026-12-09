# Evidencia de fotos y cámara · 8B.2A

| Entorno | Resultado |
| --- | --- |
| Web · Chromium y Playwright WebKit | Galería de comida y avatar conservaron la vista previa sin guardado. Chromium también capturó una imagen de una cámara virtual. [Resultados](web.json) |
| iOS · Xcode 26.6 e iPhone 17 Pro Simulator iOS 26.5 | La galería del sistema abrió con acceso a los elementos elegidos. Cancelar dejó el borrador disponible. Seleccionar una imagen sintética produjo una vista previa y la estimación simulada de 320 kcal. Dos pulsaciones de guardar dejaron una comida y un JPEG privado legible por el dueño. La cámara fotográfica no está disponible en ese simulador y la app conservó la alternativa de galería. [Captura](ios-comida-revision.png) |
| Android · Pixel 8 virtual con Android 16 | La galería nativa seleccionó la foto y conservó el borrador al cancelar. La estimación simulada produjo 320 kcal. La doble confirmación dejó una comida con JPEG privado y volvió a aparecer al relanzar. El WebView leyó un EAN-13 desde la cámara virtual y mostró la ficha sintética. |
| Supabase local · Auth, Storage y RLS reales | Dos cuentas sintéticas escribieron y recuperaron sus propios archivos. Las operaciones cruzadas no afectaron los objetos originales. Un reintento después de una respuesta de subida perdida confirmó el archivo original por coincidencia de bytes. Este ensayo simuló el puente HTTP de Capacitor. [Resultados](storage-local.json) |

Los recorridos de estimación usaron el gateway sintético y su categoría de cuota de imagen. Las pruebas de dispositivos físicos siguen pendientes. [Guía de implementación](../../mobile-media-8b2a.md)
