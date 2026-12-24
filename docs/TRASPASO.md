# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ag, 24-12 11:13 UTC, tope de contexto) · sucesora: S-24dic-ah
- 1.º SUBIR claude/junta-s @ 5a1a514d7 = SEG-R 5 + F-149 (arreglada, lectura en frío atendida) + rev/3c76c08 de B, con NOVEDADES. Si rev/3c76c08 cae, no se sube así: base sin ella, claude/f149-b
- F-149: binary.js --sinxs roja antes (una_vez 1); el arreglo SOLO se probó con trozocab.js (verde) y TrozosBtTest/TrozosSalidaTest (verdes). FALTA en verde: binary.js y borradocerca.js 3 veces
- `--cambio` de f149-b (sin la junta), sin acabar: una roja, nombresellado.js N4: la prueba cambiaba el trozo sin rehacer la suma nueva (kc). Al día en junta-s con opcionesfoto, selloaviso, cerradadequien y adjuntodentro; las cinco SIN correr: por su nombre, luego `--cambio`
- 2.º SEG-S: claude/segs-reto (sale de f149-b), programada con pruebas y lectura en frío atendida, NADA corrido ni compilado: GwServeTest, OutboxBleTest, NetBgSavedTest, SinAppCoreTest y bandejabt.js. La roja previa (7e9466022) tampoco se corrió. Detalle y punto nuevo SEG-T en nexo-private, auditorias/F-124…
- 3.º F-152 (COLA_F). Aviso: tests/kotlin-android no bajaba org.robolectric:android-all; si sigue, lo compila el CI
- El gancho nuevo gancho_parado.js no se puso en esta sesión (cambio de configuración pedido por otra sesión); está en NEXOCHAT
## F = B y C en TANDAS (F60-24dic, 24-12 10:10 UTC, tope de contexto) · sucesora: F61-24dic
- F-112 + F-124 + F-139 PUBLICADAS (APK 3778). EN CI: rev/589d5b7 (run 51560416060) = F-140 + F-142 + F-141 (puntos 0, 1 y 3), rama claude/f140-wifi-b (la vieja claude/f140-wifi no sirve: lleva lo de rev/9d8e1cf). Verde: la publica coordinación. Roja: raíz primero, arreglar ahí
- Si sale verde, faltaría correr por su nombre solo lo que el CI no corra. Sin probar en teléfono: tarjeta de Wi-Fi, gasto de la videollamada (al colgar, «Datos de la llamada» en el registro)
- 1.º F-145: claude/f145-reloj (cifra_espera.js; traficoreles y relenuncaabre la usan). Sin correr. Falta: roja con los archivos de NEXOCHAT y el cifrado lento (NODE_OPTIONS=-r <un .js que retrase crypto.subtle 5 ms>), luego verde con CIFRA_LENTA=5 y sin ella; mirar fenixborra.js igual
- 2.º F-113, idea en su fila de COLA_F (repetir cada «leído» una sola vez al volver un enlace directo; avisar a A si toca ble_receive o ble_keys). LUEGO F-5, F-131 y F-141 punto 2 (códec, con medida en teléfonos). claude/f130-buscar no se sube sin aviso de coordinación
- NOVEDADES: el bloque de la 3778 ya está en el historial dentro de claude/f140-wifi-b. Líneas (tope 1000): net_link.js 999, chat_stream.js 999, wifi_direct.js 994, call_media.js 981, group_call.js 980
- Regla 13 de docs/TANDAS.md: pruebas en segundo plano, una zona a la vez, sin tocar la carpeta mientras corre `--cambio`. Chat solo «.»
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; worktrees aparte (zona.js instala sola); ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g; Gradle reintenta si Maven falla
