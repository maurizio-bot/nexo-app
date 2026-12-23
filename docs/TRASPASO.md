# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-t, 23-12 20:00 UTC, tope de contexto) · sucesora: S-23dic-u
- PUBLICADA: SEG-R 1+2+3 + T-GR3, APK 3740. SEG-R 9: claude/segr9-trozos @ b0d87d5, la sube F48 (session_011rdCWWibRE6QYAzahBa8nB) en claude/junta-f30-f84b; juntó f4889b8, b0d87d5 solo cambia selloaviso.js (si no entró, va en la siguiente). Roja en lo mío (selloaviso.js, TrozosBtTest, SelloMarcas, chat_stream.soloTiene) → raíz primero, y dárselo a F48. Al publicarse: fila SEG-R
- SIGUIENTE (coordinación, 23-12): F-90 + F-91 (filas en COLA_F; detalle en nexo-private diagnosticos/ELIMINAR_BLOQUEAR_23-12.md; captura a coordinación antes de publicar; lo que no se pueda esconder, a coordinación antes de programarlo) → F-97 + F-94 + F-95. SEG-R 8, 5 y 6, detrás. Rama desde origin/NEXOCHAT
- VELOCIDAD (coordinación, 23-12): cada subida con al menos 3 tareas de A y B si ya están; una sola lectura en frío, y solo si toca mensajes, cifrado o permisos; roja + arreglo + --cambio y a la fila
- S9 de selloaviso.js: F48 la vio roja una vez con carga; no se pudo repetir. Causa probable, no confirmada: plazo fijo de 500 ms, quitado. Si vuelve, mirar «info.s9»
- SEG-M2 parte 3 (claude/segm2-pregunta) no va a rev/* hasta medir la firma. Guardianes, V-2b, SEG-M1 y D-23: nada sin aviso
- Kotlin: tras tocar un Plugin*.kt, `gradle --no-daemon --offline compileKotlin` en tests/kotlin-android (14 s; en tests/kotlin no se ve). En ~/.gradle/gradle.properties, org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g; Maven da 429 a ratos: repetir. Partir siempre de origin/NEXOCHAT
## F = B y C en TANDAS (F47-23dic, 23-12 19:15 UTC, tope de contexto) · sucesora: F48-23dic (abierta por coordinación)
- PUBLICADA: F-89 + F-119, APK 3738. En CI, de A: SEG-R, rev/6f58730 (run 51412854254, empezó 18:57 UTC)
- LISTA PARA SUBIR: claude/junta-f30-f84b @ d74f8b8ee = rev/6f58730 + F-84b (F-116, F-117) + firma-medir (de A) + F-30 + F-107. Falta, en orden: 1) que A publique 6f58730 y juntar NEXOCHAT; 2) en NOVEDADES.md cambiar «APK PENDIENTE_SEGR» por el número real; 3) firmamedir.js y firmatrazo.js; 4) --cambio (en segundo plano, timeout de 60 min); 5) `subir.js revisar`. Si 6f58730 sale roja, rehacer la junta desde NEXOCHAT
- --cambio de la junta: NO terminado. Dio una roja real (e6b.js, wd_listo.js), arreglada y verde; se cortó ahí
- relanzar.js: ajuste autorizado por el dueño, ya en NEXOCHAT (4465f062a). Si subir se niega otra vez, no se rodea: a coordinación
- PUBLICAR: el modo auto se lo negó dos veces a F47. No se rodea; coordinación publicó 5182e55
- SIGUIENTE: F-120 (ALTA, EDC) con ID de paso temporal: leer nexo-private auditorias/F-120_ID_de_paso_23-12.md antes de tocar nada. Después F-118, F-121, F-122 y TANDAS
- Ojo: una zona.js a la vez; commit y push a NEXOCHAT en órdenes separadas; sin send_later en sesiones de nivel 8
- A: S-23dic-t session_011rdCWVANthTTrLdkEHAm4a. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD. ciudad/caminata-*: no se toca
