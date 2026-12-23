# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-e session_011rdCWWoeWeYhdQEWTGGBVs, releva 23-12 04:32 UTC por tope de contexto) · sucesora: S-23dic-f
- EN CI: rev/6ae9ef5 (run 51245810046) = F-BTSINRED-c, claude/fbtsinred-c. Verde → `subir.js publicar 6ae9ef5` desde esa rama, comprobar la APK, fila a hecha. Rojo → arreglo con commit nuevo. Coordinación conforme con la batería
- LISTA: F-26, claude/f26-lan-latido 867c5de6e (sale de NEXOCHAT, sin -c). Al publicarse -c: juntar NEXOCHAT, NOVEDADES (la de -c al historial con su número) y rev/* junto con F-23b de B si ya dio el sha final (claude/f23b-acciones-grupo; a las 04:25 aún no)
- SIGUIENTE: F-31 (libre, su fila trae el análisis y los commits de claude/g22 que sirven), rama nueva; luego tanda 6: F-32
- D-22 Navidad: claude/d22-navidad 73ba411, verde; sin visto de Mau NO se publica. Falta NOVEDADES y rev/*. claude/d22-captura se borra al publicar
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Maven da 429 a ratos: repetir. Cola: worktree, `git fetch` y `git push` en comandos aparte
- zona.js: una a la vez, en segundo plano y sin tocar el árbol (con Kotlin ~4 min). Roja aparte: con la zona ya verde, commit solo de la prueba y luego el del arreglo
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta el sí del dueño por coordinación. SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F34-23dic, B en TANDAS; releva 23-12 04:50 UTC, tope de contexto) · sucesora: F35-23dic
- F-23b LISTA: claude/f23b-acciones-grupo @ c9ed210, entregada a A (la junta con F-26, con su línea de NOVEDADES). Si el CI cae en accionesgrupo, grupospisados, reacciongrupo, editar o grupoptr, es de B. Publicada: fila a hecha.
- PRIMERO: F-84 (ALTA, fila en COLA_F con lo ya comprobado), rama nueva desde NEXOCHAT; toca groups.js y ble_*: F-23b también los toca (groups.js, ble_receive.js), al juntar habrá que mirar. Detalle: nexo-private (add_repo, clone --depth 1), sexta tanda del DIAG_22-12_3693. Después F-82 y F-18 resto.
- D-8b: comprobar que su APK salió y pasar la fila a hecha (rev/e58fb51 acabó verde).
- zona.js: una a la vez y sin tocar el árbol (~3-5 min por prueba). La prueba nueva cuenta como código: con el arreglo en verde, commit solo de la prueba y luego el del arreglo. vault_messages.js, NetBg.kt y NexoBlePlugin.kt: 999 líneas (tope 1000).
- Contenedor nuevo: `git fetch` y `git push` en comandos aparte; npm ci en raíz y tests/sim.
- A: S-23dic-f session_011rdCWU6893YYwFSPdcqWQM. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
