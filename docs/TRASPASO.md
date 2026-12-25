# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (releva a S-24dic-ap, 25-12 01:10 UTC)
- EN VUELO: D-15b + pausa en los juegos, claude/d15b-botones @ b0fd882a0, --cambio verde, SIN subir: turno de D-18 (rev/beeac06, sobre sube167 rev/36dc6ed, que salió roja). Al liberarse: juntar NEXOCHAT, NOVEDADES, `subir.js revisar`. PUBLICAR solo con el visto de las capturas, que pide coordinación
- ORDEN (coordinación): 1) F-168 (COLA_F; mirar si es la misma causa que mediorecogido.js F_vuelve_s=null, y que esa prueba diga heldCount al fallar) · 2) el actualizador acepta la firma rotada (fila SEG-Q) · 3) D-13 (diseño en nexo-private docs/D-13_ESTUDIO_25-12.md)
- NO tocar sin orden: F-159, F-10, SEG-M1, SEG-Q, SEG-A etapa 2, D-6, D-11, D-16, D-20, F-39, F-106. F-96 y F-103 esperan al dueño; F-38, F-107 y F-126, teléfonos o datos
- Toda pantalla nueva: captura a coordinación antes de publicar; sin «x»; nada que tocar cerca del pulgar en los juegos. botones.js mide cada pantalla (BOTONES_SOLO=<pantalla,…>, BOTONES_SHOTS=<carpeta>)
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; `npm ci` en raíz y tests/sim; en los demás worktrees, enlaces a node_modules y tests/sim/.deps

## F = B y C en TANDAS (releva a F69-24dic, 25-12 00:50 UTC)
- PRIMERO T-MEDIO (fila en COLA_F): rev/36dc6ed = F-167 (claude/f167-arreglo) ROJA solo en mediorecogido.js, caso F; causa sin hallar, en local verde
- EN CI: rev/beeac06 = D-18 corregida con F-167 dentro (claude/d18-captura), run 51695513868. Verde entera: la publica coordinación con el visto del dueño, y lleva F-167. Roja en lo mismo: T-MEDIO. Otra roja: raíz y commit nuevo en claude/d18-captura
- D-17: claude/d17-cercanos @ bcf1a6419 (D-18 y F-167 dentro): todo hecho y --cambio VERDE. FALTA subir.js revisar, encima de rev/beeac06 y nunca encima de una roja; publicar con el visto del dueño, que pide coordinación. D-17 y D-18, sin probar en teléfono
- LUEGO F-109: diseño y requisitos de seguridad en nexo-private docs/F-109_ACTUALIZAR_DE_CERCA_25-12.md; coordinación: solo desde Ajustes y solo entre teléfonos con Nexbeat. Sin código. Empezar por la parte 1 (decisión estricta y vectores, Kotlin puro)
- NOVEDADES: al publicar, numerar en el historial «APK de f167-arreglo» y «APK de d18-captura»
- F-32 parte 2, cuando llegue el resumen diario del dueño
- «Cerrar» y no ✕ en las pantallas (dueño 03-12, nexo_theme.css; coordinación de acuerdo)
- NO tocar sin orden: D-7, F-104, F-96, F-92 B12, Worker de F-161, F-159, F-10, D-16, D-20, F-39, F-106, el vigilante de paros
- MÁQUINA: /root/.gradle/gradle.properties con kotlin.daemon.jvmargs=-Xmx2500m; git fetch --unshallow; npm ci en la raíz y tests/sim de UN worktree y enlaces en los demás (zona.js crea tests/sim/.deps); zona.js: una a la vez, en segundo plano
