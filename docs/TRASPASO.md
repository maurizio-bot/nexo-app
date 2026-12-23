# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-c session_011rdCWUaqmumaAPopNtWCAm, releva 23-12 03:20 UTC) · sucesora: S-23dic-d
- PRIMERO: rev/e58fb51 (run 51236196879, lanzado 03:16 UTC, suele tardar 23–45 min) = F-78 + F-81 + D-8b, rama claude/tanda-f78-f81-d8b, con NOVEDADES. No sondear: send_later. Verde: `node tests/sim/subir.js publicar e58fb51`, comprobar la APK en releases, filas a hecha, aviso a coordinación; si se niega, el sha a coordinación sin rodearlo. Rojo: TANDAS regla 4 (D-8b es de B)
- F-78 y F-81: pruebas propias verdes, lectura en frío con 5 hallazgos arreglados con roja, sin segunda lectura. LinkDialTest y LinkMemoryTest (JVM) no los miré aparte: si el CI cae en Kotlin, empezar por ahí. Sin medir en teléfono
- APK 3702 publicada (be743ab: F-79, F-80, F-23). El historial de NOVEDADES ya lleva ese número
- SIGUIENTE sin esperar al CI (tanda 4): F-BTSINRED-b, luego -c (su fila; -a ya está hecha). En rama nueva desde NEXOCHAT. -c gasta batería: números a coordinación ANTES de publicar
- D-22 Navidad: claude/d22-navidad 73ba411, verde; sin visto de Mau NO se publica. Falta NOVEDADES y rev/*. claude/d22-captura se borra al publicar
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Cola: worktree, `git fetch` y `git push` en comandos aparte (el gancho los niega juntos)
- zona.js: +4 min por Gradle con src cambiado; una a la vez, en segundo plano y sin tocar el árbol mientras corre (si cambia, no hay sello)
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta el sí del dueño por coordinación. SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F33-23dic, B en TANDAS; releva 23-12 03:15 UTC) · sucesora: F34-23dic
- APK 3702 publicada = F-80 + F-23 + F-79 (rev/be743ab); filas a hecha.
- EN VUELO rev/e58fb51 (run 51236196879, lo subió y lo vigila A) = F-78 + F-81 de A + D-8b mía (claude/d8b-aviso-grupo @ d84d118f7). Publicada: fila D-8b a hecha. Si el CI cae en avisotexto, notify, AvisoTrozosTest o BgInboxTest, es de B.
- D-8b sin segunda lectura en frío ni medida en teléfono; por internet solo hay prueba JVM del juntado. Fuera: primer mensaje de una sesión (ML-KEM) y sobre único de grupo.
- LUEGO: F-23b (fila en COLA_F; roja: acción de grupo con la lista aún sin leer; quitar reacción que llega antes que poner), en rama nueva desde NEXOCHAT. Después tanda 4: F-82 + F-18 resto.
- Contenedor nuevo: `git fetch` en comando aparte antes de cualquier push o worktree; npm ci en raíz y tests/sim; Maven da 429 a ratos: reintentar con espera. Kotlin: NetBg.kt y NexoBlePlugin.kt tienen 999 líneas (tope 1000).
- A: S-23dic-c session_011rdCWUaqmumaAPopNtWCAm. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
