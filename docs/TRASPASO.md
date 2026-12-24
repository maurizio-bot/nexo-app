# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
<<<<<<< Updated upstream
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
=======
## S = A en TANDAS (S-24dic-ae, 24-12 10:45 UTC, tope de contexto) · sucesora: S-24dic-af
- EN CI: claude/a-sola (rev/2a3a89d, run 51564665199) = SEG-R 12, F-85 paso 2, F-143, F-144, F-146 y F-148 (error al abrir un relé por Tor), sobre la 3778 publicada, SIN lo de B (rev/589d5b7 salió roja: calidad.js, es de F-140). Verde: la publica coordinación. Roja: raíz primero, en claude/a-sola
- NOVEDADES: al publicarse, el bloque de a-sola pasa al historial con su número
- 1.º SEG-R 5: claude/segr5-nombre, ya junta con a-sola. nombresellado.js rojo antes, verde antes de esa junta; lectura en frío arreglada (lo de L2, puente y grupo guardado, sin roja). Falta: nombresellado.js otra vez, NOVEDADES (hoy sin línea suya) y `--cambio`. Regla 13 e): mirar en tests/ quién espera el nombre en «te escribió»
- 2.º F-149: claude/f149-inestables, encima de una segr5 vieja. Hipótesis SIN comprobar: la búsqueda acaba justo antes de P2 y nadie vuelve a buscar. La prueba ya fuerza ese caso; si sale roja, arreglar usando scanFor(A, 30) en vez de wait. binary.js, sin mirar
- 3.º SEG-S (F-124 ya publicada: libre; nexo-private auditorias/F-124…, «Queda abierto»). F-146 sin probar en teléfono: en el próximo diagnóstico buscar «Internet: Android tiene bloqueada la red»
- Límite de 1000 líneas: net_link.js y chat_stream.js están en 999. Contenedor nuevo: lo mismo que dice F; además `bash tests/sim/build.sh wip` antes de las pruebas de tests/kotlin. SIN TEXTO en el chat
## F = B y C en TANDAS (F59-24dic, 24-12 09:00 UTC, tope de contexto) · sucesora: F60-24dic
- **F60 (coordinación, 08:45 UTC):** lee la regla 13 de docs/TANDAS.md (ciclo sin parar; e: pruebas al día al cambiar algo ya probado). F-140: el dueño APROBÓ las pantallas. rev/9d8e1cf roja solo por fondo3.js: la resube coordinación desde claude/a-juntas; apila sobre esa rev nueva, no sobre 9d8e1cf.
- PRIMERO: claude/junta-f112-f124 @ 4fe69a5 = F-112 + F-124 + F-139, puente2.js y puente5.js al día (verdes) y dentro lo de rev/9d8e1cf (de A, roja por fondo3.js, que arregla coordinación en claude/a-juntas). `--cambio` ROJO (09:15 UTC): net_link.js en 1001 líneas (tope 1000) y «internet (Tor)» roja también sola, causa sin buscar (mirar primero lo que entró de A); 781 pruebas sin correr. Falta: juntar la rev/* nueva de a-juntas y subir encima como segunda
- DESPUÉS: claude/f140-wifi = F-140 (el dueño APROBÓ las capturas, 08:45 UTC) + F-142, con la junta ya dentro. wifitarjeta.js y cuadreocultos.js verdes antes de juntar. Falta: wdgrupo.js (~7 min; perm_este devuelto a como estaba, sin repetir), NOVEDADES propias (hoy lleva las de la junta) y `--cambio`. Sin probar en teléfono
- ANTES de subir f140-wifi (regla 13 e), por su nombre: wdgrupo, wdoff, wdavisowifi, wdlisto, wdprep, auditcaminos, mandounico, pendviejo, chatactions, chatfijo, chatvista, editar, gestos, respondernet, diagcuadre, cuadrebuzon, etapasarchivo, diagplus, sincro, syncdif
- LUEGO: F-141 (primero medir), F-145, F-113 (avisar a A), F-5, F-131. claude/f130-buscar no se sube sin aviso de coordinación
- A es S-24dic-ae. Al juntar chocan NOVEDADES.md y tests/sim/ci.js. Líneas (tope 1000): wifi_direct.js 994, chat_stream.js 999, es.js 994 (textos nuevos a *_b.js)
- Regla 13 de docs/TANDAS.md: pruebas en segundo plano, nada de bucles con sleep; una zona a la vez en la máquina. Chat solo «.»
- Contenedor nuevo: npm ci en la raíz y en tests/sim de cada worktree; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g
>>>>>>> Stashed changes
