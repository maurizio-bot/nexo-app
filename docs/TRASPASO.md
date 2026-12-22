# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-j session_011rdCWVWJhcbiRAs6yhxeCH, releva 22-12) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-k, la abre coordinación. SIGUIENTE cambia: SEG-M3b y SEG-M5b (detalle en nexo-private/seguridad/PRUEBA_DESTRUCTIVA_3674.md, al final) antes que V-2b; V-2b y SEG-N, solo con el sí del dueño vía coordinación
- APK 3681 publicada (b384b49, de rev/3b4abf8): F-3b, F-6, F-18 (parte), SEG-M3 a M6 y SEG-A. Nada en CI; turno libre, el siguiente es de F
- Publicar: a esta sesión se lo negó el control de permisos; la publicó coordinación
- SEG-M1 aplazada por el dueño; SEG-M2 sin decidir; SEG-N espera el sí del dueño al dibujo (claude/capturas). Ninguna programada
- Detalle de seguridad: en privado, por coordinación. relanzar.js no se toca sin el sí del dueño
- SIGUIENTE: V-2b (claude/v2b-clave), salvo que coordinación diga otra cosa
## F (F22-22dic session_011rdCWWVVNLman3btSP9LJi, releva 22-12) · sucesora: F23-22dic
- PRIMERO: F-74. Paquete F-28 + F-25/F-33 + F-36 + F-73 + F-71 (claude/paquete-f36-f73 2dcca2b, con 3681): rev/2dcca2b ROJO, run 51116087622, solo pressall.js (parte 10); grandesreles3 pasó. Causa SIN demostrar: lo sabido está en la fila F-74. Arreglo en commit nuevo sin amend → `subir.js revisar` → verde → publicar, releases, número en la cola y a coordinación.
- F-37 + F-68: claude/f37-union be3e74c, con (a) y (b) arregladas. Falta (c): al publicar el paquete, juntar NEXOCHAT, su bloque de NOVEDADES al historial con su número y escribir el de F-37 (5 idiomas, ≤ 500); luego `subir.js revisar`. (a) y (b) no se han leído en frío.
- F-72: claude/d8-f72-aviso 70e1ec6, hecha y verde en local (sale de 2dcca2b). Tras el paquete: juntar NEXOCHAT, NOVEDADES y a su rev/*.
- D-8: sin programar; diseño comprobado en su fila. Necesita F-72 publicada, lectura en frío y captura al dueño por coordinación antes de publicar.
- Después: F-29 → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto. Dueño pendiente: F-20 3b (no programar sin su OK).
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Una prueba nueva no corre en zona.js hasta darla de alta en ci.js. La cola, desde un worktree, con `git fetch` y `git push` en llamadas aparte.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
