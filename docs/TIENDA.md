# Tienda y lanzamiento — documento vivo (lo de este repo)

> **Estado del documento:** VIGENTE · tipo: plan + registro · al día 04-12 · prioridad 🟠 · índice: `docs/INDICE.md`
> El camino crítico de la tienda (probadores, AAB, Play Console, capturas, formularios) y lo URGENTE de la semana están en el
> `TABLERO.md` §1 del privado y en `negocio/DOC1_LANZAMIENTO.md`; el estado con %, en `docs/AREAS.md` §7. Aquí solo lo técnico que vive
> en este repo. Estrategia de lanzamiento: con datos reales de la competencia (`docs/ESTANDAR.md` §4.10).

## 1. Paso de la APK de GitHub a la de la tienda (pendiente; dueño 02-12; original en `docs/historial/PASO_A_TIENDA.md`)
**Qué es:** pasar todo de la app de GitHub a la de Google Play en el MISMO teléfono, sin perder nada y sin que los contactos
noten el cambio. **Cuándo:** en una APK de GitHub ANTERIOR a que los contactos actuales bajen la de la tienda (p. ej. antes de
invitarlos a la prueba cerrada). Decidido como idea, NO empezado: el dueño dice cuándo («tomarlo en cuenta para cuando sea el momento»).

### Por qué no puede ser una actualización normal
Android solo instala una app encima de otra si coinciden **paquete** y **llave de firma**. No coincide ninguno:
- Paquete: GitHub = `com.nexo.app`; tienda = `com.nexbeat.app` (el de GitHub choca con la marca «Nexo» y en Play queda fijo para siempre).
- Llave: las APK de GitHub se firman con una llave «debug» (secret `DEBUG_KEYSTORE_BASE64`); Play rechaza apps con llave de depuración.
Ninguna condición en el código lo cambia: lo decide Android.

### Cómo se vería (idea a diseñar cuando toque)
1. La persona baja Nexbeat de la tienda.
2. La de GitHub lo detecta (`<queries>` con `com.nexbeat.app` en su manifiesto) y ofrece «Pasar todo a Nexbeat de la tienda».
   La de la tienda, al arrancar por primera vez, ofrece lo mismo («¿Tenías Nexbeat de antes?»).
3. Con un toque pasa, cifrado y sin salir del teléfono: identidad (**mismo Nexbeat ID** y claves), contactos y sus claves de pareja,
   chats, archivos, grupos, ajustes y estado de Fénix.
4. Al terminar, la vieja deja de usar la identidad y ofrece desinstalarse (Android siempre pide confirmar con un toque).

Como el Nexbeat ID es el mismo, los contactos no tienen que volver a agregarse y los chats siguen donde iban. Además, los contactos
actuales que se pasen pueden contar entre los 12 probadores de la prueba cerrada.

### Cuidados (seguridad: decisión del dueño)
- La identidad NUNCA debe quedar viva en las dos apps a la vez (mensajes repartidos, claves de pareja que se desfasan): la vieja
  se bloquea al confirmar el paso.
- El paso no puede leerlo otra app: canal explícito entre las dos (paquete exacto + código de un solo uso), datos cifrados.
- Si el paso se corta a la mitad, la vieja sigue siendo la buena; se puede repetir.
- Prueba seria (pérdida/duplicado y seguridad): todo llega igual al otro lado; la vieja ya no recibe ni manda.

**Costo estimado:** ~1 día de trabajo más esas pruebas. Sin esto, quien baje la de la tienda empieza de cero (otro Nexbeat ID, sin chats).

## 2. Matriz de misiones (Puerta 1 del sistema de lanzamiento; plantilla 30-11; original en `docs/historial/MATRIZ_MISIONES.md`)
Para qué: una función NO está validada porque funcionó una vez. Aquí se apunta cada prueba física del dueño (que es un hecho) para saber
qué está probado, en qué teléfonos y con qué camino. Claude la llena con lo que el dueño cuenta y con su diagnóstico; el dueño solo
dice qué hizo y qué pasó. Plan completo: `nexo-private/negocio/SISTEMA_LANZAMIENTO_HIBRIDO_2026-11-30.md`.

**Misión cumplida** = llegó con ✓✓ **y** el otro lo abrió/oyó/vio. «Enviado» o ✓ solo NO cuenta.
**Validada** = al menos 3 misiones cumplidas, en ≥ 2 modelos de teléfono distintos, y ningún fallo sin explicar en la última build.

### Cómo apuntar una prueba (una línea por prueba)
`fecha y hora (México) · build · teléfonos (de → a) · tipo · camino · condición · resultado · tiempo · nota/diagnóstico`

- **tipo:** texto · foto · audio · vídeo · archivo · ubicación · llamada · videollamada
- **camino:** Bluetooth · Wi-Fi (misma red) · Wi-Fi Direct · internet · puente (por otro Nexbeat)
- **condición:** app abierta · app oculta · app cerrada · pantalla apagada · tras alejarse y volver · tras apagar/prender Bluetooth
- **resultado:** ✅ cumplida · ⚠ llegó tarde o hubo que reintentar · ❌ no llegó (con diagnóstico de los dos)

### Tablero (lo llena Claude a partir del registro de abajo)
| tipo \ camino | Bluetooth | Wi-Fi | Wi-Fi Direct | internet | puente |
|---|---|---|---|---|---|
| texto | | | | | |
| foto | | | | | |
| audio | | | | | |
| vídeo | | | | | |
| archivo | | | | | |
| ubicación | | | | | |
| llamada | | | | | |
| videollamada | | | | | |

En cada casilla: `cumplidas/intentos · modelos · último fallo (build)`; ✔ si está validada.

### Registro
<!-- una línea por prueba, la más nueva arriba -->
