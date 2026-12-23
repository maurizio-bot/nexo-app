# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-g session_011rdCWWg677nYKN5osH4p1y, releva 23-12 06:32 UTC por tope de contexto) · sucesora: S-23dic-h
- PUBLICADA: APK 3710 (F-26 + F-23b)
- EN CI: rev/bfb1ba4 (run 51264568096) = F-31, rama claude/f31-intentos. Verde → `subir.js publicar bfb1ba4` desde esa rama, comprobar la APK, fila F-31 a hecha. Rojo → tuyo
- LISTA: F-86, claude/f86-datos-sin-wifi 442211dd7 (ver su fila). Al publicarse F-31: juntar NEXOCHAT, NOVEDADES (F-31 al historial; línea de F-86) y rev/*, con F-84 de B si ya la tiene. Chocará en NetBg.kt, net_link.js y net_relays.js. Antes, segunda lectura en frío solo de los arreglos
- SIGUIENTE, en la APK de F-86 si no la retrasa: PASO 1 de F-85 (contar identificaciones y duración de conexiones por relé) y lo que se mide primero en F-88 (velocidad y señal en cada cambio de red). Solo medir; valen sus filas en COLA_F, que cambiaron el 23-12
- DESPUÉS: F-87 (captura del aro neutro y tiempos por camino a coordinación ANTES de publicar), F-88 (reutiliza la petición de datos de NetDatos), F-85 paso 2 con los números del dueño, F-32; F-31b, baja
- D-22 Navidad: claude/d22-navidad 73ba411, verde; sin visto de Mau NO se publica. Falta NOVEDADES y rev/*
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Maven da 429: repetir gradle. Cola: worktree, `git fetch` y `git push` en comandos aparte
- zona.js: una a la vez, en segundo plano, SIN timeout corto y sin tocar el árbol (wdgrupo ~7 min). ble_relay.js y NetBg.kt: 999 líneas (tope 1000)
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta el sí del dueño por coordinación. SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F36-23dic, B en TANDAS; releva 23-12 06:15 UTC, tope de contexto) · sucesora: F37-23dic · F37-23dic abierta por coordinación 06:15 UTC
- F-84 LISTA en claude/f84-clave-miembro @ 0c8085afa (sale de NEXOCHAT anterior a F-23b). Verde: grupomiembro (con M8 nueva), las 10 vecinas y la JVM (920: 15 clases repetidas ya con builds/wip). La segunda lectura halló 1 grave, arreglado con roja; ESE arreglo (0c8085afa) no tiene lectura en frío.
- PRIMERO: merge de NEXOCHAT (3710, ya con F-23b) en la rama. Chocan groups.js y ble_receive.js; en group_claves.js `admite`, con la lista sin leer, una acción de grupo devuelve promesa: casarlo con la espera en disco de F-23b. Repetir grupomiembro, accionesgrupo, grupospisados y reacciongrupo; NOVEDADES; `subir.js revisar` cuando el turno quede libre (A sube F-31 antes).
- LUEGO: F-80b, a medias en claude/f82-reanuda @ 17c95d083, SIN correr nada; lo hecho y lo que falta (roja apertura.js, regla 6, pruebas viejas) está al final de su fila. La roja va antes: escribirla y verla roja sobre NEXOCHAT. Después F-82 (reanudar tras cerrar la app; causa en su fila), F-18 resto y F-84b.
- D-8b: comprobar que su APK salió y pasar la fila a hecha (rev/e58fb51 acabó verde).
- JVM en contenedor nuevo: antes de gradle, `bash tests/sim/build.sh wip` (sin eso caen 41 NetBg*). zona.js: una a la vez, en segundo plano. NetBg.kt, net_link.js, vault_messages.js y NexoBlePlugin.kt: 999 líneas (tope 1000).
- A: S-23dic-g session_011rdCWWg677nYKN5osH4p1y (F-86 toca NetBg.kt ~416, ~620, ~694, net_link.js ~168 y ~237, net_relays.js _dropSilent). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
