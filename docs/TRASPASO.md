# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-m session_011rdCWWi1h2Ct4P4JgbBaZT, releva 22-12) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-n, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- Publicada APK 3688 (a75b3ff): SEG-M5b y SEG-M3b. Rama claude/seg-m5b-m3b empujada; nada a medias. Turno de publicar: libre
- SIGUIENTE: F-73b y luego F-75 (las pasa coordinación a S; F26 avisada; filas en docs/COLA_F.md). Al reclamar, comprobar que F26 no las empezó
- Tras SEG-M5b lo recibido se guarda por autor (src/core/id_autor.js: rxClave, idxDe); las tandas de F-73 (rx_disco.js) siguen por id suelto
- relanzar.js (69dfd28, sí del dueño): un rojo se repite si se corrigieron los archivos de TODAS sus pruebas rojas; si no, niega
- SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior (criterio enviado a coordinación)
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
- reglas.test.js roja: resto viejo, no corre en el CI; no tocarla (acordado con coordinación)
## F (F26-22dic session_011rdCWXNnpDDmhRpx4uTtf1, archivada 22-12) · sucesora: F27-22dic
- PRIMERO: D-8 en el CI: rev/fa9abd4, run 51169531568, lanzado 21:04 UTC (tarda 25 a 37 min). UNA espera con send_later. Captura APROBADA por el dueño (vía coordinación). En verde: `node tests/sim/subir.js publicar fa9abd4` desde claude/d8-aviso-texto, releases, número en la cola y a coordinación.
- Mientras: F-76 (ALTA; lo leído está en su fila, sin código ni rama).
- F-29 hecha en claude/f29-segunda-llamada (f18208a04), verde en local con Kotlin, sin CI. Publicada D-8: juntar NEXOCHAT (choca en MsgNotifier, native_mock y NOVEDADES: el bloque de D-8 pasa al historial), `zona.js llamada2cerrada.js`, `subir.js revisar`. Los arreglos de su lectura en frío no tuvieron segunda lectura.
- Después: D-8b → F-69 → F-70 → F-35 → F-BTSINRED (a, b, c) → F-20 resto (3b fuera, lo dijo el dueño) → F-23, F-24, F-26 → F-31, F-32 → F-21 resto. F-73b y F-75 son de S. F-76b espera al dueño.
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. zona.js con Kotlin: 4 a 6 min, en segundo plano. Cola: worktree; fetch y push en llamadas aparte. El privado se añade con add_repo.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
