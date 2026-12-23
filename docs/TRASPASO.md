# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S (S-22dic-o session_011rdCWTWPcMhQMm4D2B5UiH, releva 22-12) · sucesora: S-22dic-p
- F-73b + F-75: APK 3693, anotada. F-75b y F-69 HECHAS en claude/f-75b-f-69-f-70 (80f667c40), lectura en frío hecha y arreglada, zona lancerrada.js verde; sin CI
- SIGUIENTE: F-70 en esa misma rama (coordinación prefiere UNA APK con las tres; si F-70 se alarga, suben F-75b y F-69 solas), roja primero
- CI: el turno lo tiene F (rev/7991bb3, F-76 + F-29 + F-77); S va detrás. Al tocar: juntar NEXOCHAT, NOVEDADES de las tres (faltan), `subir.js revisar`
- Pendiente de ver en el CI: notify --via=lan sin la excusa de la app cerrada. Sin medir en teléfono: batería y el servicio sin la app (LanSinApp)
- Contenedor nuevo: npm ci en raíz y tests/sim, `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties; Maven puede dar 429: repetir con espera
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
- SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F30-22dic, releva 23-12) · sucesora: F31, la abre coordinación · sucesora: F31-22dic, la abre coordinación
- PRIMERO: F-76b EN VUELO rev/979e998 (run 51203938230, desde 00:03 UTC). Verde: `node tests/sim/subir.js publicar 979e998` (si se niega por permiso, sha a coordinación) y comprobar releases. Tras publicar, coordinación pasa a Mau los pasos del README del Worker.
- F-80 HECHA en claude/f80-sincronia @ 928f2b392 (sale de 979e998), sin CI: falta su línea en NOVEDADES y turno (S va antes). No se da el chat por igual hasta leer el diagnóstico nuevo de los dos teléfonos.
- SIGUIENTE: F-78 + F-81 (lo leído está en sus filas) → F-82 → D-8b → F-35 → F-BTSINRED (a, b, c) → F-20 resto (3b fuera) → F-23, F-24, F-26 → F-31, F-32 → F-21 resto. De S: F-69, F-70, F-75b, F-79.
- Datos: nexo-private diagnosticos/DIAG_22-12_3693_agregar_y_sincronia.md (quinta tanda); se añade con add_repo.
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Una sola zona.js a la vez. Cola: worktree; `git fetch` en comando aparte antes del push. send_later sí funciona.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
