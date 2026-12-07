# Despliegue de macronutrientes

La propuesta 005 agrega gramos de proteína, carbohidratos y grasas a cada comida y actualiza el contrato de escritura V9.2. La publicación web y la aplicación de 005 son operaciones independientes.

## Estado observado en Production

La auditoría del 7 de diciembre de 2026 consultó el proyecto Supabase **calori** en Ohio, PostgreSQL 17.6, mediante una transacción que verificó `transaction_read_only=on`. La única fila leída fuera del catálogo fue la configuración global del protocolo. El informe excluye datos de cuentas y comidas.

- V9.2 está en modo `atomic`. Las seis funciones de V9.2 coinciden por huella de su cuerpo con `001_prepare.sql`. Los tres RPC públicos ejecutan con `calori_record_writer`, que tiene `NOLOGIN`, `NOSUPERUSER` y `NOBYPASSRLS`. `anon` carece de acceso a los RPC y al esquema privado. `authenticated` ejecuta los tres RPC públicos y conserva sólo lectura directa sobre las tres tablas de registros.
- RLS está activa en perfiles, días, comidas y actividad. Hay ocho claves foráneas validadas con borrado en cascada, incluida la relación compuesta de comida a día y propietario. `daily_logs.version` existe como `bigint NOT NULL`.
- La auditoría corrió como `postgres`, operador administrado sin privilegios de superusuario, propietario de `public.meals` y miembro efectivo del rol escritor. Tiene `CREATE` en `public` y en el esquema privado. El rol escritor carece de `CREATE` en ambos.
- `meals` carece de `protein_g`, `carbs_g` y `fat_g`. Tampoco existe `commercial_private` en este proyecto. La comprobación dejó intactos el esquema, las cuentas y la configuración comercial.
- El historial administrado enumera `profile_activity_level`, `profile_avatar`, `meal_photos`, `profile_onboarding`, `ai_usage_quotas`, `coach_goals` y `coach_goal_lifecycle`. El catálogo efectivo confirma V9.2 y `delete_my_daily_records()`, que no figuran en ese historial. La aplicación de 005 parte de ese esquema efectivo y conserva las etapas V9.2 ya activas. [Preparación V9.2](../supabase/proposals/transactional-records-v9-2/001_prepare.sql)

La comprobación `before` pasó en Production y `after` pasó sobre el esquema completo de Supabase local. En un PostgreSQL 17.12 descartable, un operador sin superusuario aplicó 005, verificó los permisos y comprobó que la pausa V9.2 conservó el registro y el recibo. La propuesta 005 sigue sin aplicar en Production. [Prueba del operador](../tests/transactional-operator.test.mjs)

## Comprobación y orden de publicación

