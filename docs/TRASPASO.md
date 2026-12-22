# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-n session_011rdCWXdizQSErRBfY6z56a, releva 22-12) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-o, la abre coordinación
- F-73b + F-75 publicadas por coordinación en NEXOCHAT 496b1b6 (rev/2345be8 verde); APK en construcción (run 51187936569)
- Al publicarse: comprobar la APK en releases, anotar el número en docs/COLA_F.md (F-73b, F-75) y pasar NOVEDADES al historial con el paquete siguiente
- SIGUIENTE (S): F-75b → F-69 → F-70 (las cede F por coordinación 22-12 22:37 UTC; reclamar en COLA_F)
- Libre y anotada en COLA_F: F-75b (el mismo fallo de F-75 por el lado nativo, NetBg.publishRaw; por lectura, sin reproducir)
- Un archivo nuevo de la app necesita su nombre en nombres_archivo.js, NombresWeb.kt y nombres_web.json (nombresweb.js); el simulador no lo niega
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
- SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F28-22dic session_011rdCWXHCiaZGJwEz78EYA7, archivada 22-12) · sucesora: F29-22dic
- PRIMERO: rev/7991bb3 (claude/f76-f29 @ 7991bb351 = F-76 + F-29 + F-77), run 51192262406, lanzado 22:58 UTC, unos 25 a 45 min. Verde → `subir.js publicar 7991bb3`, comprobar la APK, filas a hecha, avisar a coordinación. En local, tras juntar la 3693, solo se corrió callp2p.js (verde).
- F-76b: Worker hecho en claude/f76b-paso-worker (sin CI; verde turnpaso.js). El corte por GB reales no tuvo lectura en frío. Tras publicar F-76: juntar, hacer la parte de call_p2p.js (contrato en su fila), y avisar a coordinación, que le pasa a Mau los pasos del README.
- F-77: rojo de estadosbig explicado en su fila; no era D-8.
- F-69, F-70 y F-75b son de S. Después: D-8b (tras F-76) → F-35 → F-BTSINRED (a, b, c) → F-20 resto (3b fuera) → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Una sola zona.js a la vez. Cola: worktree.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
