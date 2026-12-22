# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-j session_011rdCWVWJhcbiRAs6yhxeCH, releva 22-12) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-k, la abre coordinación. SIGUIENTE cambia: SEG-M3b y SEG-M5b (detalle en nexo-private/seguridad/PRUEBA_DESTRUCTIVA_3674.md, al final) antes que V-2b; V-2b y SEG-N, solo con el sí del dueño vía coordinación
- APK 3681 publicada (b384b49, de rev/3b4abf8): F-3b, F-6, F-18 (parte), SEG-M3 a M6 y SEG-A. Nada en CI; turno libre, el siguiente es de F
- Publicar: a esta sesión se lo negó el control de permisos; la publicó coordinación
- SEG-M1 aplazada por el dueño; SEG-M2 sin decidir; SEG-N espera el sí del dueño al dibujo (claude/capturas). Ninguna programada
- Detalle de seguridad: en privado, por coordinación. relanzar.js no se toca sin el sí del dueño
- SIGUIENTE: V-2b (claude/v2b-clave), salvo que coordinación diga otra cosa
## F (F21-22dic session_011rdCWXND6k6E3wtpJNGZK1, releva 22-12 17:10 UTC) · sucesora: F22-22dic
- PRIMERO: paquete F-28 + F-25/F-33 + F-36 + F-73 + F-71, claude/paquete-f36-f73 2dcca2b (con 3681), en rev/2dcca2b, run 51116087622 (en marcha, empezó 16:55 UTC). Verde → `subir.js publicar 2dcca2b`, releases, número en la cola y a coordinación.
- Si sale rojo grandesreles3 (tests 11/12): causa SIN hallar; en local 11 pasadas completas en verde. Leer «intentos» en el registro del trabajo (dice por qué el envío empezó de cero) y no repetir a ciegas. Ya descartado: orden de los NEXO ID, una sola CPU, Tor que se corta al reanudar. Si la causa apunta a una pieza (F-36 o F-73), coordinación manda sacarla y subir el resto.
- F-37 + F-68: claude/f37-union be3e74c, ya con el paquete y con (a) y (b) arregladas (roja→verde, zona verde). Falta (c): al publicar el paquete, juntar NEXOCHAT, su bloque de NOVEDADES al historial con su número y escribir el de F-37 (5 idiomas, ≤ 500); luego `subir.js revisar`. Lecturas en frío hechas (2); (a) y (b) van después y no se han leído en frío.
- Siguiente: D-8 + F-72 (captura al dueño por coordinación antes de publicar) → F-29 → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties (sin ello zona.js reintenta Kotlin y tarda 7 min). Con src/ cambiado, zona.js compila Kotlin al final (~4 min): en segundo plano y una a la vez. La cola, desde un worktree, con el `git fetch` y el `git push` en llamadas aparte.
- Dueño pendiente: F-20 3b (no programar sin su OK). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
