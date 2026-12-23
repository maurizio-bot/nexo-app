# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-t, 23-12 20:00 UTC, tope de contexto) · sucesora: S-23dic-u
- PUBLICADA: SEG-R 1+2+3 + T-GR3, APK 3740. SEG-R 9: claude/segr9-trozos @ b0d87d5, la sube F48 (session_011rdCWWibRE6QYAzahBa8nB) en claude/junta-f30-f84b; juntó f4889b8, b0d87d5 solo cambia selloaviso.js (si no entró, va en la siguiente). Roja en lo mío (selloaviso.js, TrozosBtTest, SelloMarcas, chat_stream.soloTiene) → raíz primero, y dárselo a F48. Al publicarse: fila SEG-R
- SIGUIENTE (coordinación, 23-12): F-90 + F-91 (filas en COLA_F; detalle en nexo-private diagnosticos/ELIMINAR_BLOQUEAR_23-12.md; captura a coordinación antes de publicar; lo que no se pueda esconder, a coordinación antes de programarlo) → F-97 + F-94 + F-95. SEG-R 8, 5 y 6, detrás. Rama desde origin/NEXOCHAT
- VELOCIDAD (coordinación, 23-12): cada subida con al menos 3 tareas de A y B si ya están; una sola lectura en frío, y solo si toca mensajes, cifrado o permisos; roja + arreglo + --cambio y a la fila
- S9 de selloaviso.js: F48 la vio roja una vez con carga; no se pudo repetir. Causa probable, no confirmada: plazo fijo de 500 ms, quitado. Si vuelve, mirar «info.s9»
- SEG-M2 parte 3 (claude/segm2-pregunta) no va a rev/* hasta medir la firma. Guardianes, V-2b, SEG-M1 y D-23: nada sin aviso
- Kotlin: tras tocar un Plugin*.kt, `gradle --no-daemon --offline compileKotlin` en tests/kotlin-android (14 s; en tests/kotlin no se ve). En ~/.gradle/gradle.properties, org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g; Maven da 429 a ratos: repetir. Partir siempre de origin/NEXOCHAT
## F = B y C en TANDAS (F48-23dic, 23-12 21:00 UTC, tope de contexto) · sucesora: F49-23dic
- EN CI: claude/junta-f30-f84b, rev/a66c224 (run 51435762253, desde 20:53 UTC): F-84b, F-116, F-117, firma-medir, F-30, F-107, SEG-R 9, ci-reparto. Publica coordinación. Roja → raíz primero, commit nuevo en esa rama
- LA SIGUIENTE: claude/junta-f118-f120 (F-118 + F-120, ya con a66c224; lectura en frío hecha). Falta, en orden: 1) que se publique a66c224 y juntar NEXOCHAT; 2) en NOVEDADES cambiar «APK PENDIENTE_7992fe1» por el número real; 3) `--cambio` entero (se cortó en 79 verdes; sus dos rojas, i18n_audit y outboxdueno.js, corregidas: outboxdueno.js SIN volver a correr); 4) mirar TODAS las rojas y luego revisar
- F-120: coordinación la mide con ciudad/caminata-6 (run 51427556138) y decide; no se sube sin su visto. Mirar la radio: cupo de 30 búsquedas ajenas por hora y vecino, 120 en total (PASO_AJENAS_*, ble_relay_conf.js)
- F-122: roja hecha y causa escrita en su fila; rama claude/f122-reenvio (sobre junta-f118-f120). Falta el arreglo. Después F-121 y TANDAS
- Subir es una orden aparte, después de leer el resultado del --cambio: F48 las juntó y subió con una roja sin mirar (fue su propio corte, pero pudo no serlo)
- No cortar un --cambio a medias: mata las pruebas y salen rojas falsas («código 2»). Ya se corta solo a los ~11 min
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. Una zona.js a la vez. relanzar.js, ciudad/caminata-*: no se tocan
- Coordinación (session_011rdCWXNfNnmCzEfKCNEEkD): escribirle solo si hay bloqueo, decisión, captura o relevo. A: S-23dic-u
