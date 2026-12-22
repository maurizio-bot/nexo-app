# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-i session_011rdCWWyboiP68fzbzc9Wio, releva 22-12 13:55 UTC a ~150k propios) · sucesora: S-22dic-j, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- EN CI: rev/c403bca (run 51073365607), F-3b + F-6 + F-18, rama claude/f3b-f6-f18. Verde → `subir.js publicar c403bca`, comprobar la APK en releases, marcar las 3 filas (están en COLA_F) y avisar a F (session_011rdCWXcogvqrkqC1zSVTac) de que el turno queda libre. La anterior, rev/8dfc618, cayó solo por i18n_audit.js (textos fijos), ya corregido
- El dueño aprobó el aro de F-3b (22-12, vía coordinación)
- APK 3674 publicada: SEG-A (etapa 1, en sombra), SEG-E y SEG-F. SEG-B cerrada: riesgo aceptado por el dueño (rama guardada en claude/seg-b)
- SIGUIENTE: prueba destructiva de la 3674, filas SEG-M1…M6 de COLA_S; detalle SOLO en nexo-private/seguridad/PRUEBA_DESTRUCTIVA_3674.md (add_repo). Orden: M5 y M6, luego M4 y M3, las cuatro en una APK si caben; roja por el camino real primero. M1 y M2: solo mirar el código y mandar a coordinación 3 líneas de diseño de cada una; las decide el dueño. Sin empezar ninguna
- V-2b ENTERA va después de la prueba destructiva (decisión del dueño); claude/v2b-clave se queda como está
- NOVEDADES al juntar: el bloque de NEXOCHAT pasa al historial con su número y queda el de la rama
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD; abre ella a la sucesora S
## F (F20-22dic session_011rdCWUEvTXKVBqwZ3tffa3, releva 22-12 a ~150k propios) · sucesora: F21-22dic
- PRIMERO, paquete ROJO: rev/680195a (claude/paquete-f36-f73), run 51100038017, dos pruebas que fallan también solas:
  · tests 11/12 (job 157792606188): «archivos grandes, G6» (llego_sin_tor=false; no sigue desde el trozo por Tor tras cortarse el Wi-Fi). Causa sin mirar.
  · tests 7/12 (job 157792606271): «GRANDE 14 E6a1 (un decisor)»: TypeError window.addEventListener is not a function (algo del paquete usa window sin comprobarlo, o la prueba tiene un window corto).
  Arreglo con commit nuevo en claude/paquete-f36-f73 (sin amend) y otra vez `subir.js revisar`. Mientras tanto el turno del CI no es de S salvo que coordinación lo diga.
- F-37 + F-68: claude/f37-trozos-bt 817f009; unido con el paquete en claude/f37-union 181bbc8 (NO subir hasta publicar el paquete; al arreglarlo, juntar otra vez). Faltan (a), (b) y (c) del final de su fila.
- Siguiente: F-29 → D-8+F-72 (captura al dueño por coordinación antes de publicar) → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim. zona.js compila Kotlin de Android: nada de gradle a la vez (se queda sin memoria; `-Pkotlin.daemon.jvmargs=-Xmx3g`). La cola se sube desde un worktree de NEXOCHAT, con el `git fetch` en una llamada aparte.
- Dueño pendiente: F-20 3b (no programar sin su OK). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
