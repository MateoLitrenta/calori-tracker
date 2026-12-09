# Calori · Preparación legal de la landing para Paddle Live

**Estado:** el PR #128 se integró en `main` como `16748c5c36d4f477dad7a466f957bd189f5ca9b1`. La revisión legal, la comprobación en Production y la presentación a Paddle se registran por separado. [PR #128](https://github.com/MateoLitrenta/calori-tracker/pull/128)

## Cambios incluidos en el PR

- Términos (`/terms`), Privacidad (`/privacy`), Reembolsos (`/refunds`), versiones `-en` y enlaces desde el footer.
- Datos del titular persona física: nombre legal declarado **Mateo Salvador Litrenta**; domicilio para notificaciones en Ciudad Autónoma de Buenos Aires; enlace «Contacto» abre `mateolitrenta@tay-kay.com`, cuyo funcionamiento confirmó el titular.
- Pro, Ultra, Gratis y precios coherentes con el catálogo informativo vigente (USD 4,99/9,99 mensual; USD 35,93/71,93 anual).
- Derechos del consumidor: `/arrepentimiento`, `/baja` y versiones inglesas, enlaces visibles al ingresar a la landing y en footer. No requieren registro ni login.
- Solicitud pública de eliminación de cuenta: `/delete-account`, `/delete-account-en`; enlace visible desde Perfil.
- Los textos explican que **enviar un correo es el paso necesario**: abrir un enlace `mailto:` no equivale a enviar o registrar la solicitud. Paddle gestiona los cobros web como revendedor/Merchant of Record.
- Se eliminó del PR la API experimental de reclamos, las migraciones propuestas, Turnstile y Resend, las pruebas de esa infraestructura y los formularios ocultos. El trabajo quedó preservado en la rama `lab/consumer-intake-experiment-from-pr128`; no se perdió.

## Checklist de revisión legal, operativa y de Paddle

- [x] Nombre y domicilio declarados, precios definidos, contacto público confirmado.
- [x] Páginas legales públicas en Preview y enlaces entre español e inglés.
- [x] Texto de «borrar registros» separado de «solicitar eliminación completa de cuenta».
- [ ] **Cotejar el nombre y domicilio legal con lo declarado en Paddle**, incluyendo la idoneidad de exhibir el domicilio elegido.
- [ ] **Revisión por asesor legal** con experiencia en consumo argentino, privacidad y productos de seguimiento de salud. Una redacción correcta no garantiza por sí sola el cumplimiento.
- [x] **Horario confirmado y expuesto en Preview:** lunes a viernes hábiles, 9:00–17:00, hora de Argentina. Área responsable «Atención al cliente de Calori». Contacto por correo mediante enlace «Contacto». Franja de 8 horas de acuerdo al art. 6 de la Disposición 954/2025.
- [ ] **Probar la atención efectiva** y un acuse de recibo con número de gestión dentro de las 24 horas siguientes a recibir cada solicitud de baja/arrepentimiento, incluso cuando llegue fuera del horario informado. El horario hábil no suspende ese plazo.
- [ ] **Probar íntegramente el proceso manual de arrepentimiento y baja** antes de habilitar pagos: envío desde cuentas externas, recepción, código de gestión en no más de 24 horas por el mismo medio, validación de identidad proporcionada y efectiva tramitación en Paddle. Comprobar que `mailto:` sea suficiente para el caso de Calori; si no, implementar formulario público sin obligación de registro.
- [ ] **Completar el circuito real de eliminación de cuenta** antes de presentar apps móviles: verificación del titular, revisión de suscripciones, Storage, Auth, datos asociados y limpieza local. El correo inicia la solicitud, no ejecuta el borrado.
- [ ] **Revisar bases legales, consentimientos, tratamientos y transferencias internacionales de datos sensibles** (nutrición, peso, actividad, Gemini), y retenciones concretas de Supabase, Vercel, Gemini y respaldos. No asumir que el descargo general resuelve estas obligaciones.
- [ ] Revisar fiscalidad del titular persona humana con profesional contable.
- [ ] Obtener respuesta explícita de Paddle sobre elegibilidad comercial del AI Coach frente a su AUP (consulta enviada el 8/12; acuse automático no es autorización).
- [ ] Pruebas QA posmerge de URLs `/terms`, `/privacy`, `/refunds`, `/arrepentimiento`, `/baja` y `/delete-account`, más inglés, en móvil/escritorio y con `https://caloritracker.app`.
- [ ] Reconfirmar planes y disponibilidad de compras antes de habilitar Checkout Live; cambiar textos «todavía no habilitado» cuando efectivamente corresponda.

