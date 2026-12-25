# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (releva a S-24dic-ap, 25-12 01:10 UTC)
- EN VUELO: D-15b + pausa en los juegos, claude/d15b-botones @ b0fd882a0, --cambio verde, SIN subir: turno de D-18 (rev/beeac06, sobre sube167 rev/36dc6ed, que salió roja). Al liberarse: juntar NEXOCHAT, NOVEDADES, `subir.js revisar`. PUBLICAR solo con el visto de las capturas, que pide coordinación
- ORDEN (coordinación): 1) F-168 (COLA_F; mirar si es la misma causa que mediorecogido.js F_vuelve_s=null, y que esa prueba diga heldCount al fallar) · 2) el actualizador acepta la firma rotada (fila SEG-Q) · 3) D-13 (diseño en nexo-private docs/D-13_ESTUDIO_25-12.md)
- NO tocar sin orden: F-159, F-10, SEG-M1, SEG-Q, SEG-A etapa 2, D-6, D-11, D-16, D-20, F-39, F-106. F-96 y F-103 esperan al dueño; F-38, F-107 y F-126, teléfonos o datos
- Toda pantalla nueva: captura a coordinación antes de publicar; sin «x»; nada que tocar cerca del pulgar en los juegos. botones.js mide cada pantalla (BOTONES_SOLO=<pantalla,…>, BOTONES_SHOTS=<carpeta>)
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; `npm ci` en raíz y tests/sim; en los demás worktrees, enlaces a node_modules y tests/sim/.deps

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
