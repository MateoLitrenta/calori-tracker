# IA.1A.1 · Confirmaciones, contexto de registro y peso corporal

Esta revisión del [Draft #188](https://github.com/MateoLitrenta/calori-tracker/pull/188) continúa en `codex/v1-ia1-record-reliability`, sobre IA.1A `d3b3e8d39eb04e3b0e96d98d0b48fb4c4a012fe5`. La base del PR sigue siendo [#187](https://github.com/MateoLitrenta/calori-tracker/pull/187). Conserva [IA.1A](v1-ia1a-context.md), [los recibos de IA.1](v1-ia1-record-reliability.md) y la exclusión de despliegues automáticos. Sólo laboratorio con datos sintéticos.

## Evidencia y decisiones

| Recorrido | IA.1A | IA.1A.1 |
|---|---|---|
| «Sumame 4000 pasos» con una frase de éxito y `actions: []` | El texto del modelo llegaba al chat. El diario seguía intacto. | CALORI pregunta el total final. Una suma tampoco permite preparar un reemplazo por 4000. |
| «Ayer tomé agua» → «Tomé 500 ml» | Confirmar la tarjeta sumaba 500 ml hoy. | Conserva la fecha y orienta a Inicio → Hábitos. |
| «Corregí mi total de agua de hoy» → «Bebí 500 ml» | Confirmar la tarjeta incrementaba el total en lugar de corregirlo. | Orienta al editor del total. «Hoy tomé otros 500 ml» sí admite una propuesta independiente. |
| «Hoy me pesé» frente a «Me pesé hoy», con 80 kg | Sólo el primer orden producía la propuesta correcta. | Ambos admiten la misma tarjeta. El diario cambia sólo tras confirmar. |

1. El filtro de texto no alcanzaba a todas las formas de pedir un registro ni a todas las maneras de afirmar que se había guardado. Ahora el servidor y el cliente distinguen mediciones, comandos, aclaraciones, consultas y avisos propios. Una posible solicitud sin acciones válidas recibe una respuesta local. Una lista ausente en una operación sigue siendo un error de formato. Los relatos de actividad sin cantidad también requieren aclaración. La detección de frases es complementaria, incluida la lectura de mensajes antiguos y las afirmaciones de que un registro ya forma parte del diario en respuestas informativas. Una propuesta sólo comunica que requiere revisión. El recibo de ChatView procede de la confirmación comprobada por el controlador del diario.
2. La comprobación de seguimientos exigía una pregunta con signo de interrogación, miraba sólo tres mensajes y podía salir al encontrar otro verbo. El estado derivado de la conversación activa conserva por separado las restricciones de fecha, total de agua, incremento de pasos y carga deportiva. Las correcciones sólo resuelven la restricción pertinente. La conversación mantiene el aislamiento por titular y día. La ventana enviada al modelo sigue limitada. Las cantidades de hábitos y el consentimiento se validan en el turno actual. Un cierre local confirmado, un descarte o una intención independiente delimitan el pedido. Una operación incierta permanece pendiente de verificación.
3. La relación entre sujeto y valor exigía que el número siguiera inmediatamente a determinadas expresiones. Se permiten calificadores temporales en ambos órdenes, se separan los horarios y se preserva la distinción entre «peso» y «pesó». Se rechazan datos de terceros, cargas, alimentos, metas, peso base, mediciones de otro día, unidades incompatibles y valores contradictorios según las pruebas.

## Verificación local

Las 155 pruebas nuevas se ejecutan contra los mismos contratos y entradas. La referencia anterior supera 72 y falla 83. El candidato supera las 155. Son regresiones dirigidas con un proveedor simulado, sin usar la reserva de 37 intervenciones. Las 2.068 pruebas existentes se conservan. Ver la ejecución del SHA en el Draft para el resultado de GitHub Actions.

- Gratis conserva su restricción de Coach. En Pro y Ultra una respuesta de éxito sin operación útil libera la reserva simulada. No se cambian cuotas ni permisos.
- ChatView se prueba con un servidor anterior simulado, navegación, desconexión, cambio de titular, descarte y conversación nueva. El cliente vuelve a validar la respuesta. No se utiliza la frase del proveedor como comprobante.
- La suite de IA.1 comprueba 100 secuencias A → Cancelar → B con el controlador y otras 100 con RPC reales en PostgreSQL y PostgREST locales. Si A ya se confirmó, se conserva. Si fue descartada, un envío tardío no la reactiva. B tiene identidad independiente.
- No se cambia la [propuesta de recibos](v1-ia1-sql.md). SHA-256 esperado de `supabase/proposals/v1-ia1/001_record_receipts.sql` en LF, `e4353b3b91dc06cf90cb5eaa1f63da13e8f5eee0e9c4772cce68362eedb6e345`.

## Continuidad en Mac y Windows

Con Node 24 en una copia aislada, verificar `git status -sb`, `git worktree list`, `git fetch origin` y `git rev-parse origin/codex/v1-ia1-record-reliability`. Contrastar con el HEAD del Draft antes de continuar. Conservar los cambios locales si hay divergencias. Seguir [la guía de IA.1](v1-ia1-record-reliability.md#reproducci%C3%B3n-en-macos-y-windows) para dependencias, bases descartables, suite, TypeScript, lint y builds. Para la comparación dirigida desde la raíz en Terminal o PowerShell, ejecutar

```sh
node --test --test-reporter=tap --test-name-pattern="IA[.]1A[.]1" tests/v1-ia1a1-dialogue.test.mjs tests/v1-ia1a1-weight.test.mjs tests/coach-store-sync.test.mjs tests/commercial-api.test.mjs
node --test tests/v1-ia1-cancellation.test.mjs
```

En Mac comprobar la huella con `shasum -a 256 supabase/proposals/v1-ia1/001_record_receipts.sql`. En Windows usar `Get-FileHash -Algorithm SHA256 supabase/proposals/v1-ia1/001_record_receipts.sql` con la misma terminación de líneas.

Para la revisión personal, descomprimir el paquete privado completo. Abrir Terminal o PowerShell en la carpeta con `iniciar.cjs`, ejecutar `node iniciar.cjs` y abrir [el comparador](http://127.0.0.1:47832/). También hay lanzadores para ambos sistemas. Comparar desde cero reinicia los diarios sintéticos. Se pueden editar turnos, respuesta y acciones. Probar los dos órdenes del peso, confirmar en una columna y cancelar en la otra. Los resultados del cruce con PostgreSQL se adjuntan como evidencia independiente. El panel interactivo no requiere una base instalada.

## Límites y recuperación

No se acredita comprensión universal del lenguaje, rendimiento de un modelo real, ejecución física en Windows ni distribución nativa. Ante una formulación ambigua se pide precisión. El estado depende del historial disponible de la conversación. Los borradores no se sincronizan entre dispositivos. Para reproducir la referencia anterior se puede exportar su SHA a otra carpeta sin tocar el árbol activo. No se requieren cambios de datos ni reversión remota. La Preview privada se mantiene en UX.4B.3A. No instalar SQL, desplegar ni iniciar IA.2 en esta etapa.
