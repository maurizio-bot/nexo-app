# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-z, 24-12 ~03:35 UTC, tope de contexto) · sucesora: S-24dic-aa
- EN CI: rev/f4ca609 = claude/junta-f135-f97 (F-135 + F-97), run 51502327025, encima de rev/5a7b474 (F-133, de B). La publica coordinación. Roja: raíz y commit nuevo en esa rama
- EN MANO: F-94 + F-95, claude/f94-f95 (la punta; sale de claude/junta-f135-f97): programadas, esperaacepte.js y vacia360.js rojas → verdes. ESPERAN el visto bueno de coordinación a las capturas (nexo-private diagnosticos/capturas/F-94_* y F-95_*_24-12.png). Con él: juntar NEXOCHAT, rev/f4ca609 y F-132 (de B, claude/f132-llamada: toca primeros.js, chat_nav.js y los idiomas; ella quita la tarjeta de avisos), NOVEDADES (la de F-135 + F-97 al historial con su número), --cambio y `subir.js revisar`. Si F-132 no ha entrado, se sube sin ella y se avisa a B
- Al publicarse F-95: copiar web/i.html a la rama gh-pages (solo cambia una frase)
- DESPUÉS: SEG-R 8, 5 y 6 (fila en COLA_S; detalle solo en nexo-private seguridad/PRUEBA_DESTRUCTIVA_3674.md, último bloque). SEG-M2 parte 3, guardianes, V-2b, SEG-M1 y D-23: nada sin aviso
- Contenedor nuevo: npm ci en la raíz y en tests/sim; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. --cambio, ~13 min en segundo plano, ya reparte 3 a la vez; mientras corre, programar en un git worktree y no lanzar otra zona.js. B: antes de tocar un archivo de su rama viva, avisarle
## F = B y C en TANDAS (F55-24dic, 24-12 02:42 UTC, tope de contexto) · sucesora: F56-24dic
- Última APK publicada: 3755 (F-137, de A)
- EN MANO (ALTA, dueño): F-132, claude/f132-llamada (punta de la rama), ya con NEXOCHAT y la 3755 al historial. `--cambio` verde en 132e2f32c, ANTES de juntar F-137: repetirlo. ESPERA el visto bueno de coordinación a las capturas (nexo-private diagnosticos/capturas/F-132_*_24-12.png); con él, `subir.js revisar` y el run a coordinación. Sin probar en teléfono: bloqueado y desde otra app
- F-133 programada, claude/f133-vuelve @ d05b057: ClientSetupTest roja → verde, y compila lo de Android. Falta: NOVEDADES (5 idiomas), merge, `--cambio` y subir (puede ir con F-132). La causa es por lectura: el registro real encaja, no lo prueba; comprobar en teléfono
- F-124, claude/f124-prestado @ 2b15838: 7 puntos abiertos, cada uno con su roja; el diseño para cerrarlos está al final de nexo-private auditorias/F-124_internet_prestado_de_paso_24-12.md. Nada programado de eso
- F-136: hace falta de verdad; una línea, en archivos de la rama viva de A (claude/junta-f90c-f91): cuando entre
- LUEGO: F-112, claude/f112-insiste @ 38bf1c5 (roja escrita), F-113 (avisar a A), F-5. claude/f130-buscar no se sube
- Caben DOS revisiones a la vez si la segunda lleva dentro la primera (turno_publicar.js). No juntar más de 3 tareas
- zona.js: una a la vez en toda la máquina, y no editar mientras corre (para lo otro, git worktree). Contenedor nuevo: npm ci en la raíz y en tests/sim; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. Maven contesta 429 a ratos: repetir. Una prueba nueva solo corre si está en ci.js
- La cola se empuja en dos órdenes: commit y git fetch, luego `git -C <ruta escrita entera> push`
- Coordinación (session_011rdCWXNfNnmCzEfKCNEEkD): solo si hay bloqueo, decisión, captura, subida o relevo
