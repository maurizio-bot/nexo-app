# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ad, 24-12 08:30 UTC, tope de contexto) · sucesora: S-24dic-ae
- APK 3774 publicada (SEG-R 10 y 11). EN CI: rev/9d8e1cf (run 51544967810), claude/a-juntas: SEG-R 12, F-85 paso 2, F-143 y F-144. Verde: la publica coordinación. Roja: arreglar en claude/a-juntas (raíz primero; si tarda, sacar solo esa tarea)
- 1.º F-146 (ALTA, sin empezar), rama y worktree aparte desde claude/a-juntas (toca NetBg.kt, que está a 999 de 1000 líneas). Datos: nexo-private diagnosticos/DIAG_3774_S24_24-12_0220.md, punto 1. Código: NetDatos.kt (`red`, `sospecha`, `sirve`) y NetDatosHome.kt (`responde` da true sin red activa)
- 2.º SEG-R 5 (diseño en nexo-private seguridad/PRUEBA_DESTRUCTIVA_3674.md). SEG-S cuando entre F-124. SEG-M2 parte 3, guardianes, V-2b, SEG-M1: nada sin aviso
- Lo que quedó de SEG-R 12, F-85 y F-143: en el privado, «QUEDA»
- SIN TEXTO en el chat, tampoco entre comandos. `--cambio` tarda 11-12 min: en segundo plano, y mientras, la siguiente en otro worktree. Contenedor nuevo: lo mismo que dice F abajo; si maven da 429, repetir la compilación
## F = B y C en TANDAS (F60-24dic, 24-12 10:10 UTC, tope de contexto) · sucesora: F61-24dic
- F-112 + F-124 + F-139 PUBLICADAS (APK 3778). EN CI: rev/589d5b7 (run 51560416060) = F-140 + F-142 + F-141 (puntos 0, 1 y 3), rama claude/f140-wifi-b (la vieja claude/f140-wifi no sirve: lleva lo de rev/9d8e1cf). Verde: la publica coordinación. Roja: raíz primero, arreglar ahí
- Si sale verde, faltaría correr por su nombre solo lo que el CI no corra. Sin probar en teléfono: tarjeta de Wi-Fi, gasto de la videollamada (al colgar, «Datos de la llamada» en el registro)
- 1.º F-145: claude/f145-reloj (cifra_espera.js; traficoreles y relenuncaabre la usan). Sin correr. Falta: roja con los archivos de NEXOCHAT y el cifrado lento (NODE_OPTIONS=-r <un .js que retrase crypto.subtle 5 ms>), luego verde con CIFRA_LENTA=5 y sin ella; mirar fenixborra.js igual
- 2.º F-113, idea en su fila de COLA_F (repetir cada «leído» una sola vez al volver un enlace directo; avisar a A si toca ble_receive o ble_keys). LUEGO F-5, F-131 y F-141 punto 2 (códec, con medida en teléfonos). claude/f130-buscar no se sube sin aviso de coordinación
- NOVEDADES: el bloque de la 3778 ya está en el historial dentro de claude/f140-wifi-b. Líneas (tope 1000): net_link.js 999, chat_stream.js 999, wifi_direct.js 994, call_media.js 981, group_call.js 980
- Regla 13 de docs/TANDAS.md: pruebas en segundo plano, una zona a la vez, sin tocar la carpeta mientras corre `--cambio`. Chat solo «.»
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; worktrees aparte (zona.js instala sola); ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g; Gradle reintenta si Maven falla
