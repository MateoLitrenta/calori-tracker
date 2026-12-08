# Calori · Revisión de páginas legales previa a Paddle Live

Este PR incluye borradores **no publicables todavía** de Términos, Privacidad y Reembolsos, en español e inglés, con enlaces desde la landing. Se basan en el estado funcional de Calori al 8 de diciembre de 2026 y deben adaptarse a la realidad operativa.

## Datos a completar antes de integrar
- [x] Nombre legal completo declarado por el titular: **Mateo Salvador Litrenta**
- [ ] Cotejar que **Mateo Salvador Litrenta** coincide exactamente con la identificación y el nombre legal declarado en Paddle
- [x] Domicilio aportado por el usuario para el proyecto: La Pampa 2968, Ciudad Autónoma de Buenos Aires, Argentina. **Atención:** será visible públicamente si se integra; confirmar expresamente que puede publicarse y cumple los requisitos de notificación/fiscalidad.
- [x] Correo público provisorio aportado por el titular: `mateolitrenta@tay-kay.com` (visible en el footer y políticas)
- [x] El titular confirmó que `mateolitrenta@tay-kay.com` funciona y recibe mensajes. Conservar un canal atendido para solicitudes de soporte, privacidad, baja y arrepentimiento.
- [ ] Revisar plazos de conservación y proceso real de baja/eliminación de cuentas y datos en Supabase, Vercel y proveedor IA
- [ ] Confirmar régimen de consentimiento/tratamiento de datos nutricionales y de salud (Ley argentina 25.326 y otras aplicables)
- [ ] Revisar fiscalidad del titular con contador (ARCA, ingresos, facturación, régimen pertinente)
- [ ] Implementar y probar accesos **visibles desde el primer acceso** con textos diferenciados `BOTÓN DE ARREPENTIMIENTO` y `BOTÓN DE BAJA DE SERVICIO`, sin obligar a crear cuenta. El enlace actual desde `/refunds` a Paddle Buyer Support no acredita por sí solo el cumplimiento.
- [ ] Definir una recepción comprobable de ambas solicitudes, verificación de identidad razonable según Disposición 3/2026 y **acuse con número de gestión por el mismo medio dentro de las 24 horas** (Disposición 954/2025), con atención operativa.
- [ ] Resolver con asesor legal y Paddle si corresponde al titular o a Paddle como Merchant of Record la instrumentación de cada mecanismo frente a consumidores argentinos.
- [ ] Confirmar que Paddle autorice la venta del Coach IA con objetivos de peso y entrenamiento. La **política de uso aceptable** de Paddle menciona asesoramiento de pérdida de peso y desarrollo muscular entre lo no admitido; no asumir que el simple descargo médico sea suficiente
- [ ] Confirmar contenido de términos y consentimiento de compras antes del checkout Live, y actualizar textos de ventas desactivadas cuando se active el cobro
- [ ] Validación final de la redacción por asesor legal con experiencia en datos de salud y servicios digitales

## URLs previstas tras merge
- https://caloritracker.app/terms
- https://caloritracker.app/privacy
- https://caloritracker.app/refunds
- Inglés: /terms-en, /privacy-en y /refunds-en

**No enviar todavía estas URLs al formulario de Paddle.** Este PR es Draft: el titular declaró **Mateo Salvador Litrenta** y el domicilio está consignado, pero falta cotejar los datos legales con su documentación. Las páginas tienen noindex durante la revisión.

Fuentes: https://www.paddle.com/help/start/account-verification/what-is-domain-verification · https://www.paddle.com/legal/refund-policy · https://www.paddle.com/legal/buyer-terms · https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle · https://www.argentina.gob.ar/normativa/nacional/norma-417152/texto · https://www.argentina.gob.ar/normativa/nacional/disposici%C3%B3n-3-2026-423007/texto · https://www.argentina.gob.ar/aaip/datospersonales/derechos

## Actualización de contacto y domicilio — 8 de diciembre

Se muestran enlaces **Contacto / Contact** (mailto:mateolitrenta@tay-kay.com) en el footer y los documentos en lugar de visualizar el correo. El destino es una casilla aportada por el titular, pendiente de verificar recepción.

Se consigna `La Pampa 2968, Ciudad Autónoma de Buenos Aires, Argentina` en los apartados que identifican al operador. Esta dirección será **pública** al hacer merge; debe comprobarse previamente si es apropiada como domicilio del responsable para esta actividad. Los términos todavía no están aprobados por asesor legal.

## Gestión de Paddle AUP

El 8 de diciembre de 2026 llegó una respuesta automática de Paddle que confirma recepción de la consulta de elegibilidad de Calori y estima una respuesta de 1–2 días hábiles. **Ese acuse no equivale a la aprobación del producto**. No afirmar que el AI Coach es apto para Paddle Live ni activar compras antes de recibir confirmación suficiente.

## Segunda revisión de privacidad y solicitudes públicas · 8 de diciembre

