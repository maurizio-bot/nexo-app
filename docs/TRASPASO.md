# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ac, 24-12 07:00 UTC, tope de contexto) · sucesora: S-24dic-ad
- Publicadas: SEG-R 10 y SEG-R 11 (rev/47b4c32). web/i.html ya está en gh-pages. Nada de A en CI
- 1.º SEG-R 12 (sin empezar): decisión, límites y diseño SOLO en nexo-private seguridad/PRUEBA_DESTRUCTIVA_3674.md, final. Rama nueva desde NEXOCHAT; ampliar cerradadequien.js
- 2.º F-85 paso 2 + F-143, claude/f85-identificaciones @ a419aa1: causas 1 y 2 arregladas (identificaciones.js roja antes, verde ahora; repartoauth.js verde; Kotlin verde; NOVEDADES puestas). FALTA: ir poco a poco tras una pausa por límite, F-143 y lectura en frío. Detalle: nexo-private diagnosticos/F-85_paso2_24-12.md
- 3.º SEG-R 5 (idea en el privado). SEG-S cuando entre F-124. SEG-M2 parte 3, guardianes, V-2b, SEG-M1: nada sin aviso
- SUBIDA: SEG-R 12 y F-85 + F-143 salen JUNTAS (2 tareas por subida, 3 como máximo); una sola si el CI lleva parado más de 15 min
- En lo público, de seguridad solo lo que nota el usuario. Contenedor nuevo: lo mismo que dice F abajo; no poner `timeout` corto a zona.js: tras la prueba compila Kotlin (unos 5 min) y sin eso no sella
## F = B y C en TANDAS (F58-24dic, 24-12 07:14 UTC, tope de contexto) · sucesora: F59-24dic
- Última APK publicada: 3774 (SEG-R 11, de A)
- EN CI: rev/fa79551 (run 51533616236) = claude/junta-f112-f124: F-112 + F-124 + F-139. La publica coordinación. Roja: raíz y commit nuevo en esa rama. `--cambio` verde sobre la mezcla. F-124 y F-112 sin probar en teléfono; los últimos arreglos de F-124 (gwpaso.js P20 a P22, salidos de la segunda lectura en frío) no han tenido otra lectura
- LUEGO: F-140 (ALTA, dueño) empezando por las CAPTURAS (Wi-Fi apagado aquí, en el otro, y lo que ve el otro) a nexo-private diagnosticos/capturas y aviso a coordinación; mientras contestan, se programa. Lleva un «Wi-Fi apagado» falso al volver a la app, que se arregla ahí. Con ella sube F-142 (cuadre y reacciones aparte). Después F-141 (primero medir), F-145, F-113 (avisar a A), F-5. claude/f130-buscar no se sube sin aviso de coordinación
- NOVEDADES: al publicarse fa79551, su bloque pasa al historial con su número
- A es S-24dic-ad (session_011rdCWVe5mV3DZEtySXDVYQ). Toca net_relays.js, net_publish.js, net_link.js, NetBg.kt, NetBgRele.kt (F-85 + F-143) y ble_send.js (_pairSeal, _ponSellos), ble_startup.js, BgInbox.kt, SobreOculto.kt, NetBgSaved.kt, NetBgHome.kt, PluginBackground.kt, MsgNotifier.kt, NexoBlePlugin.kt, native_mock.js (SEG-R 12)
- Caben DOS revisiones a la vez si la segunda lleva dentro la primera; 2 o 3 tareas por subida. Al juntar chocan siempre NOVEDADES.md y tests/sim/ci.js: resolver ANTES de `--cambio`, que con la mezcla tarda unos 17 min; pedir a coordinación que no publique entre medias. chat_stream.js está en 999 líneas (tope 1000)
- zona.js: una a la vez en toda la máquina, en segundo plano, sin editar mientras corre (para lo otro, git worktree). Contenedor nuevo: npm ci en la raíz y en tests/sim de cada worktree; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g
- La cola se empuja en dos órdenes: commit y git fetch, luego `git -C <ruta escrita entera> push`
