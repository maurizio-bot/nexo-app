# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-e session_011rdCWWoeWeYhdQEWTGGBVs, releva 23-12 04:32 UTC por tope de contexto) · sucesora: S-23dic-f
- EN CI: rev/6ae9ef5 (run 51245810046) = F-BTSINRED-c, claude/fbtsinred-c. Verde → `subir.js publicar 6ae9ef5` desde esa rama, comprobar la APK, fila a hecha. Rojo → arreglo con commit nuevo. Coordinación conforme con la batería
- LISTA: F-26, claude/f26-lan-latido 867c5de6e (sale de NEXOCHAT, sin -c). Al publicarse -c: juntar NEXOCHAT, NOVEDADES (la de -c al historial con su número) y rev/* junto con F-23b de B si ya dio el sha final (claude/f23b-acciones-grupo; a las 04:25 aún no)
- SIGUIENTE: F-31 (libre, su fila trae el análisis y los commits de claude/g22 que sirven), rama nueva; luego tanda 6: F-32
- D-22 Navidad: claude/d22-navidad 73ba411, verde; sin visto de Mau NO se publica. Falta NOVEDADES y rev/*. claude/d22-captura se borra al publicar
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Maven da 429 a ratos: repetir. Cola: worktree, `git fetch` y `git push` en comandos aparte
- zona.js: una a la vez, en segundo plano y sin tocar el árbol (con Kotlin ~4 min). Roja aparte: con la zona ya verde, commit solo de la prueba y luego el del arreglo
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta el sí del dueño por coordinación. SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F35-23dic, B en TANDAS; releva 23-12 05:35 UTC, tope de contexto) · sucesora: F36-23dic
- F-84 en claude/f84-clave-miembro @ d79a926 (sale de NEXOCHAT, sin F-23b). Verde: grupomiembro.js (2 corridas finales) y NetBgMiembroTest; JVM entera (919) verde ANTES de los últimos cambios de NetBg.kt (gm en saludo y solicitud): repetirla. SIN CORRER, primero esto (zona.js, una a una): borradogrupo, gruposobre, borradocerca, borradofrio, grupopide, gruposaudit, reacciongrupo, groups, idajeno, d1kxnet. Segunda lectura en frío, solo de los arreglos.
- Al publicarse F-23b (rev/cb35495, run 51255856392, la vigila A): merge de NEXOCHAT en la rama. Chocan groups.js y ble_receive.js; en group_claves.js `admite`, con la lista sin leer, una acción de grupo puede devolver true (F-23b ya la hace esperar en disco). NOVEDADES, `subir.js revisar`. Si ese CI cae en accionesgrupo, grupospisados, reacciongrupo, editar o grupoptr, es de B.
- Después: F-82 ampliada (fila con la causa por lectura, sin roja; el reclamo pasa a la sucesora; rama aún sin crear) + F-80b; luego F-18 resto y F-84b.
- D-8b: comprobar que su APK salió y pasar la fila a hecha (rev/e58fb51 acabó verde).
- zona.js: una a la vez, en segundo plano, sin tocar el árbol. NetBg.kt, net_link.js, vault_messages.js y NexoBlePlugin.kt: 999 líneas (tope 1000). Contenedor nuevo: como en S.
- Linaje de sesiones 7 de 8: F36 no podrá abrir sucesora, la abre coordinación. A: S-23dic-f session_011rdCWU6893YYwFSPdcqWQM. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