1. Confirmá el SHA autorizado y el proyecto de destino desde una conexión directa de operador o el pooler de sesión con `sslmode=verify-full`. Conservá las credenciales en la sesión privada. Verificá un respaldo recuperable antes de ejecutar el cambio de esquema y registrá su referencia, fecha y alcance. La copia de PostgreSQL cubre los metadatos de Storage. Verificá por separado los binarios privados de `avatars` y `meal-photos`, sus claves y sus referencias. Guardá las copias y el manifiesto fuera del repositorio. [Respaldos de Supabase](https://supabase.com/docs/guides/platform/backups)
2. Ejecutá la comprobación en la etapa `before`. La salida esperada es `read_only=on`, `verified_stage=before`, `protocol=atomic`. El script comprueba columnas, huellas, RLS, relación compuesta y permisos. Cualquier diferencia detiene el despliegue. La comprobación requiere acceso de operador a la configuración privada de V9.2. [Comprobación de esquema](../scripts/staging/meal-macros-schema-check.sql)

   ```sh
   psql -X -v macro_stage=before -f scripts/staging/meal-macros-schema-check.sql
   ```

3. Si el alcance aprobado es sólo publicar la web, terminá el paso SQL acá. Los clientes con detección de capacidad mantienen la carga habitual de registros sin ofrecer los campos de macros hasta que el snapshot anuncie `mealMacrosWritable: true`. Un snapshot previo, columnas sueltas o un protocolo pausado mantienen cerrada la escritura de macros. Los datos existentes siguen visibles si el servidor los devuelve. Si quedó una aplicación parcial, el servidor rechaza un guardado con macros incluso cuando una pestaña conserva una señal anterior.
4. Para habilitar la persistencia se requiere autorización específica para aplicar 005 en el proyecto indicado. Ejecutá únicamente ese archivo desde el SHA autorizado. Incluye transacción, límites de espera y un aviso de recarga del esquema de PostgREST al confirmar. Usá una ventana de baja actividad. La propuesta toma el advisory lock de V9.2 antes del bloqueo exclusivo de `meals`. El cambio puede esperar consultas en curso y las restricciones se validan como parte del DDL. La inspección previa del catálogo no reserva ese lock. Si vence el tiempo de espera o hay otro error, la transacción sin confirmar se revierte. Repetí `before` y revisá la causa antes de un nuevo intento. [Propuesta 005](../supabase/proposals/transactional-records-v9-2/005_meal_macronutrients.sql) · [Bloqueos de PostgreSQL](https://www.postgresql.org/docs/17/explicit-locking.html)

   ```sh
   psql -X -v ON_ERROR_STOP=1 -f supabase/proposals/transactional-records-v9-2/005_meal_macronutrients.sql
   ```

5. Ejecutá la comprobación `after`. La salida esperada es `read_only=on`, `verified_stage=after`, `protocol=atomic`. Este paso verifica columnas, restricciones de rango y precisión, y las huellas y permisos del snapshot y guardado aprobados. Si falla, inspeccioná lo aplicado antes de reintentar el DDL. [Comprobación de esquema](../scripts/staging/meal-macros-schema-check.sql)

   ```sh
   psql -X -v macro_stage=after -f scripts/staging/meal-macros-schema-check.sql
   ```

6. Desde un cliente autenticado, verificá que el snapshot anuncie la capacidad incluso con un día vacío. La comprobación con datos sintéticos en laboratorio cubre alta con `0`, valor decimal, lectura, edición a valor desconocido, reintento del mismo recibo, edición desde cliente anterior e aislamiento. Los ensayos de escritura en Production requieren una autorización separada y una cuenta sintética dedicada. Guardá sólo resultados saneados. [Evidencia del laboratorio](evidence/macronutrientes/README.md)

7. Para publicar la entrega habilitada, integrá el HEAD aprobado del PR sólo después de que 005 supere `after` y las verificaciones acordadas, con autorización para integrar. Esperá a que Vercel Production termine en `READY` para el SHA del merge mediante la integración Git. Confirmá que el alias público resuelva ese despliegue, que se pueda navegar y que las ventas permanezcan desactivadas. Con una cuenta sintética y autorización para el alcance correspondiente, comprobá lectura y guardado del registro tras recargar.

## Clientes mixtos y recuperación

| Cliente o estado | Resultado |
| --- | --- |
| Cliente anterior, esquema anterior | Sigue usando el contrato V9.2 existente. |
| Cliente nuevo, esquema anterior o incompleto | Mantiene el guardado habitual y oculta la edición de macros hasta recibir la señal del servidor. |
| Cliente anterior, 005 completa | Puede editar la comida. Omitir los campos nuevos conserva sus valores y el recibo de una operación anterior. |
| Cliente nuevo, 005 completa y modo `atomic` | Puede leer, guardar o limpiar gramos. El 0 es explícito y `null` representa un valor desconocido. |
| Modo `read_only` | Mantiene lectura y visibilidad de datos presentes. El servidor retiene recibos anteriores y pausa escrituras nuevas de registros. |

Si falla la interfaz después de aplicar 005, solicitá autorización para volver al despliegue web estable en Vercel. Conservá la propuesta aplicada, las columnas, el protocolo y los datos. Los clientes anteriores son compatibles con ese esquema. Si una falla de escritura exige una pausa coordinada, el procedimiento V9.2 mantiene lectura y conserva fotos, macros, generaciones y recibos. Con autorización de operación, usá `003_readonly_recovery.sql`, verificá y corregí la causa, y retomá con `004_resume.sql` tras ensayar la recuperación. La pausa afecta todos los registros diarios. [Pausa V9.2](../supabase/proposals/transactional-records-v9-2/003_readonly_recovery.sql) · [Reanudación V9.2](../supabase/proposals/transactional-records-v9-2/004_resume.sql)