**Validación normativa (fuentes primarias):**
- [Disposición 954/2025, artículos 1, 4, 5 y 6](https://www.argentina.gob.ar/normativa/nacional/disposici%C3%B3n-954-2025-417152/texto): enlaces destacados visibles en el primer acceso, sin registro obligatorio, código de gestión por el mismo medio dentro de 24 h, atención al consumidor.
- [Disposición 3/2026](https://www.argentina.gob.ar/normativa/nacional/disposici%C3%B3n-3-2026-423007/texto): permite corroboración razonable de identidad para protección del consumidor, sin trabas adicionales.
- [Ley 25.326](https://www.argentina.gob.ar/normativa/nacional/64790/actualizacion): datos vinculados con salud y eventual transferencia internacional requieren revisión reforzada.
- [Paddle Refund Policy](https://www.paddle.com/legal/refund-policy): el comprador puede usar su portal o paddle.net; Paddle actúa como revendedor en compras web y conserva facultades sobre reembolsos.

### Implementación de interfaz en este PR
- [x] Accesos separados desde el **primer acceso público** de la landing: “BOTÓN DE ARREPENTIMIENTO” y “BOTÓN DE BAJA DE SERVICIO”.
- [x] Páginas públicas /arrepentimiento, /baja, /withdrawal, /cancel-service sin registro; incluyen envío manual por correo con asunto prellenado, contacto alternativo y Paddle Buyer Support.
- [x] Refunds/Terms ES/EN enlazan a los recorridos separados.
- [ ] **BLOQUEO:** El enlace de correo abre el cliente del comprador, pero NO acredita recepción ni garantiza el envío. Probar con dispositivos y clientes reales; evaluar un formulario público de recepción y persistencia si se requiere.
- [ ] **BLOQUEO:** No existe un sistema automático de acuse ni de número de gestión. Debe implementarse y probarse uno, o documentar y ensayar un servicio manual de recepción y respuesta en menos de 24 horas con registro auditado de todos los casos antes de habilitar cobros.
- [ ] **BLOQUEO:** Confirmar con asesor legal la suficiencia del canal y la relación entre obligaciones argentinas de Calori y responsabilidades de Paddle como Merchant of Record. NO describir la interfaz como cumplimiento legal acreditado.

### Procedimiento manual propuesto, no activado como proceso final
1. Vigilar la casilla `mateolitrenta@tay-kay.com` durante toda la franja de atención publicada. Separar **arrepentimiento**, **baja del servicio** y **reembolso** (no son sinónimos).
2. Registrar cada mensaje entrante de forma privada con fecha/hora, remitente, tipo de solicitud, referencia de operación (si existe), estado y asignación a responsable; evitar guardar datos de tarjeta o salud. Restringir acceso y retención del registro.
3. Responder por el mismo canal dentro de **24 horas** con un código único de gestión (formato sugerido `CAL-AAAAMMDD-0001`), conservando la trazabilidad. La respuesta NO debe afirmar una cancelación o reembolso hasta que Paddle o el servicio la confirme.
4. Corroborar identidad de forma proporcionada y mínima, sin obligar a crear otra cuenta; tramitar con Paddle en caso de compra web. Informar resolución por correo y registrar evidencia.
5. Probar extremo a extremo con solicitudes sintéticas antes de abrir checkout real; definir horarios, personal de atención, privacidad del registro y escalamiento.

### Auditoría técnica de privacidad (código actual)
- `src/lib/db.ts`: `deleteUserRecords()` llama `delete_my_daily_records`, no borra Auth ni perfil.
- `docs/record-deletion.md`: la operación documentada mantiene perfiles y Auth; no es un procedimiento de eliminación total de cuenta.
- `src/lib/coachConversation.ts`: mensajes del Coach se persisten en localStorage por cuenta/fecha, por lo que la eliminación de registros en servidor no implica borrar el historial del dispositivo.
- `api/ai/chat.ts`: solicitudes de texto, foto o audio se transmiten al proveedor Gemini para responder. Es necesario confirmar plazos y tratamiento efectivo del proveedor, y revisar el consentimiento para datos potencialmente sensibles.
- `src/components/ProfileView.tsx`: permite borrar registros diarios, pero no ofrece una baja integral validada de Auth + Storage + Coach.
- [ ] Definir exportación/acceso, eliminación integral y proceso de respuesta a derechos de titulares. Revisar archivos de Storage, copias de seguridad y periodos de retención verificables.
- [ ] Revisar los datos enviados a Gemini, política de retención, transferencias internacionales, consentimiento informado y protección especial cuando haya datos de salud.
- [ ] Validación legal independiente antes de publicar, retirar DRAFT/noindex y presentar las URLs a Paddle.

## Iteración técnica: recepción persistente y solicitud de eliminación

- [x] Código de formulario web para `/arrepentimiento`, `/baja` y `/delete-account`, desactivado hasta que el servidor confirme configuración segura.
- [x] Endpoint privado con protección Turnstile, validación, persistencia idempotente y referencia de gestión tras guardar.
- [x] Propuesta de esquema con RLS y acceso restringido al servidor; **NO aplicada**.
- [x] UI en Perfil para distinguir borrado de registros y solicitud de eliminación total.
- [ ] Configurar y probar Supabase, Turnstile y Resend en entorno aislado.
- [ ] Garantizar operación de correo y notificación del soporte en un máximo de 24 horas.
- [ ] Implementar el proceso de eliminación real de cuenta con respaldo, cancelaciones y limpieza de Storage y Auth.
- [ ] Revisión legal antes de quitar DRAFT/noindex.

[Arquitectura, plan de pruebas y eliminación](consumer-requests-account-deletion.md).
