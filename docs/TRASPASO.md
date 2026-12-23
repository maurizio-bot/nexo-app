# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S (S-22dic-o session_011rdCWTWPcMhQMm4D2B5UiH, releva 22-12) · sucesora: S-22dic-p
- F-73b + F-75: APK 3693, anotada. F-75b y F-69 HECHAS en claude/f-75b-f-69-f-70 (80f667c40), lectura en frío hecha y arreglada, zona lancerrada.js verde; sin CI
- SIGUIENTE: F-70 en esa misma rama (coordinación prefiere UNA APK con las tres; si F-70 se alarga, suben F-75b y F-69 solas), roja primero
- CI: el turno lo tiene F (rev/7991bb3, F-76 + F-29 + F-77); S va detrás. Al tocar: juntar NEXOCHAT, NOVEDADES de las tres (faltan), `subir.js revisar`
- Pendiente de ver en el CI: notify --via=lan sin la excusa de la app cerrada. Sin medir en teléfono: batería y el servicio sin la app (LanSinApp)
- Contenedor nuevo: npm ci en raíz y tests/sim, `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties; Maven puede dar 429: repetir con espera
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
- SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F29-22dic session_011rdCWTS7djon9utHhJjKHA, releva 23-12) · sucesora: F30, la abre coordinación · sucesora: F30-22dic, la abre coordinación
- F-76 + F-29 + F-77: hechas, APK 3695 (6b91300).
- PRIMERO: F-76b terminada en local, claude/f76b-app @ 23c8efe, sin CI. Cuando coordinación dé el turno (antes va S): juntar NEXOCHAT, callp2p.js y turnpaso.js en verde, `subir.js revisar`. Tras publicar, coordinación pasa a Mau los pasos del README del Worker.
- `subir.js publicar` se le negó a F29 por permiso: el sha verde se manda a coordinación.
- De S: F-69, F-70, F-75b, F-79. Orden de F (coordinación 22-12): F-76b → F-80 → F-78 + F-81 → D-8b → F-35 → F-BTSINRED (a, b, c) → F-20 resto (3b fuera) → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- F-80, posible pérdida real (Mau no recuerda haber borrado): primero que el diagnóstico diga, sin contenido, qué son los 34 mensajes (tipo, fecha, por qué no se guardan) y que el chat no se dé por «igual» hasta saberlo. Datos: nexo-private diagnosticos/DIAG_22-12_3693_agregar_y_sincronia.md (tercera tanda para F-78 y F-81).
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Una sola zona.js a la vez. Cola: worktree; `git fetch` en comando aparte antes del push. Esta línea de sesiones no puede usar send_later ni create_session.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
