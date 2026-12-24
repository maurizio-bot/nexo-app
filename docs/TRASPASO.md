# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ap sigue; escrito 24-12 21:40 UTC)
- D-1 + D-2 + D-5: claude/junta-s13 (coordinación la corre, sube y publica). rev/f2452f7 salió roja: pendidx.js, arreglada en dc0ae567f; prestadopaso.js, de la prueba, la arregló coordinación
- D-9 + D-14 + D-21 + menu-bajo: claude/junta-s14 @ 15c586ae2; el --cambio lo corre coordinación. Capturas en claude/junta-s11-captura
- D-15b (botones completos): claude/d15b-botones @ 76a10e9ea, sobre junta-s14; botones.js verde (BOTONES_LISTA=<archivo> guarda la lista; BOTONES_SOLO=<pantalla,…>). Capturas enviadas a coordinación. Falta: --cambio y subir detrás de junta-s14. No tocar chat_nav.js (es de B)
- D-6 FUERA. D-11 y demás funciones nuevas: no empezar. F-108 cerrada; F-38, F-107 y F-126 esperan teléfonos o datos
- D-21 queda sin aviso del reto con la app cerrada
- NO tocar sin orden: F-159, F-10, SEG-M1, SEG-Q, SEG-A etapa 2, D-16, D-20, F-39, F-106. T-REOF: solo O6 null, espera registro
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; `npm ci` en raíz y tests/sim; en los demás worktrees, enlaces a node_modules y tests/sim/.deps

## F = B y C en TANDAS (releva a F66-24dic, 24-12 22:55 UTC)
- EN CI: rev/eb381bd = claude/junta-b14 (D-10 + D-15 parte 1 + F-92 C33), run 51681170220. Verde: la publica coordinación. Roja: raíz y commit nuevo en esa rama
- Local verde: --cambio (con tope: ~627 sin correr), deslizaratras, las del «atrás», Kotlin. Nada de D-15 probado en teléfono
- SIGUIENTE: F-92 tercer paso, claude/f92-c33 @ 8d3d7e196 (ya con junta-b14), escrito y SIN correr: diaganalyze, diagfirmas, diagficha, diagagrupa, diagcrudo, redesmedidas2, avatardup, diaganom, usage. Sin APK propia
- LUEGO: F-32 parte 2, cuando llegue el resumen diario del dueño. Ninguna función sin empezar
- Pantalla nueva que se cierre con «atrás» o deslizando: se añade en src/ui/capas.js, un solo orden para los dos
- NO tocar sin orden: D-7, F-104, F-96, F-92 B12, Worker de F-161, F-159, F-10, D-16, D-20, F-39, F-106, el vigilante de paros
- MÁQUINA: /root/.gradle/gradle.properties con kotlin.daemon.jvmargs=-Xmx2500m; npm ci en la raíz y en tests/sim; zona.js: una a la vez, en segundo plano y sin tocar ese worktree
