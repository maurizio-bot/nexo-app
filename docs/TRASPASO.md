# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (releva a S-25dic-aq, 25-12 02:06 UTC, tope de contexto)
- EN CI: rev/0a668f3 = claude/junta-s15 (D-15b, F-168, SEG-Q actualizador, T-MEDIO 1.ª versión), run 51705416720 desde las 01:56. Verde: aviso a coordinación, que publica. Roja: raíz y commit nuevo en esa rama; reofreceotros.js O6 es T-REOF (COLA_S), sin causa hallada
- D-13: claude/d13-tope @ 526691ffe. PRIMERO: la 2.ª lectura halló una ALTA (borra archivos que nadie vio) y 4 menores, sin arreglar: final de nexo-private docs/D-13_ESTUDIO_25-12.md. Después: juntar claude/latigo-sin-tope (de coordinación, encima de rev/0a668f3) cuando suba, NOVEDADES (5 idiomas), --cambio, subir encima y el visto del dueño a las capturas, que lo pide coordinación
- ORDEN (coordinación): F-170 (relés que frenan por identificarse y las tres medidas que engañan; SIN conexión única app/nativo; nexo-private diagnosticos/ANALISIS_S23_3812_24-12.md, C) → F-110 (botón tipo radio: primero diseño y capturas)
- Regla del dueño 25-12: todo tope o límite que se note y no haya pedido se le dice antes de publicar; anotarlo en la fila
- B (F71) lleva F-169: lan.js, chat_stream_path.js, ble_links.js _wakeSleepingPeer, src/core/ruta. No tocarlos sin avisar
- NO tocar sin orden: F-159, F-10, SEG-M1, encender la rotación de SEG-Q, SEG-A etapa 2, D-6, D-11, D-16, D-20, F-39, F-106. F-96 y F-103 esperan al dueño; F-38, F-107 y F-126, teléfonos o datos
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; npm ci en raíz y tests/sim; en los demás worktrees, enlaces a node_modules. A NEXOCHAT: commit y fetch en una orden, push en otra
## F = B y C en TANDAS (F71-25dic releva a F70-25dic, 25-12 01:57 UTC)
- ORDEN DEL CI (coordinación 25-12): junta-s15 de A (D-15b, F-168, SEG-Q, T-MEDIO 1.ª versión) → látigo (coordinación) → D-17 encima de esas dos, con el visto del dueño
- D-17: claude/d17-cercanos @ ac3694f8f. F70 la subió ANTES de su turno: rev/ac3694f, run 51705032030, sirve solo de comprobación, NO se publica; la vigila coordinación. Hay que juntarle esas dos, --cambio y otra rev/*. Lleva los dos arreglos nuevos de T-MEDIO (claude/t-medio @ 39bcbafd8), que a junta-s15 le faltan
- T-MEDIO: causa hallada y arreglada (fila en COLA_F). D-18 y F-167 publicadas en la 3828. D-17 y D-18, sin probar en teléfono
- PRIMERO F-169 (Wi-Fi con la app del otro dormida; nexo-private diagnosticos/ANALISIS_S23_3812_24-12.md), sin empezar. net_bgtanda.js, rx_disco.js y el látigo son de otras: no tocar
- DESPUÉS F-109: claude/f109-decision @ 55165da1b. Parte 1 hecha y revisada; parte 2 empezada (lectura de la APK y marca «publicada»). Lo que falta, en su fila. Diseño en nexo-private docs/F-109_ACTUALIZAR_DE_CERCA_25-12.md: manda la sección de requisitos. Solo desde Ajustes y entre teléfonos con Nexbeat; capturas al dueño
- NOVEDADES (aviso B26): numerar en el historial «APK de f167-arreglo» y «APK de d18-captura» como 3828; y al publicar D-17, la suya
- F-32 parte 2, cuando llegue el resumen diario del dueño
- «Cerrar» y no ✕ en las pantallas (dueño 03-12, nexo_theme.css; coordinación de acuerdo)
- NO tocar sin orden: D-7, F-104, F-96, F-92 B12, Worker de F-161, F-159, F-10, D-16, D-20, F-39, F-106, el vigilante de paros
- MÁQUINA: /root/.gradle/gradle.properties con kotlin.daemon.jvmargs=-Xmx2500m; git fetch --unshallow; npm ci en la raíz y tests/sim de UN worktree y enlaces en los demás; zona.js: una a la vez, en segundo plano (--cambio tarda ~20 min). El contexto se mide con tests/sim/freno_ctx.js: get_session da 0
