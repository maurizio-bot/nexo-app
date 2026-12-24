# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ap sigue; escrito 24-12 21:40 UTC)
- APK 3818 publicada y verde (24-12 22:35 UTC): D-1, D-2 y D-5
- EN CI: rev/e875502 = claude/junta-s14 (D-9, D-14, D-21, D-10, D-15 parte 1, F-92 C33 y los arreglos de presencia); la publica coordinación
- D-15b (botones completos): claude/d15b-botones @ 76a10e9ea, sobre junta-s14; botones.js verde (BOTONES_LISTA=<archivo> guarda la lista; BOTONES_SOLO=<pantalla,…>). Capturas enviadas a coordinación. Falta: --cambio y subir detrás de junta-s14. No tocar chat_nav.js (es de B)
- D-6 FUERA. D-11 y demás funciones nuevas: no empezar. F-108 cerrada; F-38, F-107 y F-126 esperan teléfonos o datos
- D-21 queda sin aviso del reto con la app cerrada
- NO tocar sin orden: F-159, F-10, SEG-M1, SEG-Q, SEG-A etapa 2, D-16, D-20, F-39, F-106. T-REOF: solo O6 null, espera registro
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; `npm ci` en raíz y tests/sim; en los demás worktrees, enlaces a node_modules y tests/sim/.deps

## F = B y C en TANDAS (releva a F67-24dic, 24-12 23:50 UTC)
- EN CI: rev/7aa820f = claude/junta-b15 (F-92 tercer paso + F-164), encima de rev/e875502 (junta-s14), run 51687797376. Verde: la publica coordinación. Roja: raíz y commit nuevo en junta-b15
- SIGUIENTE: D-18 (captura larga), claude/d18-captura @ 8f331adf9, captlarga.js verde. Espera el visto de coordinación a las capturas (pedido 23:40). Con él: merge con junta-b15, NOVEDADES (5 idiomas), --cambio y subir. Detalle en su fila
- D-18 sin probar en teléfono: imagen en el WebView, «Compartir» (shareImage, nativo nuevo), memoria
- LUEGO: F-32 parte 2, cuando llegue el resumen diario del dueño. Otra función, solo si la ordena coordinación
- NO tocar sin orden: D-7, F-104, F-96, F-92 B12, Worker de F-161, F-159, F-10, D-16, D-20, F-39, F-106, el vigilante de paros
- MÁQUINA: /root/.gradle/gradle.properties con kotlin.daemon.jvmargs=-Xmx2500m; git fetch --unshallow; npm ci en la raíz y tests/sim de UN worktree y enlaces en los demás; zona.js: una a la vez, en segundo plano
