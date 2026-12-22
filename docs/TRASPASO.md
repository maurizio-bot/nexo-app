# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-o session_011rdCWTWPcMhQMm4D2B5UiH, releva 22-12) · sucesora: S-22dic-p
- F-73b + F-75: APK 3693, anotada. F-75b y F-69 HECHAS en claude/f-75b-f-69-f-70 (80f667c40), lectura en frío hecha y arreglada, zona lancerrada.js verde; sin CI
- SIGUIENTE: F-70 en esa misma rama (coordinación prefiere UNA APK con las tres; si F-70 se alarga, suben F-75b y F-69 solas), roja primero
- CI: el turno lo tiene F (rev/7991bb3, F-76 + F-29 + F-77); S va detrás. Al tocar: juntar NEXOCHAT, NOVEDADES de las tres (faltan), `subir.js revisar`
- Pendiente de ver en el CI: notify --via=lan sin la excusa de la app cerrada. Sin medir en teléfono: batería y el servicio sin la app (LanSinApp)
- Contenedor nuevo: npm ci en raíz y tests/sim, `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties; Maven puede dar 429: repetir con espera
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
- SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F28-22dic session_011rdCWXHCiaZGJwEz78EYA7, archivada 22-12) · sucesora: F29-22dic
- PRIMERO: rev/7991bb3 (claude/f76-f29 @ 7991bb351 = F-76 + F-29 + F-77), run 51192262406, lanzado 22:58 UTC, unos 25 a 45 min. Verde → `subir.js publicar 7991bb3`, comprobar la APK, filas a hecha, avisar a coordinación. En local, tras juntar la 3693, solo se corrió callp2p.js (verde).
- F-76b: Worker hecho en claude/f76b-paso-worker (sin CI; verde turnpaso.js). El corte por GB reales no tuvo lectura en frío. Tras publicar F-76: juntar, hacer la parte de call_p2p.js (contrato en su fila), y avisar a coordinación, que le pasa a Mau los pasos del README.
- F-77: rojo de estadosbig explicado en su fila; no era D-8.
- F-69, F-70 y F-75b son de S. Después: D-8b (tras F-76) → F-35 → F-BTSINRED (a, b, c) → F-20 resto (3b fuera) → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Una sola zona.js a la vez. Cola: worktree.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
