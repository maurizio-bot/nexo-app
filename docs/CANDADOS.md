# CANDADOS — cada regla y qué la hace imposible de saltar (dueño 20-12: ninguna regla se salta; lo comprobable va a código)
Lo vigila `tests/sim/reglas.test.js` (en CI): toda fila sin «sin candado:» ni «pendiente A35» necesita su script (existe) y su prueba
registrada en `tests/sim/ci.js`; falta una fila de FOCO 0–23, Siempre, Roles, Probar y subir, FOCO.txt, prompt_sucesora o REVISION, o
un `[candado: …]` de CLAUDE.md que no esté aquí → rojo. «pendiente A35» = lo hace la sesión A35 (subir.js, zona.js, tren.js,
roja_zona.js); el test las cuenta e imprime. Regla nueva → fila nueva en el mismo commit.

| Regla | Qué la impone hoy | Cómo se salta | Candado (script) | Prueba roja |
|---|---|---|---|---|
| Regla 1 (encabezado): turno termina solo con «.» | gancho Stop/SessionStart/UserPromptSubmit | la 2.ª pasada con «repite» deja pasar (traspaso) | `tests/sim/gancho_silencio.js` | `gancho_silencio.test.js` |
| Siempre: todo en español, horas MX | texto | escribir en otro idioma | sin candado: el idioma y la hora de un texto libre no se juzgan por código sin falsos positivos; lo corrige la revisora | — |
| Siempre: modelo solo Opus o Fable (también relevos; FOCO 12 b y 13 f unificados) | `freno_ctx.js --arranque --modelo` sale ≠0; cruce marca otro modelo | no correr --arranque (lo ve el cruce) | `tests/sim/freno_ctx.js`, `tools/cruce.cjs` | `freno_ctx.test.js`, `cruce.test.js` |
| Siempre: Nexbeat = todos los caminos, no recortar | diseño + CONF del validador | quitar un camino en código | sin candado: «recortar un camino» es juicio de diseño; lo frenan revisora y validador en la CONF | — |
| Siempre: lo que reporta el dueño es un hecho; causa raíz | texto | parche sin causa raíz | sin candado: la causa raíz no se mide por código; la revisora no da APR sin ella | — |
| Siempre: estándar de solución y diseño antes del código | APROBACIONES (diseño APROBADO) | código sin diseño aprobado | sin candado: el repo no liga un commit a su diseño; la roja previa sí (fila «APR con roja y zona») | — |
| Siempre: Claude es socio; al dueño solo lo suyo | texto | preguntar al dueño lo técnico | sin candado: decisión de conversación | — |
| FOCO 0 seguridad útil sin trabar | criterio | bloquear de más | sin candado: equilibrio de producto, lo juzga la revisora | — |
| FOCO 1 y FOCO.txt: solo ramas de docs/FOCO.txt pasan `subir.js revisar` | `subir.js revisar` niega; el gancho niega el rev/* a mano | antes: `git push HEAD:rev/x` a mano (cerrado por gancho_push) | `tests/sim/gancho_push.js` (rev/* solo por subir.js) | `gancho_push.test.js` |
| FOCO 1: prueba de la guarda de ramas dentro de subir.js | `tests/sim/subir.js` | — | pendiente A35 (prueba registrada de la guarda FOCO.txt) | — |
| FOCO 2 una rama en CI por ejecutor; nunca ocioso | texto | dos rev/* del mismo ejecutor | sin candado: subir.js no sabe qué sesión subió cada rev/*; el cruce marca > 10 min quieto | — |
| FOCO 3, 12 e, 13 c, 19 c, 21 · 2: espera de CI con UN send_later ≥ 15; sin sleep ni sondeo | gancho PreToolUse | antes: `sleep`, `gh run watch`, espera.js, send_later corto | `tests/sim/gancho_reglas.js` | `gancho_reglas.test.js` |
| FOCO 4 y 21 · 4 subagentes haiku para leer, Opus para Kotlin/revisión | texto | subagente caro para leer | sin candado: el propósito de cada subagente no se ve desde un gancho | — |
| FOCO 5 validador solo para seguridad | texto | pedir CONF de UI | sin candado: qué es «seguridad» es juicio de la revisora | — |
| FOCO 6 una APK cuenta solo si sale en releases | texto | contar una APK no publicada | sin candado: es un criterio de conteo en los avisos | — |
| FOCO 7 docs/diag/medición no se publican solos; línea «conducta:» | `subir.js publicar` | — | pendiente A35 (prueba registrada de la guarda de publicar) | — |
| FOCO 8 y 19 d gasto medido cada hora | `freno_ctx.js --gasto` | no correrlo | `tests/sim/freno_ctx.js` | `freno_ctx.test.js` |
| FOCO 9 parejas S/F en orden | TRASPASO | tomar otro ítem | sin candado: el orden de trabajo vive en el privado y en TRASPASO | — |
| FOCO 10 conducta en casos límite antes de APR | `subir.js publicar` exige «conducta:» | describir sin casos límite | sin candado: qué casos aplican es juicio; la roja previa la exige aprobaciones.js | — |
| FOCO 11 c, 12 d, 14 a: zona verde sobre el árbol combinado antes del rev/* | `roja_zona.js` (A35) | subir sin zona | `tests/sim/roja_zona.js` | `rojazona.test.js` |
| FOCO 11 e, 16, 17 b: relevo solo al tope 240k/250k | freno_ctx + gancho Stop + frenotope + cruce | relevar antes o pasar el tope | `tests/sim/freno_ctx.js`, `tests/sim/frenotope.js` | `freno_ctx.test.js`, `frenotope.js` |
| FOCO 12 presupuesto (a, c, f) | texto | revisar archivos completos | sin candado: qué se lee y en qué orden no se ve desde el repo; el freno de gasto mide el resultado | — |
| FOCO 13 lotes por área | TRASPASO | lotes cruzados | sin candado: el corte en lotes es juicio de la revisora | — |
| FOCO 14 b y FOCO 15: diseño ≤ 1 página al validador; un solo cierre | APROBACIONES | código sin CONF de diseño | sin candado: FOCO 15 (cadencia) lo reemplaza FOCO 22; el diseño previo no se liga a un commit | — |
| FOCO 16 sucesora > 60k propios al arrancar | `freno_ctx.js --arranque` (≠0) | no correr --arranque | `tests/sim/freno_ctx.js` | `freno_ctx.test.js` |
| Roles: A y B ≤ 50k propios por hora (60k + 50k/h desde created_at) | `freno_ctx.js --hora` (≠0, sale 6) | no correr --hora | `tests/sim/freno_ctx.js` | `freno_ctx.test.js` |
| FOCO 17 a y 22 (1–2): tren por ítem, rojo aislado | `subir.js tren` | — | `tests/sim/tren.js` | `tren.test.js` |
| FOCO 17 c–d: TRASPASO ≤ 5 líneas, sucesora antes de archivar | arranque_ligero.js (bloques) | archivar sin sucesora (lo marca el cruce) | `tests/sim/arranque_ligero.js`, `tools/cruce.cjs` | `arranque_ligero.js`, `cruce.test.js` |
| FOCO 18 menos despertares (a, b, d) | texto | mensajes de estado | sin candado: send_message es herramienta fuera del repo y su contenido es libre | — |
| FOCO 18 c vigilante ≥ 20 min | gancho_reglas (≥ 15 para todo send_later) | send_later de 15–19 del vigilante | sin candado: el gancho no distingue el vigilante del CI; el mínimo de 15 sí está en `tests/sim/gancho_reglas.js` | — |
| FOCO 19 a–b pasos mínimos, lecturas por subagente | texto | 20 pasos sueltos | sin candado: el número de pasos por turno no lo ve un gancho; lo mide el freno de gasto | — |
| FOCO 20 la revisora pasa las reglas | texto | pedirlo al dueño | sin candado: es conducta entre sesiones | — |
| FOCO 21 · 3 recorte de salida de zona/gradle/CI | gancho PreToolUse | tubo propio | `tests/sim/gancho_recorte.js` | `gancho_recorte.test.js` |
| FOCO 22 · 2 rojo aislado: zona del tren y bisección por ítem (sale solo el culpable) | `subir.js tren` + `tren.aislarRojos` | un rojo frena el tren | `tests/sim/tren.js` | `tren.test.js` |
| Relevo: no archivar con trabajo sin subir (unpushed_work) | skill relevo | archivar con commits sin push | `tests/sim/archivar.js` | `archivar.test.js` |
| FOCO 22 · 3–5 hora fija :40 y aviso por hora | texto | saltarse la hora | sin candado: no hay reloj de sesiones en el repo; el cruce marca > 10 min quieto | — |
| FOCO 22 · 4 ítems ≤ 45 min (y aviso de ítem > 45 min) | texto | ítem largo sin aviso | sin candado: no hay reloj de ítem en el repo; lo vigila la revisora en el cruce | — |
| FOCO 23 · 1 validador solo el diff desde su CONF | conf_diff | revisar todo | `tools/conf_diff.cjs` | `reglas.test.js` |
| FOCO 23 · 3–4 no relanzar un árbol con CI verde/en curso; tras rojo, commit nuevo que cambie el árbol o que corrija los archivos de TODAS las pruebas rojas (dueño 22-12) | `subir.js revisar` + relanzar.js; gancho_push niega `gh run rerun` | relanzar con subir.js un sha verde | `tests/sim/relanzar.js` | `relanzar.test.js` |
| FOCO 23 · 2 zona del tren solo de ítems cuyo árbol cambió; zona por huella y prueba | caché por huella de prueba (zona_mapa), compartida con la zona del tren (ZONA_CACHE) | repetir pruebas | `tests/sim/zona_mapa.js` | `tren.test.js` |
| FOCO 23 · 5 toda regla comprobable con candado | este archivo + reglas.test.js | regla sin fila | `tests/sim/reglas.test.js` | `reglas.test.js` |
| Roles: una revisora, una A, una B | cruce (archivada sin sucesora) | dos sesiones del mismo papel | sin candado: list_sessions está fuera del repo; la revisora archiva duplicadas | — |
| Roles: APR de código con roja antes y zona verde (desde 20-12 23:45 UTC) | gancho de push + zona estática | APR sin roja ni zona | `tests/sim/aprobaciones.js`, `tests/sim/gancho_push.js` | `aprobaciones.test.js` |
| Roles: cruce en anillo | cruce.cjs | no correrlo al cerrar turno | `tools/cruce.cjs` | `cruce.test.js` |
| Roles: arranque ligero ≤ 40k | arranque_ligero.js | prompt que manda leer archivos enteros | `tests/sim/arranque_ligero.js` | `arranque_ligero.js` |
| Roles: ≤ 50k propios por hora (A/B) y ≤ 11 %/día | texto | leer de más | sin candado: no hay medida por hora del contexto ni del plan semanal en el repo | — |
| Probar y subir: pruebas locales solo con zona.js | solo_ci.js | `CI=true` a mano en local | `tests/sim/solo_ci.js` | `solo_ci.test.js` |
| Probar y subir: rev/* y CI solo por subir.js; app a NEXOCHAT solo por publicar; docs/herramientas con [skip ci] | gancho PreToolUse | antes: push a rev/*, gh workflow run, rerun, src/ directo | `tests/sim/gancho_push.js` | `gancho_push.test.js` |
| Probar y subir: CI que no arranca (paths de build-apk.yml; push que no lanza run) | paths con «!» + arranque_ci (dispatch) | .md dentro de src/ o tests/ | `.github/workflows/build-apk.yml`, `tests/sim/arranque_ci.js` | `ci_docs.js`, `arranque_ci.js` |
| Probar y subir: candado B7 solo para revisar/publicar | candado.js | — | `tests/sim/candado.js` | `candadopaq.js` |
| Probar y subir: CI incremental tras rojo (commit nuevo, sin amend) | reuso_ci.js | amend/rebase | `tests/sim/reuso_ci.js` | `reusoci.js` |
| Probar y subir: no `npm run build:web`; base-estable-* no se toca | gancho PreToolUse | antes: correrlo a mano | `tests/sim/gancho_reglas.js` | `gancho_reglas.test.js` |
| prompt_sucesora: arranque con `--arranque --ctx --modelo` y sin lecturas enteras | freno_ctx + arranque_ligero | prompt viejo | `tests/sim/freno_ctx.js`, `tests/sim/arranque_ligero.js` | `freno_ctx.test.js`, `arranque_ligero.js` |
| prompt_sucesora: vigilante 2 (rev/* con run de CI en ≤ 2 min) | arranque_ci.js en subir.js | — | `tests/sim/arranque_ci.js` | `arranque_ci.js` |
| prompt_sucesora: vigilante 4–6 (paros, gasto, APK por hora) | texto | — | sin candado: vigilancia entre sesiones con get_session, fuera del repo | — |
| REVISION oro 1: a NEXOCHAT solo lo verde en rev/* | build-apk.yml (sello) + gancho_push | push de app directo (cerrado) | `tests/sim/gancho_push.js` | `gancho_push.test.js` |
| REVISION oro 2–4: paquete chico, roles, esperar hechos | texto | — | sin candado: tamaño de paquete y calidad de una prueba son juicio de revisión | — |
| REVISION oro 5: sesión corta (topes en propios) | frenotope.js | umbral menor sin «propios» | `tests/sim/frenotope.js` | `frenotope.js` |
| REVISION estándar 8: regla nueva = revisar choques | texto + esta tabla | dejar dos versiones | sin candado: el choque de sentido entre textos no se detecta por código (sí los ya vistos: sonnet en freno_ctx.test, umbrales en frenotope) | — |
| Probar y subir: turno de publicar (dueño 21-12): un verde no queda viejo porque la otra ejecutora publicó en medio | `subir.js revisar` toma el turno (docs/TURNO_PUBLICAR.txt en NEXOCHAT, commit atómico) o se niega; `publicar` lo suelta | empujar un rev/* a mano (cerrado por gancho_push) | `tests/sim/turno_publicar.js` | `turno_publicar.test.js` |