## Procedimiento de soporte manual propuesto (sin nuevos servicios)

1. Atender `mateolitrenta@tay-kay.com` durante el horario de atención **real y públicamente anunciado**. Distinguir tipo «ARREPENTIMIENTO», «BAJA», «REEMBOLSO», «ELIMINACIÓN DE CUENTA» y «PRIVACIDAD».
2. Registrar cada solicitud en una planilla **privada, protegida y de acceso limitado**, sin datos médicos ni financieros completos: fecha/hora, correo del solicitante, tipo, referencia aportada, código correlativo, estado y resolución.
3. Responder por **el mismo correo dentro de las 24 horas** con número único, por ejemplo `CAL-20261208-0001`. Informar que se recibió y tramitará, no que ya se reembolsó o canceló. Una respuesta automática no es obligatoria; **la respuesta efectiva sí**.
4. Corroborar identidad de manera mínima y razonable, sin obligar a registrarse. Para pagos web, consultar Paddle por el canal de compradores; conservar el resultado y notificarlo.
5. Para privacidad/eliminación, usar un procedimiento técnico revisado; no eliminar solo por una dirección de email que cualquiera podría indicar. No confundir eliminación de cuenta con la baja de suscripción.
6. Ensayar con solicitudes sintéticas y conservar evidencias del envío y recepción. Si no se puede garantizar operación y plazo, **no habilitar pagos Live** hasta solucionarlo.

## Base normativa y fuentes oficiales

- Paddle domain review: https://www.paddle.com/help/start/account-verification/what-is-domain-verification
- Paddle políticas de compradores: https://www.paddle.com/legal/buyer-terms y https://www.paddle.com/legal/refund-policy
- Disposición 954/2025, arts. 1, 4, 5 y 6: https://www.argentina.gob.ar/normativa/nacional/norma-417152/texto
- Disposición 3/2026, verificación razonable de identidad: https://www.argentina.gob.ar/normativa/nacional/disposici%C3%B3n-3-2026-423007/texto
- Ley 25.326, datos de salud: https://www.argentina.gob.ar/normativa/nacional/ley-25326-64790/actualizacion
- Derechos ante AAIP: https://www.argentina.gob.ar/aaip/datospersonales/derechos

**Importante:** Este PR no concede autorización de Paddle ni pone en marcha las compras o el borrado irreversible. La revisión profesional y las pruebas operativas son pendientes explícitos.

## Horario declarado por el titular

El titular confirmó que puede atender consultas y reclamos **lunes a viernes hábiles, de 9:00 a 17:00 (hora de Argentina)**. Quedó indicado en el footer de la landing y en las páginas legales ES/EN, junto al área responsable y el canal de correo. No se implementó atención automática; antes de habilitar ventas es obligatorio ensayar el flujo manual de solicitudes y su código de gestión dentro de 24 horas.

## Prueba real del canal de soporte

- [x] Solicitud simulada de baja enviada al correo de soporte, identificada claramente como prueba y sin suscripción real (`CALORI-TEST-001`). El usuario confirmó que el mensaje llegó a `mateolitrenta@tay-kay.com`.
- [ ] Responder **desde el correo de soporte** al remitente de la prueba con un código de gestión (`CAL-20261209-0001`) y constancia de que no se realizó ningún cobro, cancelación ni reembolso; confirmar recepción de la respuesta en el buzón remitente.
- [ ] Probar el proceso manual de casos distintos (arrepentimiento, baja, eliminación de datos) y comprobar atención, registro privado y plazos. No considerar la recepción de un email como validación legal completa.
