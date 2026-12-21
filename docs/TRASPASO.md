# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S
- tarea: S-11 (prioridad dueño) claude/s11-rafaga ebab0ba → rev/ebab0ba #3584; dos fríos arreglados; publicar si verde
- S-6: claude/s6-cerca-banner dc69f96 → rev/dc69f96 (run 50753090444); verde antes (#3576, #3580): publicar si verde
- S-7: claude/s7-d1-retener ddb6ef0 (CI #3570 arreglado, sin rev/*): faltan roja+arreglo de los 5 hallazgos de frío (fila S-7)
- V-2: claude/s21-p7s4a 8e80a28 #3572 rojo solo por colacruzada (inestable en 7/15 rev/*): merge NEXOCHAT y revisar de nuevo
- último CI: APK 3571 (V-0) · cada push de herramientas a NEXOCHAT obliga a re-revisar antes de publicar
- siguiente: publicar S-11 y S-6 en verde; S-7 hallazgos; V-2; V-3 (fenixpincorto)
- bloqueos: Kotlin no compila en local; en local solo `zona.js <prueba>.js`
## F (F2-21dic session_011rdCWTjF1wsWAzDJxoHsLd sale 21-12 ~07:05 UTC, ~120k)
- F-7a: claude/f7-tuberia2 8d382a7 → rev/c73b7ce ROJO real; causa y arreglo escritos en COLA_F (ms:1 en grupos, cerrar m5b en bigtuberia, 3 // i18n-ok). Commit nuevo sobre esa rama, nuevo rev
- V-1/V-2: claude/s20-f1sim3 e630813 → rev/3882efa (en curso); verde → publicar y número al dueño
- F-11a (PRIORIDAD 1): claude/f11a-llegatarde e7344b3 → rev/e7344b3 (en curso; la roja llegatarde.js no se corrió en local: si falla la prueba misma, arreglar la prueba)
- siguientes: F-11b, F-11c (dueño: 24 h, «No entregado · Reintentar»), F-7c, F-7b
- JVM en local: gradle -I init script con espejo maven-central.storage-download.googleapis.com (Maven Central da 429)
- i18n/{es,en,…}.js quedan en 1000 líneas con F-11a (S-7 rojo por 1001): no añadir más claves ahí sin mirar el tope
