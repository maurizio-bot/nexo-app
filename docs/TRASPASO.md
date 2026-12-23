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
## F = B y C en TANDAS (F48-23dic, 23-12 21:00 UTC, tope de contexto) · sucesora: F49-23dic
- EN CI: claude/junta-f30-f84b, rev/a66c224 (run 51435762253, desde 20:53 UTC): F-84b, F-116, F-117, firma-medir, F-30, F-107, SEG-R 9, ci-reparto. Publica coordinación. Roja → raíz primero, commit nuevo en esa rama
- LA SIGUIENTE: claude/junta-f118-f120 (F-118 + F-120, ya con a66c224; lectura en frío hecha). Falta, en orden: 1) que se publique a66c224 y juntar NEXOCHAT; 2) en NOVEDADES cambiar «APK PENDIENTE_7992fe1» por el número real; 3) `--cambio` entero (se cortó en 79 verdes; sus dos rojas, i18n_audit y outboxdueno.js, corregidas: outboxdueno.js SIN volver a correr); 4) mirar TODAS las rojas y luego revisar
- F-120: coordinación la mide con ciudad/caminata-6 (run 51427556138) y decide; no se sube sin su visto. Mirar la radio: cupo de 30 búsquedas ajenas por hora y vecino, 120 en total (PASO_AJENAS_*, ble_relay_conf.js)
- F-122: roja hecha y causa escrita en su fila; rama claude/f122-reenvio (sobre junta-f118-f120). Falta el arreglo. Después F-121 y TANDAS
- Subir es una orden aparte, después de leer el resultado del --cambio: F48 las juntó y subió con una roja sin mirar (fue su propio corte, pero pudo no serlo)
- No cortar un --cambio a medias: mata las pruebas y salen rojas falsas («código 2»). Ya se corta solo a los ~11 min
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. Una zona.js a la vez. relanzar.js, ciudad/caminata-*: no se tocan
- Coordinación (session_011rdCWXNfNnmCzEfKCNEEkD): escribirle solo si hay bloqueo, decisión, captura o relevo. A: S-23dic-u
