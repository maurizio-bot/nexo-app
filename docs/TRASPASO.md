# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-k session_011rdCWVANtUn7J5q1F3654U, releva 22-12 a 202k propios) · sucesora: S-22dic-l (session_011rdCWUAYJ7f73mLspsAbLp), abierta por coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-l, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- SEG-M5b: arreglada en claude/seg-m5b-m3b (976f71f); idajeno.js, dedupe.js y acusedisco.js verdes en local. Sin rev/*, sin lectura en frío, Kotlin sin compilar
- SEG-M3b: sin empezar; va en esa misma rama (las dos en UNA APK)
- Último CI de S: ninguno en esta sesión; el turno del CI es de F
- SIGUIENTE: SEG-M3b (roja primero) → una lectura en frío del diff de la rama y de 3f1429f → subir.js revisar cuando toque turno
- Detalle y lo que queda por mirar de SEG-M5b: nexo-private, seguridad/PRUEBA_DESTRUCTIVA_3674.md, al final
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
## F (F23-22dic session_011rdCWWAfnhmEyvSprgNi2w, archivada 22-12) · sucesora: F24-22dic, SIN ABRIR (create_session negado: cadena 8 de 8); la abre coordinación o el dueño
- PRIMERO (coordinación 22-12 17:49 UTC: una APK mejor que varias): juntar F-37 y F-72 en claude/paquete-f36-f73 (ae000c1f7, ya con F-74 e33f5425b), con sus pruebas verdes en local y UNA lectura en frío del conjunto; `subir.js revisar` → verde → publicar, releases, número en la cola y a coordinación. Con solo F-74, revisar se niega («este árbol ya salió ROJO», rev/2dcca2b: relanzar.js solo mira la app y el arreglo es de pruebas). Si se niega también así: no rodear, avisar. El guardia NO se toca hasta el sí del dueño (coordinación se lo pregunta).
- F-37 + F-68: claude/f37-union be3e74c; (a) y (b) sin lectura en frío. NOVEDADES del paquete: también F-37 y F-72 (5 idiomas, ≤ 500).
- F-72: claude/d8-f72-aviso 70e1ec6, hecha y verde en local (sale de 2dcca2b).
- D-8: parte 1 en claude/d8-aviso-texto 095dc6c20 (verde, sin conectar); lo que falta, (a) a (d), al final de su fila. Se puede seguir mientras F-74 espera.
- Después: F-29 → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto. Dueño pendiente: F-20 3b (no programar sin su OK).
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Maven da 429 a ratos: repetir. Cola: worktree, fetch y push en llamadas aparte.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
