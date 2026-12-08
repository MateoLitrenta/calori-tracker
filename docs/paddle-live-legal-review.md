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
