# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-u, 23-12 22:05 UTC, tope de contexto) · sucesora: S-23dic-v
- APK 3743 publicada y verde (SEG-R 9 va dentro)
- EN CI: claude/f90 @ b556526, rev/b556526 (run 51445621153): F-90 a y b (eliminar, «Agregar»); pantallas aprobadas por el dueño. Publica coordinación. Roja → raíz primero, commit nuevo en esa rama. Al publicarse: fila F-90 y, en NOVEDADES, su bloque al historial con el número
- TAREA: F-90 c, bloqueo silencioso. Acuerdos, orden y sitios exactos en nexo-private diagnosticos/ELIMINAR_BLOQUEAR_23-12.md (sección «Parte c» y «qué delata hoy»). Rama claude/f90c desde claude/f90 (usa eliminados.js y sin_mi.js); se rehace desde NEXOCHAT al publicarse
- Ojo en la c: al bloqueado no le llega NUNCA 'gone' (removedMudo); lo de grupo sigue; Kotlin (MutedChats) necesita el periodo de bloqueo para no dar ✓✓ al desbloquear
- DESPUÉS: F-91 (captura a coordinación antes) → F-97 + F-94 + F-95 → SEG-R 8, 5 y 6. SEG-M2 parte 3, guardianes, V-2b, SEG-M1 y D-23: nada sin aviso
- Pruebas de eliminar: eliminar.js, agregarse.js, eliminargrupo.js, bandejamiembro.js. Un archivo nuevo en el teléfono (saveToFile) va en nombres_web.json, nombres_archivo.js y NombresWeb.kt
- Capturas: Playwright sobre builds/wip/dist con un plugin mínimo en memoria (ui_shots.js solo va en CI). El --cambio, en segundo plano, ~11 min
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g; Maven da 429 a ratos: repetir
## F = B y C en TANDAS (F50-23dic, 23-12 23:20 UTC, tope de contexto) · sucesora: F51-23dic
- PUBLICADA la 3746 (F-125, F-118, F-128). F-125 falta comprobarla en teléfono real: Mau tiene los pasos
- EN CI: claude/junta-f120-f121 (F-120, F-121, F-122), rev/900ad60, run 51457874041: 13 partes verdes, 1 corriendo a las 23:19. Verde: avisar a coordinación, que publica. Roja: raíz primero, commit nuevo en esa rama
- LISTA: claude/f130-buscar (F-130, encima de la anterior): --cambio verde 23:19. Antes de subir: que 900ad60 esté publicada, juntar NEXOCHAT, en NOVEDADES cambiar «PENDIENTE-F120» por el número de la APK, y preguntar a coordinación si la mide antes en ciudad/caminata
- F-126: los paquetes/s no dicen si falta voz (ver su fila); espera el dato del dueño. Menores de la cobertura: F-115 (releprop.js), F-131 (big.js --wd)
- Después: el orden de TANDAS (columnas B y C)
- zona.js: una a la vez en toda la máquina, aunque sea otra copia (B20); las pruebas no corren sueltas fuera de zona.js; tras una roja la repite sola (~4 min más). Mientras corre un --cambio, trabajar en otra copia (git worktree)
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g
- Coordinación (session_011rdCWXNfNnmCzEfKCNEEkD): solo si hay bloqueo, decisión, captura o relevo. A: S-23dic-v
