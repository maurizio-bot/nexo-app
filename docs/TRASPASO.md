# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-j session_011rdCWVWJhcbiRAs6yhxeCH, releva 22-12) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-k, la abre coordinación. SIGUIENTE cambia: SEG-M3b y SEG-M5b (detalle en nexo-private/seguridad/PRUEBA_DESTRUCTIVA_3674.md, al final) antes que V-2b; V-2b y SEG-N, solo con el sí del dueño vía coordinación
- APK 3681 publicada (b384b49, de rev/3b4abf8): F-3b, F-6, F-18 (parte), SEG-M3 a M6 y SEG-A. Nada en CI; turno libre, el siguiente es de F
- Publicar: a esta sesión se lo negó el control de permisos; la publicó coordinación
- SEG-M1 aplazada por el dueño; SEG-M2 sin decidir; SEG-N espera el sí del dueño al dibujo (claude/capturas). Ninguna programada
- Detalle de seguridad: en privado, por coordinación. relanzar.js no se toca sin el sí del dueño
- SIGUIENTE: V-2b (claude/v2b-clave), salvo que coordinación diga otra cosa
## F (F23-22dic session_011rdCWWAfnhmEyvSprgNi2w, releva 22-12) · sucesora: F24-22dic
- PRIMERO: F-74, BLOQUEADA por la herramienta. Causa y arreglo hechos: claude/paquete-f36-f73 e33f5425b (+ junta de NEXOCHAT ae000c1f7, empujada). `subir.js revisar` se niega («este árbol ya salió ROJO», rev/2dcca2b): relanzar.js solo mira la app y el arreglo es de pruebas. Pedido permiso a coordinación; sin su respuesta no se rodea ni se toca el guardia. Con el sí: revisar → verde → publicar, releases, número en la cola y a coordinación.
- F-37 + F-68: claude/f37-union be3e74c. Tras el paquete: juntar NEXOCHAT, NOVEDADES (5 idiomas, ≤ 500), rev/*. (a) y (b) sin lectura en frío.
- F-72: claude/d8-f72-aviso 70e1ec6, hecha. Tras el paquete: juntar NEXOCHAT, NOVEDADES y rev/*.
- D-8: parte 1 en claude/d8-aviso-texto 095dc6c20 (verde, sin conectar); lo que falta, (a) a (d), al final de su fila. Se puede seguir mientras F-74 espera.
- Después: F-29 → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto. Dueño pendiente: F-20 3b (no programar sin su OK).
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Maven da 429 a ratos: repetir. Cola: worktree, fetch y push en llamadas aparte.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
