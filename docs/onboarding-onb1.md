# ONB.1 · Alta personalizada y acceso gratuito

## Base y alcance

La rama `codex/onb1-registration` parte de #172, `8215578bb1ce5d3f7391e80ca67338e7675db51f`. El main de la auditoría era `b6d11ab825608547fce7660b6c4cde1a02e3014d`. La pila de IA contiene el motor IA.2B, el contexto histórico, la memoria y las mejoras de confiabilidad. Partir de main habría dejado afuera esos contratos. Las ramas comerciales y el empaquetado específico de iOS siguen independientes. Revisar la integración conjunta cuando se unifiquen las bases. El Draft apunta a la rama de #172 y está excluido de Vercel en `vercel.json`.

Se revisaron el prototipo local CALORI-Onboarding-v2 y la grabación completa como referencias. Se conserva la composición de cámara, preguntas breves, avance y acción inferior. El logo, la comida y la iconografía son recursos de CALORI y sus dependencias. La demostración de escaneo es ilustrativa. No usa la cámara ni un modelo. No se incorporan marcas, reseñas, promesas de resultados, solicitudes de seguimiento ni ofertas de prueba de terceros.

## Revisión desde Windows

Con Node 24 y npm 11, en el worktree de esta rama, ejecutar `npm.cmd ci` sólo si faltan las dependencias. Después ejecutar `npm.cmd run onb:lab`. Abrir [el laboratorio en la máquina local](http://127.0.0.1:5188/onb-lab.html). Para terminar, usar Ctrl+C en la consola. Usar siempre datos ficticios.

- El selector superior cambia el ancho entre 320, 390, 820 px y el espacio disponible. También permite cambiar idioma, tema, abrir los planes directamente y borrar el borrador. [Vista sin marco](http://127.0.0.1:5188/onb-lab.html?preview=1) y [planes en inglés oscuro](http://127.0.0.1:5188/onb-lab.html?preview=1&plans=1&lang=en&theme=dark).
- Probá el acceso de Alex desde la bienvenida. Reiniciá y elegí bajar o ganar peso. Probá volver, recargar, cambiar de unidades, modificar el objetivo desde el resumen y marcar que no entrenás. Comprobá que desaparezcan pasos y datos incompatibles.
- Elegí si querés recordatorios, leé los documentos locales, aceptá y seguí con correo. Simulá la pérdida de conexión, reintentá y confirmá la cuenta. Compará los planes. Probá la X, Gratis, los dos éxitos simulados y la cancelación o fallo. Verificá el plan y el registro de ejemplo al llegar a Inicio.
- El servidor Vite separado deshabilita la carga de archivos de entorno y restringe las conexiones al mismo origen. El cuestionario, las reglas, el motor energético, el catálogo y la presentación de planes son compartidos. El correo, la sesión, la compra y el Inicio del laboratorio son ficticios. Tras confirmar, la cuenta de ejemplo dura hasta recargar. El lab no contiene un backend ni se incluye en el build público.

## Flujo en la aplicación

La landing y la opción de crear cuenta del login llevan a `/register`. En el contenedor nativo se usa la misma entrada al abrir sin sesión, conservando el procesamiento de enlaces y la recuperación. La Beta Android restringida conserva el acceso por invitación y el reenvío de confirmación. El login de una cuenta existente no aplica las respuestas de otro usuario. Un perfil antiguo con datos evita el formulario inicial aunque conserve la marca heredada de incompleto. La ruta corta anterior queda para perfiles antiguos sin configurar.

1. Bienvenida, objetivo, nombre o apodo y parámetro fisiológico, fecha de nacimiento, altura, peso actual y peso deseado cuando corresponde. Las reglas admiten arrastre, teclado y escritura. La representación imperial se deriva de centímetros y décimas de kg. Alternar la unidad conserva el valor original.
2. Actividad diaria, frecuencia, deportes si entrena, alimentación y extras opcionales, dificultades, ritmo y apoyo del Coach. Mantener peso o priorizar hábitos omite el peso deseado. Al cambiar el objetivo se borra la meta incompatible. Dejar de entrenar quita deportes pendientes.
3. Preparación durante la validación y el cálculo local, resumen editable, recordatorios opcionales y consentimiento. La fecha completa sirve para obtener la edad. Como decisión conservadora para revisión se admiten edades de 18 a 120 años. Antes del lanzamiento hace falta aprobar la política para menores y la comunicación de los límites.
4. Alta por correo y contraseña con el cliente Supabase de la aplicación. Se conserva el retorno configurado por plataforma, incluyendo PKCE cuando corresponda. Las rutas de recuperación siguen separadas. No se ofrecen proveedores de identidad sin configurar.
5. Una cuenta nueva tiene acceso Gratis antes de ver los planes. La comparación se presenta una vez y permite salir desde cualquier vista con la X o Continuar gratis. Se llega a Inicio con bienvenida y acceso al registro manual, sin tarjeta, plazo, alta de suscripción ni segundo ofrecimiento. Los precios y las cuotas provienen del catálogo. En la aplicación se puede examinar el detalle de Pro y Ultra. Sólo el laboratorio permite simular una operación. Cancelación y error conservan Gratis.

## Cálculos y preferencias

`onbDraft.summarize` llama a `calculateDailyExpenditure` y `calculateDailyCalorieTarget`. El primer cálculo parte de la referencia en reposo. Los pasos y entrenamientos registrados cambian el gasto. El selector cotidiano de cuatro opciones se conserva como preferencia y se traduce al modelo actual Sedentario, Moderado o Activo. Las dos opciones superiores se traducen a Activo. No se aplican multiplicadores nuevos. La meta de peso se integra con el historial IA.2B. La curva ilustra la dirección entre medición y objetivo, sin duración, pronóstico ni fecha. El ritmo configura la organización, sin ajustar energía. No se generan metas de macros sin una configuración válida.

Las preferencias se muestran en el perfil, separadas de la memoria premium. El Coach prioriza localmente las sugerencias iniciales ya disponibles según el apoyo elegido. Conserva las alertas de calidad, sin enviar respuestas ni mensajes automáticamente. Los recordatorios registran interés voluntario. No se pide permiso al sistema ni se asegura entrega. Sin activación de memoria, comunicaciones comerciales ni llamadas de IA durante el alta.

## Borrador y transferencia

- IndexedDB contiene un único borrador por origen y dispositivo, con UUID aleatorio, caducidad fija de 48 horas, cifrado AES-GCM y clave Web Crypto no extraíble. La clave y el contenido cifrado conviven en el origen. Esto evita guardar respuestas en claro, pero un script del mismo origen o una persona con el navegador desbloqueado podría recuperar el borrador. Usar el reinicio explícito en dispositivos compartidos. El vencimiento se comprueba al usar el almacenamiento y durante el recorrido. No hay servicio que borre archivos con la aplicación cerrada.
- Al solicitar el alta se sella el borrador antes de que Auth pueda emitir la sesión. Sólo el identificador aleatorio se envía como metadato de alta. No viajan respuestas por la URL ni se persisten credenciales en el borrador. Tras confirmar en otro dispositivo, abrir o iniciar sesión en el original antes del vencimiento conserva las respuestas. Si el dispositivo no tiene el borrador válido, la cuenta pendiente puede completar los datos de nuevo.
- [Propuesta SQL](../supabase/proposals/onb1_registration.sql) independiente para PostgreSQL descartable. Requiere el esquema de perfiles, Coach y objetivos IA.2B. El orden ejecutable está en [la regresión PostgreSQL](../tests/onb1-registration.test.mjs). El trigger de alta debe existir **antes** de crear la cuenta de ensayo. No se reconstruyen vínculos a partir de metadatos editables de cuentas anteriores.
- El trigger vincula una única vez el UUID al propietario en una tabla privada con RLS. La RPC `calori_onboarding_v1` restringida a authenticated deriva el titular de `auth.uid()`, comprueba la protección de borrado si está instalada, bloquea el registro y valida la lista cerrada de campos, edades, medidas, relaciones y consentimiento. Una cuenta sin vínculo se considera anterior. Un perfil previo modificado, con registros u objetivos se conserva.
- `read` devuelve estado propio. `complete` confirma una vez perfil, meta y preferencias, omitiendo la fecha completa. Los reintentos leen el resultado ya confirmado. La app contrasta la sesión antes y después de cada operación, descarta el borrador confirmado y vuelve a leer el perfil. `dismiss` registra la salida de planes. Un recibo local ligado al UUID permite entrar inmediatamente y reintentar la confirmación pendiente al volver. No concede derechos. Si se cierra sin conexión y se cambia de dispositivo antes de sincronizar, la presentación podría reaparecer. Al eliminar el usuario se elimina el vínculo por cascada.
- Un fallo al guardar conserva la posibilidad de reintentar. La falta de la propuesta SQL impide completar altas ONB.1 reales. Mantener la rama fuera de despliegues. No se han aplicado migraciones remotas.

## Reproducción de controles

```powershell
npm.cmd run lint
npm.cmd run build
node node_modules/typescript/bin/tsc --noEmit -p api/ai/tsconfig.json
node --test tests/onb*.test.mjs tests/public-entry.test.mjs tests/coach-store-sync.test.mjs
```

Para la prueba SQL usar PostgreSQL 17 local con `initdb` y `pg_ctl`. Puede indicarse el directorio bin en `COACH_TEST_POSTGRES_BIN`. Comprobar que no figure como omitida. La prueba crea su propio clúster descartable y simula Auth. No admite URL de base remota.

En una segunda consola, con el laboratorio levantado y Chrome disponible, ejecutar el siguiente ensayo de navegador. Playwright se instala de forma aislada sólo si no existe. El destino de las imágenes debe quedar fuera de Git.

```powershell
$pw = "$env:LOCALAPPDATA\Calori\onb1-browser"
if (!(Test-Path "$pw\node_modules\playwright-core")) {
  npm.cmd install --prefix $pw --no-save --ignore-scripts --no-audit --no-fund playwright-core@1.57.0
}
$env:ONB_PLAYWRIGHT = "$pw\node_modules\playwright-core"
$env:ONB_EVIDENCE = "$HOME\Documents\ChatGPT\CALORI\ONB1-evidence"
node scripts/onb-browser.mjs
Start-Process "$env:ONB_EVIDENCE\index.html"
```

Se usa un contexto de navegador efímero por recorrido y se bloquean solicitudes externas. La prueba de teclado establece la altura visual que comunica MobileEntry en 430 px y mide la posición del botón. Las capturas de preparación usan una pausa del reloj del navegador para fotografiar la transición, sin demoras de producto. Revisar en el PR los resultados del SHA y los jobs de Android, iOS, distribución y esquema local.

En Windows el enlace de dependencias para el ensayo Android descartable usa una unión de directorio. Evita necesitar el privilegio para enlaces simbólicos. Los controles del manifiesto y del entorno siguen siendo los mismos. Ejecutar PostgreSQL por separado si la carga local de compilaciones y navegador agota el límite de tiempo.

## Antes de autorizar una versión

Aprobar la política de edad, el tratamiento de datos y el criterio nutricional para valores extremos del motor existente. Validar el esquema y las altas con Auth, correo y RLS alojados sólo tras autorización. Probar el retorno en la app firmada, teclado y áreas seguras reales, TalkBack y VoiceOver en dispositivos físicos. Validar Apple y Google con proveedores, identificadores y retornos autorizados. Faltan la infraestructura de notificaciones y la habilitación comercial independiente por plataforma, incluyendo compras, restauración y derechos verificados. Sin cambios de planes, cuotas ni ventas.
