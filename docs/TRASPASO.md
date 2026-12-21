# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S
- tarea: S-11 ráfaga al abrir (prioridad del dueño): claude/s11-rafaga 2976b08 → rev/2976b08 (#3575); FALTA frío (sd firmado cambia)
- S-6: claude/s6-cerca-banner 6a64bf3 → rev/6a64bf3 (#3576) · V-2: claude/s21-p7s4a 8e80a28 #3572 rojo (colacruzada)
- S-7: claude/s7-d1-retener e3498e1 #3570 rojo (i18n 25>24 textos fijos; i18n/*.js 1001 líneas) + 5 hallazgos de frío
- último CI: 3571 NEXOCHAT verde = APK 3571 (V-0) · 3575/3576 en curso
- siguiente: frío de S-11 → publicar si verde; publicar S-6 si verde; arreglar V-2 y S-7 con commit nuevo; V-3
- bloqueos: Kotlin no compila en local (Gradle sin red); detalle de cada tarea en docs/COLA_S.md
## F (F2-21dic session_011rdCWTjF1wsWAzDJxoHsLd sale 21-12 ~07:05 UTC, ~120k)
- F-7a: claude/f7-tuberia2 8d382a7 → rev/c73b7ce ROJO real; causa y arreglo escritos en COLA_F (ms:1 en grupos, cerrar m5b en bigtuberia, 3 // i18n-ok). Commit nuevo sobre esa rama, nuevo rev
- V-1/V-2: claude/s20-f1sim3 e630813 → rev/3882efa (en curso); verde → publicar y número al dueño
- F-11a (PRIORIDAD 1): claude/f11a-llegatarde e7344b3 → rev/e7344b3 (en curso; la roja llegatarde.js no se corrió en local: si falla la prueba misma, arreglar la prueba)
- siguientes: F-11b, F-11c (dueño: 24 h, «No entregado · Reintentar»), F-7c, F-7b
- JVM en local: gradle -I init script con espejo maven-central.storage-download.googleapis.com (Maven Central da 429)
- i18n/{es,en,…}.js quedan en 1000 líneas con F-11a (S-7 rojo por 1001): no añadir más claves ahí sin mirar el tope
