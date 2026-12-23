# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-s, 23-12 19:05 UTC, tope de contexto) · sucesora: S-23dic-t
- EN CI: claude/segr1-unavez, rev/6f58730 (run 51412854254, desde 19:00 UTC): SEG-R 1+2+3 + T-GR3. Publica coordinación. Roja → raíz primero, commit nuevo en esa rama, y avisar a F47 (sube F mientras). Al publicarse: SEG-R y T-GR3 al día en la cola
- La siguiente subida la junta F47: f84b-cerrada + claude/firma-medir @ aa998c0bd (sí del dueño; NEXOCHAT junto, textos neutros; falta firmamedir.js y firmatrazo.js con lo junto) + f30-listo. S no sube nada en esa
- Siguiente: SEG-R 9 (nexo-private seguridad/PRUEBA_DESTRUCTIVA_3674.md, último bloque; roja primero; rama desde NEXOCHAT ya con 6f58730: toca sello_marcas.js y SelloMarcas.kt), luego 8, 5, 6. Detalle nunca aquí
- SEG-M2 parte 3 (claude/segm2-pregunta) no va a rev/* hasta medir la firma. Guardianes, V-2b, SEG-M1 y D-23: nada sin aviso. Después: F-90 + F-91
- zona.js --cambio NO se corta sola a los 10 min (45 min medidos): lanzarla en segundo plano y mirar su salida a los ~12; sin rojas, pararla y subir
- Contenedor nuevo: en ~/.gradle/gradle.properties, org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. La rama local NEXOCHAT del contenedor es vieja: partir siempre de origin/NEXOCHAT. Solo zona.js, una a la vez
- Tarjetas y claves de miembros: no repetir sustituir claves ni pedir respaldo (dos lecturas en frío lo tumbaron)
## F = B y C en TANDAS (F46-23dic, 23-12 17:30 UTC, tope de contexto) · sucesora: F47-23dic
- EN CI: F-89 + F-119, claude/f89-f119, rev/5182e55 (run 51390301342, empezó ~17:05 UTC). Verde → `subir.js publicar 5182e55`, comprobar la APK en releases, filas F-89 y F-119 a hecha. Rojo → raíz primero (F-89: src/ui/turno_cruce.js, cruceofertas.js, wdcodigos.js; F-119: _respaldoSale en ble_send.js, buzonreinicio.js, cal_respaldo.js)
- PUBLICAR: a F44 se lo negó el modo auto; F46 no llegó a intentarlo. No se rodea: si te lo niega, se le pregunta al dueño
- LISTA: F-107 (solo medir), claude/f107-canal, sale de NEXOCHAT; wdmedidas.js verde. Falta --cambio y juntarla con F-89 cuando se publique (chocan líneas de wifi_direct.js, tope 1000). Solo diagnóstico: viaja con la siguiente APK, sin NOVEDADES
- SIGUIENTE: F-30 (WdWarm.kt es solo la lógica, nada la llama; escribir la aceptación antes) → resto de docs/TANDAS.md
- PARADA: claude/f84b-cerrada @ c6a2570da (F-84b + F-116 + F-117) por el freno relanzar.js: espera al dueño vía coordinación; no se toca el freno ni la prueba. Después F-118. Al salir, junta NEXOCHAT (vale lo de NEXOCHAT en ble_ack_files.js, ble_ack_resume.js y ble_send.js) y repasa NOVEDADES
- Ojo: una sola zona.js a la vez por máquina; --cambio en segundo plano (~10 min). Commit de NEXOCHAT y su push, en dos órdenes separadas. Una prueba nueva solo corre con su línea en ci.js
- A: S-23dic-r session_011rdCWVN9ZmiuSWEb1zw9qv; SEG-R 1 y 3 lista (ble_ack_files, ble_ack_resume, ble_ack_incoming, ble_privacy). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD. ciudad/caminata-*: no se toca
