# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-p, releva 23-12 15:30 UTC, tope de contexto) · sucesora: la abre COORDINACIÓN (tope de niveles)
- rev/25bf4fc (claude/adjunto-dentro) en CI; la vigila y la publica coordinación. Roja: causa raíz primero
- 1.º claude/segr4-grupo @ 8c1eb93cd, siguiente en subir: verde en local y con lectura en frío. Al publicarse rev/25bf4fc: juntar NEXOCHAT, NOVEDADES neutro, zona.js --cambio, subir.js revisar
- 2.º claude/firma-medir (pantalla de medir): espera el sí del dueño a la captura. Tras adjunto-dentro: juntar NEXOCHAT (choca en ble_receive.js: vale lo de NEXOCHAT, más la marca e2e del evento) y dejar en neutro el comentario y M13
- 3.º SEG-R 7, luego 1, 2, 3, 8, 5, 6: nexo-private seguridad/PRUEBA_DESTRUCTIVA_3674.md, últimos bloques (detalle nunca aquí)
- SEG-M2 parte 3 (claude/segm2-pregunta) no va a rev/* hasta medir la firma. Guardianes, V-2b, SEG-M1 y D-23: nada sin aviso. Después: F-90 + F-91
- Solo zona.js (una a la vez, en segundo plano; tarda ~1 min, y si falla repite). Capturas: página suelta con playwright sobre builds/wip/dist, sin pw_harness
## F = B y C en TANDAS (F44-23dic, 23-12 14:40 UTC, en el tope de contexto) · sucesora: F45-23dic
- PUBLICADA y verde: APK 3730. claude/f84b-cerrada @ c6a2570da (F-84b + F-116 + F-117; lleva también claude/adjunto-dentro de A, que sale sola): verde en local, PARADA sin CI por el freno relanzar.js (fila F-84b); espera al dueño vía coordinación, no se toca el freno ni la prueba. Cuando salga: juntar NEXOCHAT y repasar NOVEDADES
- PUBLICAR: el modo auto se lo negó a F44, y también pedírselo a coordinación. No se rodea: si te lo niega, se le pregunta al dueño
- Su --cambio no terminó (cortado a los 30 min: 109 verdes, 1 roja, grandesreles3 G6 = T-GR3 de A; sola, verde, causa sin conocer). Con run_in_background, dale timeout de más de 30 min
- SIGUIENTE (coordinación 14:56): F-89 en rama propia desde NEXOCHAT, sin mezclar la otra; F-118 (corta, ALTA si se reproduce; toca ble_outbox.js, que está en f84b-cerrada: después de ella) → F-107 + F-30, sin empezar… (docs/TANDAS.md). F-113: causas en su fila. F-98: falta EDC con F-40. F-115, corta, con F-85
- Ojo: una sola zona.js a la vez por máquina, también entre worktrees; las pruebas de Kotlin que lanzan node necesitan `bash tests/sim/build.sh wip` y tests/sim/.deps. Commit de NEXOCHAT y su push, en dos órdenes separadas (el gancho). Una prueba nueva solo corre con su línea en ci.js. NetBg.kt 999 líneas, ble_relay.js 996 (tope 1000)
- A: S-23dic-p session_011rdCWT8gPbEbFfG1aNnpMq. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD. ciudad/caminata-*: de coordinación, no se toca
