# Contraste de macronutrientes con Gemini

Base revisada `e1fbcf703c89fe1cd64b6b222a12cdd8044c0e4b`, 7 de diciembre de 2026.

## Gemini real pendiente de configuración

Se revisó por nombre y presencia la configuración del proceso, del checkout y de los laboratorios locales. No se encontró una clave de Gemini dedicada y autorizada para un proyecto de prueba. La Preview usa el Supabase compartido y puede consumir sus cupos. El contraste real queda pendiente hasta disponer de una clave de un proyecto Google de prueba autorizada para un máximo de tres intentos. Se realizaron **cero solicitudes externas a Gemini**.

## Reproducción local con respuestas simuladas

Las tres solicitudes pasaron por el handler de Calori con identidad y cuota sintéticas. En el caso de imagen se generó en memoria una imagen sintética de un huevo y se declaró la porción en texto. El caso de Coach devolvió una propuesta para confirmar con la fecha y la hora pedidas. La prueba se limita al transporte, las formas de respuesta y la normalización. Los valores de esta tabla son fixtures.

| Caso | HTTP | kcal declaradas | Proteínas, carbohidratos y grasas en g | kcal 4/4/9 | Diferencia |
| --- | ---: | ---: | --- | ---: | ---: |
| Estimación por texto | 200 | 198 | 37,2 / 0 / 4,3 | 187,5 | −10,5 |
| Estimación con imagen sintética | 200 | 72 | 6,3 / 0,4 / 4,8 | 70,0 | −2,0 |
| Propuesta de Coach | 200 | 130 | 2,7 / 28,2 / 0,3 | 126,3 | −3,7 |

La comparación 4/4/9 es orientativa y mantiene separadas las calorías declaradas. Las diferencias pueden reflejar fibra, redondeo y composición del alimento. Si falta un macronutriente, la comparación se informa como incompleta. El sondeo conserva el cero numérico y señala una diferencia para revisar cuando supera el máximo entre 20 kcal y 15 % de las calorías declaradas. Es un criterio del ensayo para inspeccionar discrepancias, independiente de la validación de registros.

```sh
node scripts/staging/meal-macros-gemini-probe.mjs --mock
```

## Reproducción autorizada con Gemini real

Cargar `CALORI_GEMINI_TEST_KEY` en el entorno del proceso desde el almacén seguro de un proyecto de prueba específicamente autorizado. Confirmar el alcance de tres intentos mediante el valor de reconocimiento del comando.

```sh
CALORI_GEMINI_TEST_ACK=test-project:synthetic:three-attempts \
  node scripts/staging/meal-macros-gemini-probe.mjs --real
```

El modo real conserva Auth y cuota sintéticas y permite salida únicamente al POST de `gemini-3.5-flash-lite`, con bloqueo de redirecciones y un intento por caso. Ante un fallo se detiene. La salida contiene estados y cifras normalizadas. La imagen, las credenciales, el texto del proveedor y los cuerpos completos quedan fuera del informe. La persistencia y los permisos de los RPC se verifican por separado en el laboratorio local. [Alcance y capturas](README.md)
