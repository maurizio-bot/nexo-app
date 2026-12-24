# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ap sigue; escrito 24-12 20:35 UTC)
- D-1 + D-2: EN CI rev/f2452f7 (run 51663401540), encima de rev/cc756ed; la publica coordinación. APK 3812 (F-105 y D-4) publicada
- D-15b (botones completos): claude/d15b-botones sobre junta-s14; botones.js es la roja; el arreglo de 44 px en press.js, sin commit aún
- D-5 sola: claude/junta-s13, aprobada; la corre y arregla coordinación (P3 de programar.js)
- D-9 + D-14 + D-21: claude/junta-s14 @ 017830e09 sobre s13, sin correr: duelos.js, records.js, connect4.js, latigo.js, attachmas.js. Falta ver roja records.js con el código de ba781faaa. El dueño ve las capturas (látigo con su secuencia, juegos, clasificación) antes de publicar
- D-6 (carpetas) FUERA. D-11 y funciones nuevas: no empezar. F-108 cerrada; F-38, F-107 y F-126 esperan teléfonos o datos
- D-21 queda sin: aviso del reto con la app cerrada
- NOVEDADES de s11 dice «APK 3813 (… D-3, D-10 y D-12)»: D-10 no iba; corregirlo y poner el número real
- NO tocar sin orden: F-159, F-10, SEG-M1, SEG-Q, SEG-A etapa 2, D-16, D-20, F-39, F-106. T-REOF: solo O6 null, espera registro
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; `npm ci` en raíz y tests/sim; en los demás worktrees, enlaces a node_modules y tests/sim/.deps

## F = B y C en TANDAS (releva a F65-24dic, 24-12 21:10 UTC)
- ORDEN (dueño, vía coordinación): ninguna función sin empezar salvo D-15; luego los pendientes de antes
- D-10: claude/d10-pulpo @ 9f607a6ec (con D-5, D-1 y D-2). Coordinación corre --cambio y la sube; si sale roja, se arregla primero
- SIGUIENTE: D-15 parte 1 (deslizar para regresar), sin código. Leer nexo-private docs/D-15_ESTUDIO_24-12.md; rama nueva desde claude/d10-pulpo; roja por pantalla con toques de verdad a 360x640. La parte 2 (botones) es de A
- LUEGO: F-92 C33, claude/f92-c33 @ 2e42cd8f4 (qué falta correr, en su fila) y el tercer paso de F-92 · F-32 parte 2 espera el resumen diario del dueño
- NO tocar sin orden: D-7, F-104, F-96, F-92 B12, Worker de F-161, F-159, F-10, D-16, D-20, F-39, F-106, el vigilante de paros
- MÁQUINA: antes de Kotlin, /root/.gradle/gradle.properties con kotlin.daemon.jvmargs=-Xmx2500m (con 512 MB se ahoga); 429 de Maven: reintentar. zona.js: una a la vez y en segundo plano
