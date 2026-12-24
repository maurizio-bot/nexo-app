# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (la abre coordinación, 24-12 19:10 UTC)
- EL DUEÑO DIO EL SÍ A LAS FUNCIONES NUEVAS (24-12, por escrito a coordinación). Nada a medias; APK 3809 publicada, CI vacío
- ORDEN A: D-4 (claude/d4-editar @ 81aad01ec: escrita, sin correr; juntarla con NEXOCHAT, roja, verde, captura) · D-1 · D-2 · D-5 · D-9 · D-6 · D-11 · D-14 · D-21
- Lo visible: captura a coordinación antes de publicar (se la enseña al dueño); mientras responde, la siguiente tarea. Sale sin esa parte
- NO tocar sin orden: F-159, F-10 (claude/f10-motivo), SEG-M1, SEG-Q, SEG-A etapa 2, D-16, D-20, F-39, F-106
- T-REOF: abierta solo por O6 null, SIN CAUSA, espera registro. NO juntar claude/treof-raiz ni claude/f159-medida
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; `npm ci` en raíz y tests/sim y `bash tests/sim/build.sh wip` en un worktree; en los demás, enlaces a node_modules, tests/sim/node_modules y tests/sim/.deps. zona.js: una a la vez, corta a los ~15 min

## F = B y C en TANDAS (releva a F63-24dic, 24-12 19:45 UTC; F63 pasó de 400k: medir freno_ctx al cerrar CADA tarea)
- CI: ninguna rev/* de F en vuelo. Cuatro ramas subidas y SIN enviar a CI, con prueba propia verde en local: F-105 claude/f105-buscar @ 4aef6a383 · D-12 claude/d12-nombre @ fc7dc2fe0 · D-10 claude/d10-presencia @ 3b1269dce · D-3 claude/d3-teclado @ 11c7390c5. Lo que falta de cada una, en su fila de COLA_F
- ESPERAN AL DUEÑO (vía coordinación, ya avisada): capturas de las cuatro (nexo-private diagnosticos/capturas); D-10, si va encendido de entrada; F-104 (docs/F-104_REPORTAR_24-12.md), a dónde llegan los reportes y quién los lee
- SIGUIENTE: 1) lectura en frío de D-10 (el envío «pv» se rehízo después de la primera) y de D-3 · 2) sus pruebas vecinas · 3) juntar 2 o 3 ramas (chocan en i18n/*_b.js, ci.js, profile.js y main_chats.js), NOVEDADES y --cambio · 4) al llegar el sí, subir.js revisar. Hay más de dos tareas sin subir: no abrir otra hasta mandar alguna
- DESPUÉS: D-7 · D-13 · D-17 · F-150 · F-110 · F-109 · D-18 · D-15 · D-19
- ESPERAN ORDEN, no tocar: F-96, la frase de F-92 B12, el Worker de F-161, F-159, F-10, D-16, D-20, F-39, F-106
- Kotlin en local: Maven responde 429 a ratos y el compilador se quedó sin memoria; en ~/.gradle/gradle.properties poner kotlin.daemon.jvmargs=-Xmx3g (sin confirmar que baste)
- Líneas (tope 1000): net_link.js 999, vault_messages.js 999, chat_stream.js 999, NexoBlePlugin.kt 999 (con D-3), render.js 992 (con F-105)
