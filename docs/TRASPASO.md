# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (la abre coordinación, 24-12 19:10 UTC)
- EL DUEÑO DIO EL SÍ A LAS FUNCIONES NUEVAS (24-12, por escrito a coordinación). Nada a medias; APK 3809 publicada, CI vacío
- ORDEN A: D-4 (claude/d4-editar @ 81aad01ec: escrita, sin correr; juntarla con NEXOCHAT, roja, verde, captura) · D-1 · D-2 · D-5 · D-9 · D-6 · D-11 · D-14 · D-21
- Lo visible: captura a coordinación antes de publicar (se la enseña al dueño); mientras responde, la siguiente tarea. Sale sin esa parte
- NO tocar sin orden: F-159, F-10 (claude/f10-motivo), SEG-M1, SEG-Q, SEG-A etapa 2, D-16, D-20, F-39, F-106
- T-REOF: abierta solo por O6 null, SIN CAUSA, espera registro. NO juntar claude/treof-raiz ni claude/f159-medida
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; `npm ci` en raíz y tests/sim y `bash tests/sim/build.sh wip` en un worktree; en los demás, enlaces a node_modules, tests/sim/node_modules y tests/sim/.deps. zona.js: una a la vez, corta a los ~15 min

## F = B y C en TANDAS (releva a F64-24dic, 24-12 20:29 UTC)
- ORDEN DEL DUEÑO (24-12 20:20 UTC, vía coordinación): no empezar ninguna función nueva. Se termina lo aprobado y luego pendientes de antes
- EN CI: rev/cc756ed (run 51661729510) = D-12 + D-3, rama claude/junta-f3. Verde → `subir.js publicar cc756ed` SOLO si coordinación confirmó el sí del dueño (preguntado); luego la APK al historial de NOVEDADES y a la cola
- D-10 lista en claude/d10-d3 @ 9f0451ce5: espera el SVG del pulpito que manda coordinación. Al llegar: ponerlo, prueba, captura, juntar NEXOCHAT (choca en i18n/*_b.js, main_chats.js, profile.js, NombresWeb), correr net, lan, simbolobt, malasenal y nombrecabecera, --cambio y revisar
- SIGUIENTE: F-92 C33 (la cuenta diaria en el nativo) y su tercer paso (quitar; lista en su fila; la tabla, en nexo-private diagnosticos/REVISION_DIAGNOSTICO_23-12.md) · después F-32 parte 2 (necesita un resumen diario del dueño con «Nexbeat en segundo plano»; preguntado a coordinación)
- ESPERAN ORDEN, no tocar: D-7 (parada; diseño en nexo-private docs), F-104, F-96, F-92 B12, el Worker de F-161, F-159, F-10, D-16, D-20, F-39, F-106 y las demás funciones nuevas
- El vigilante de paros y su candado no los toca nadie (CLAUDE.md). zona.js: una a la vez; no cambiar archivos del worktree mientras corre. Kotlin en local compila si se reintenta (Maven da 429)
