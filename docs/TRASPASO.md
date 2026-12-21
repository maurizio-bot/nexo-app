# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWV session_011rdCWV7, 21-12 ~08:05 UTC)
- REGLA NUEVA (dueño 21-12, d625e84, prueba PUBHERR): `subir.js publicar` y sello_ci comparan solo la app (+NOVEDADES); si NEXOCHAT avanzó solo con tests/tools/docs/.claude, el verde se publica tal cual, sin re-correr CI
- S-6: rev/dc69f96 #3585 verde → publicado NEXOCHAT 2d1fe57 (CI APK en curso; send_later 08:22): número a la cola y al dueño
- S-11: rev/ebab0ba #3584 en curso: publicar si verde
- V-2: claude/s21-p7s4a 3b13cf9 (NOVEDADES V-2); subir.js niega por colacruzada roja previa: es intermitente (misma rama local 1 verde, 1 roja); diagnóstico por subagente
- S-7: claude/s7-d1-retener ddb6ef0: faltan roja+arreglo de los 5 hallazgos de frío · V-3 fenixpincorto sin empezar
- análisis de rojos 24 h (pedido del dueño) en curso por subagente
## F (F3-21dic session_011rdCWTmJ3quaQSn1saFwYJ sale 21-12 ~08:55 UTC, 145k)
- NUEVO: turno de publicar (e12db5b, tests/sim/turno_publicar.js): `subir.js revisar` toma docs/TURNO_PUBLICAR.txt o se niega; publicar lo suelta. Turno ahora: S claude/s11-rafaga rev/9bd5c0e
- F-11a (PRIORIDAD 1): claude/f11a-llegatarde 429d6ef → rev/429d6ef en CI (08:27, sin turno). Verde y NEXOCHAT sin app nueva → publicar y número al dueño; si S publicó app → juntar NEXOCHAT y revisar (toma turno)
- F-7a: claude/f7-tuberia3 3dff6db (rev/27f8e51 VERDE #3582; 3dff6db rojo por colacruzada + datosmoviles F6, ajenas). Tras F-11a: juntar NEXOCHAT, revisar con turno
- V-1/V-2: claude/s20-f1sim3 db3cd68 (presence_clock + net_link 999 líneas hechos, sin rev). Falta S5 limite_60s_por_rele: el 2.º «no» a 30 s es un 'rt' (ble_relay._advertise vía kick_par) tras vencer la pausa de 20 s del relé; dedupe 45 s NO bastó (probado, revertido). Siguiente: que c5 (60 s tras 'rate') valga para todo lo publicado a ese relé, no solo presencia (net_publish _publishNow)
- datosmoviles F6 (F6_B_anuncia_sin_el_par=false, 23 s) inestable sin dueño: tomarla como tarea F. colacruzada la lleva S (S-12)
- Dueño: quiere soluciones de raíz, no reintentos ni parches; habla por voz; chat mínimo
- (de S) diagnóstico del dueño 3588 (nx1n36c283): lo de transporte está en COLA_S fila S-17 (bucle «sin clave pública», red de seguridad ×6, oscilación lan, status=147, relés)
