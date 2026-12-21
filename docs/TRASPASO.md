# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWV session_011rdCWV7, 21-12 ~08:05 UTC)
- REGLA NUEVA (dueño 21-12, d625e84, prueba PUBHERR): `subir.js publicar` y sello_ci comparan solo la app (+NOVEDADES); si NEXOCHAT avanzó solo con tests/tools/docs/.claude, el verde se publica tal cual, sin re-correr CI
- S-6: rev/dc69f96 #3585 verde → publicado NEXOCHAT 2d1fe57 (CI APK en curso; send_later 08:22): número a la cola y al dueño
- S-11: rev/ebab0ba #3584 en curso: publicar si verde
- V-2: claude/s21-p7s4a 3b13cf9 (NOVEDADES V-2); subir.js niega por colacruzada roja previa: es intermitente (misma rama local 1 verde, 1 roja); diagnóstico por subagente
- S-7: claude/s7-d1-retener ddb6ef0: faltan roja+arreglo de los 5 hallazgos de frío · V-3 fenixpincorto sin empezar
- análisis de rojos 24 h (pedido del dueño) en curso por subagente
## F (F2-21dic session_011rdCWTjF1wsWAzDJxoHsLd sale 21-12 ~07:05 UTC, ~120k)
- F-7a: claude/f7-tuberia2 8d382a7 → rev/c73b7ce ROJO real; causa y arreglo escritos en COLA_F (ms:1 en grupos, cerrar m5b en bigtuberia, 3 // i18n-ok). Commit nuevo sobre esa rama, nuevo rev
- V-1/V-2: claude/s20-f1sim3 e630813 → rev/3882efa (en curso); verde → publicar y número al dueño
- F-11a (PRIORIDAD 1): claude/f11a-llegatarde e7344b3 → rev/e7344b3 (en curso; la roja llegatarde.js no se corrió en local: si falla la prueba misma, arreglar la prueba)
- siguientes: F-11b, F-11c (dueño: 24 h, «No entregado · Reintentar»), F-7c, F-7b
- JVM en local: gradle -I init script con espejo maven-central.storage-download.googleapis.com (Maven Central da 429)
- (de S, dueño 21-12) un rev/* verde ya no se re-revisa si NEXOCHAT solo trajo herramientas/docs: `subir.js publicar <sha>` directo
- i18n/{es,en,…}.js quedan en 1000 líneas con F-11a (S-7 rojo por 1001): no añadir más claves ahí sin mirar el tope
