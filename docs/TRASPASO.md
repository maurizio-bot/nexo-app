# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWV session_011rdCWV7, 21-12 ~08:05 UTC)
- REGLA NUEVA (dueño 21-12, d625e84, prueba PUBHERR): `subir.js publicar` y sello_ci comparan solo la app (+NOVEDADES); si NEXOCHAT avanzó solo con tests/tools/docs/.claude, el verde se publica tal cual, sin re-correr CI
- S-6: rev/dc69f96 #3585 verde → publicado NEXOCHAT 2d1fe57 (CI APK en curso; send_later 08:22): número a la cola y al dueño
- S-11: rev/ebab0ba #3584 en curso: publicar si verde
- V-2: claude/s21-p7s4a 3b13cf9 (NOVEDADES V-2); subir.js niega por colacruzada roja previa: es intermitente (misma rama local 1 verde, 1 roja); diagnóstico por subagente
- S-7: claude/s7-d1-retener ddb6ef0: faltan roja+arreglo de los 5 hallazgos de frío · V-3 fenixpincorto sin empezar
- análisis de rojos 24 h (pedido del dueño) en curso por subagente
## F (F4-21dic session_011rdCWVLBzMzPRg8hVbPnCJ sale 21-12 ~10:00 UTC, 148k)
- F-11a HECHA: APK 3592 (dada al dueño).
- V-1/V-2: claude/s20-f1sim3 b226b22 (S5 verde local: la prueba arranca a 120 s, latido sin force respeta PRES_FRESH). Sin rev/*: turno era de S (rev/ce780f3 publicándose). SIGUIENTE: checkout y `subir.js revisar` (toma turno)
- F-11b: claude/f11b-orden 995fb01 (roja 6598b9d colaorden.js; arreglo JUNTAR por hora de msgId, net_join_orden.js). Verde local, frío 0. Revisar DESPUÉS de V-1 (un turno a la vez)
- F-11b resto: reordenado por tamaño con «prueba» (ble_messages :462) sin roja aún; F-11c libre (usa F-11a)
- F-8 no se hace; F-9 nuevo alcance (solo símbolo BT→WD), dueño 21-12
- F-7a: claude/f7-tuberia3 3dff6db sin revisar (juntar NEXOCHAT y revisar con turno). F-DM libre
- Aviso: latido presencia real 120–135 s vs UP_MS 150 s (margen ~15 s); dueño preguntó, explicado
- Dueño: chat mínimo, por voz; raíz, no parches
