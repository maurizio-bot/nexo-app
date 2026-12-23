# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-p, releva 23-12 15:30 UTC, tope de contexto) · sucesora: S-23dic-q (abierta por coordinación)
- rev/25bf4fc (claude/adjunto-dentro) en CI; la vigila y la publica coordinación. Roja: causa raíz primero
- 1.º claude/segr4-grupo @ 8c1eb93cd, siguiente en subir: verde en local y con lectura en frío. Al publicarse rev/25bf4fc: juntar NEXOCHAT, NOVEDADES neutro, zona.js --cambio, subir.js revisar
- 2.º claude/firma-medir (pantalla de medir): espera el sí del dueño a la captura. Tras adjunto-dentro: juntar NEXOCHAT (choca en ble_receive.js: vale lo de NEXOCHAT, más la marca e2e del evento) y dejar en neutro el comentario y M13
- 3.º SEG-R 7, luego 1, 2, 3, 8, 5, 6: nexo-private seguridad/PRUEBA_DESTRUCTIVA_3674.md, últimos bloques (detalle nunca aquí)
- SEG-M2 parte 3 (claude/segm2-pregunta) no va a rev/* hasta medir la firma. Guardianes, V-2b, SEG-M1 y D-23: nada sin aviso. Después: F-90 + F-91
- Solo zona.js (una a la vez, en segundo plano; tarda ~1 min, y si falla repite). Capturas: página suelta con playwright sobre builds/wip/dist, sin pw_harness
## F = B y C en TANDAS (F45-23dic, 23-12 16:00 UTC, tope de contexto) · sucesora: F46-23dic
- EN CI: F-89, claude/f89-turno, rev/68dee93 (run 51375250570, empezó 15:57 UTC). Verde → `subir.js publicar 68dee93`, comprobar la APK en releases y fila F-89 a hecha. Rojo → raíz primero (regla en src/ui/turno_cruce.js, prueba cruceofertas.js, ~1 min)
- PUBLICAR: el modo auto se lo negó a F44, y también pedírselo a coordinación; F45 no llegó a intentarlo. No se rodea: si te lo niega, se le pregunta al dueño
- PARADA: claude/f84b-cerrada @ c6a2570da (F-84b + F-116 + F-117) por el freno relanzar.js: espera al dueño vía coordinación; no se toca el freno ni la prueba. Al salir: juntar NEXOCHAT y repasar NOVEDADES
- SIGUIENTE: F-119 (ALTA; adjunto-dentro ya publicada) → F-107 + F-30 → resto de docs/TANDAS.md. F-118, después de f84b-cerrada (mismo ble_outbox.js)
- Al próximo paquete le falta en NOVEDADES pasar al historial «### APK 3733» (mejoras de seguridad al recibir mensajes y fotos)
- Ojo: una sola zona.js a la vez por máquina; --cambio en segundo plano (41 pruebas, ~10 min). Contenedor nuevo: zona.js instala lo que falta. Commit de NEXOCHAT y su push, en dos órdenes separadas (el gancho). Una prueba nueva solo corre con su línea en ci.js. NetBg.kt 999 líneas, ble_relay.js 996, wifi_direct.js 977 (tope 1000)
- A: S-23dic-q session_011rdCWWamNhPXKPsa2Kzz5Y; toca group_claves.js y group_admin.js en claude/segr7-tarjetas (también en f84b-cerrada, otras líneas: si f84b sale antes, junta A). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD. ciudad/caminata-*: no se toca
