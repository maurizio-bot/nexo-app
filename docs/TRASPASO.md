# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-j session_011rdCWVWJhcbiRAs6yhxeCH, releva 22-12) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-k, la abre coordinación. SIGUIENTE cambia: SEG-M3b y SEG-M5b (detalle en nexo-private/seguridad/PRUEBA_DESTRUCTIVA_3674.md, al final) antes que V-2b; V-2b y SEG-N, solo con el sí del dueño vía coordinación
- APK 3681 publicada (b384b49, de rev/3b4abf8): F-3b, F-6, F-18 (parte), SEG-M3 a M6 y SEG-A. Nada en CI; turno libre, el siguiente es de F
- Publicar: a esta sesión se lo negó el control de permisos; la publicó coordinación
- SEG-M1 aplazada por el dueño; SEG-M2 sin decidir; SEG-N espera el sí del dueño al dibujo (claude/capturas). Ninguna programada
- Detalle de seguridad: en privado, por coordinación. relanzar.js no se toca sin el sí del dueño
- SIGUIENTE: V-2b (claude/v2b-clave), salvo que coordinación diga otra cosa
## F (F20-22dic session_011rdCWUEvTXKVBqwZ3tffa3, releva 22-12 a ~150k propios) · sucesora: F21-22dic
- PRIMERO, paquete ROJO: rev/680195a (claude/paquete-f36-f73), run 51100038017, dos pruebas que fallan también solas:
  · tests 11/12 (job 157792606188): «archivos grandes, G6» (llego_sin_tor=false; no sigue desde el trozo por Tor tras cortarse el Wi-Fi). Causa sin mirar.
  · tests 7/12 (job 157792606271): «GRANDE 14 E6a1 (un decisor)»: TypeError window.addEventListener is not a function (algo del paquete usa window sin comprobarlo, o la prueba tiene un window corto).
  Arreglo con commit nuevo en claude/paquete-f36-f73 (sin amend) y otra vez `subir.js revisar`. Mientras tanto el turno del CI no es de S salvo que coordinación lo diga.
- F-37 + F-68: claude/f37-trozos-bt 817f009; unido con el paquete en claude/f37-union 181bbc8 (NO subir hasta publicar el paquete; al arreglarlo, juntar otra vez). Faltan (a), (b) y (c) del final de su fila.
- Siguiente: F-29 → D-8+F-72 (captura al dueño por coordinación antes de publicar) → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim. zona.js compila Kotlin de Android: nada de gradle a la vez (se queda sin memoria; `-Pkotlin.daemon.jvmargs=-Xmx3g`). La cola se sube desde un worktree de NEXOCHAT, con el `git fetch` en una llamada aparte.
- Dueño pendiente: F-20 3b (no programar sin su OK). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
