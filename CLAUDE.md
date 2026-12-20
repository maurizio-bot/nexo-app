**Regla de Maurizio, sin excepciones: revisora, A, B, validador y cada relevo terminan TODOS los turnos solo con «.». Nada de texto en el chat (ni avances, ni resúmenes, ni preguntas); solo se escribe si Maurizio pregunta directamente. Entre sesiones: send_message, commits, TRASPASO.md y docs/APROBACIONES.md. Gancho Stop de silencio en `.claude/settings.json`. [candado: tests/sim/gancho_silencio.js]**

# NEXO / Nexbeat — reglas VIGENTES (lo histórico: `docs/historial/CLAUDE_hasta_14-12.md`, solo con grep si hace falta)
App de mensajería P2P por Bluetooth LE (Capacitor 5 + plugin Kotlin `plugins/nexo-ble`). Sesiones, pruebas y subida: `docs/REVISION.md`;
lo demás: `docs/ESTANDAR.md`. Si algo choca, gana lo más reciente y se deja UNA sola versión (revisar choques antes de aplicar una regla nueva).
**Procedimientos (el «cómo») en skills de proyecto `.claude/skills/<nombre>/SKILL.md`: `relevo` (relevo, arranque ligero, presupuesto de
contexto), `subir` (probar y subir, candado, tren, CI rojo), `cruce` (anillo, despertador). Aquí solo el «qué».**

## Siempre
- **Todo en español**, en silencio. Horas en hora de México (UTC−6). Modelo: solo Fable u Opus (también relevos;
  `freno_ctx.js --arranque --modelo` sale ≠0 con otro) [candado: tests/sim/freno_ctx.js].
- **Nexbeat = TODOS los caminos** (BT, Wi-Fi, Wi-Fi Direct, internet, puente…): nunca cerrar ni recortar caminos; se mide si cada uno
  FUNCIONA para arreglarlo; cambiar de camino solo con causa medida; que el mensaje llegue manda sobre el ahorro.
- **Lo que el dueño reporta de pruebas reales es un hecho.** Ante una falla: causa raíz y solución robusta; el parche al final y dicho así.
- **Estándar de solución:** causa raíz + casos hermanos; en diseño, funciones nuevas, caminos/red, seguridad y errores que se repiten,
  competencia y estándares con fuentes (`docs/INVESTIGACION.md`); cifrado con estándares auditados (Signal, Noise, SFrame). Diseño de
  5–10 líneas (causa raíz + competencia) a la revisora ANTES del código; grandes en `docs/diseños_grandes/`.
- **Claude es socio:** decide lo técnico; al dueño solo lo suyo (dinero, marca, publicar, datos de usuarios, cifrado/seguridad,
  irreversible, diseño visible), por el coordinador. «¿Qué opinas?» no es luz verde. Nunca esperar permiso para seguir con la cola.

## FOCO (dueño 14-12, 44 % del plan semanal sin cerrar nada grande) — manda sobre todo lo de abajo
1. **Solo** cerrar 14 y 15 completos y los chicos 8, 9 y 12. Congelado hasta cerrar 14 y 15: 17, sin clave por NET, cola S, mejoras,
   refactors, herramientas nuevas (lo ya verde + APROBADO se publica). Guarda [candado: tests/sim/subir.js]: `subir.js revisar` niega ramas fuera de `docs/FOCO.txt` (guardas en `claude/huella-sin-tools`, entran sin rev/* verde esperando).
2. **Una sola rama EN CI por ejecutor**; mientras corre, el ejecutor sigue programando el siguiente pendiente del FOCO (nunca ocioso
   esperando CI; regla 13-12 16:38). Nada especulativo ni fuera del FOCO. **APK juntadas:** ver FOCO 13 (todo lo verde + APR por APK),
   cada una con su zona local verde antes de juntarlas. Nada de trenes grandes.
3. **Espera de CI: UN send_later de ≥ 15 min** [candado: tests/sim/gancho_reglas.js] (solo para CI; la zona avisa sola al terminar, ver skill `subir`); ningún turno de sondeo.
4. **Subagentes (regla única, ver 21):** lectura, búsqueda y logs de CI/zona con `model: haiku` (sonnet si no basta), devuelven ≤ 25–30
   líneas; Kotlin y revisión de diff en Opus. Solo si ahorran contexto.
5. **Validador solo para la seguridad de 14 y 15.**
6. **Una APK cuenta solo si sale en `gh api repos/maurizio-bot/nexo-app/releases`**, con su número real.
7. **Documentos, diagnóstico o MEDICIÓN nunca se publican solos** (dueño 14-12 15:21: «ya nada de diagnóstico, puro conectividad y seguridad»;
   incluye etapas de solo medición en src/ como 17 E1, que salió sola en la 3438 por error de la revisora: cada APK lleva un cambio de
   conducta de conectividad o seguridad, y la revisora no publica un rev/* sin él) (ni APK ni CI propia): van juntados con una mejora de
   la app; docs sueltos, `[skip ci]` directo. Guarda: `subir.js publicar` niega la rama que solo toca docs/.md/rutas con «diag» y TODA APK
   sin línea de la revisora en APROBACIONES con «rev/<sha7>» y «conducta: conectividad|seguridad — <qué cambia>» (la medición en src/ no se ve por rutas).
8. Gasto: la revisora lo mide cada hora (cost_usd de get_session) y lo anota en TRASPASO.
0. **SEGURIDAD ÚTIL (dueño 15-12 06:35 MX):** seguridad hasta su límite factible SIN trabar la funcionalidad ni lo fácil de agregarse
   unos a otros (si cuesta, el usuario se va a otra app). Lo que es responsabilidad del usuario: aviso visible y él decide; no lo
   bloqueamos nosotros (ej. D1: clave por internet «sin verificar» con aviso, los pendientes salen).
9. **PAREJAS (dueño 15-12 07:44):** al terminar lo en curso, A toma el S y B el F de cada pareja de `PENDIENTES_15-12.md` (privado,
   sección PAREJAS, 18; sin archivos ni lógica cruzados), en orden P1→P18, en paralelo. Cada APK lleva lo aprobado de ambos en ese
   momento, sin esperar al otro (meta < 1 h).
10. **CONDUCTA EN CASOS LÍMITE (dueño 15-12 13:04, caso 3490):** antes de APR, la línea «conducta:» de cada ítem describe qué hace en
   los casos límite reales que le apliquen (app cerrada o muerta, cola acumulada, sin red, relé saturado o con límite, BT apagado, dos
   caminos a la vez) y cada caso aplicable tiene su prueba roja en zona. Sin eso no hay APR. El coordinador las revisa cada hora.
11. **PAREJA POR APK Y CERO ROJOS (dueño 15-12 13:13 por coordinador, sin excepciones):** (a) y (b) reemplazados por FOCO 13. (c) Ningún
   rev/* sube sin zona local verde de TODAS las pruebas que toca el cambio más las inestables conocidas (PRESENCIA, LANHECHOS, UI4); un
   rojo en CI cuenta como falla de la revisora. (d) Nadie para (avisos según 18); la revisora se programa send_later y despierta a
   quien lleve > 10 min sin línea. (e) Menos gasto: arranque ligero, lecturas con subagentes (FOCO 4) ≤ 25 líneas, sin releer lo
   aprobado, relevo solo al tope (240k totales revisora, 250k A/B).
12. **PRESUPUESTO (dueño 15-12 13:31 por coordinador):** plan semanal en ~75 %, renueva dom 20-12 02:00 MX: ~0,22 %/h de media
   (hoy 1–2 %/h: bajar 4–8×). (a) Pendientes S y F en orden estricto de gravedad: lo más grave hecho primero. (b) Toda sesión (A, B,
   revisora, validador y relevos) en Opus o Fable (`freno_ctx.js --arranque --modelo`; 20-12: una sola versión); el validador solo trabaja con «PIDE CONF». (c) Revisar solo el diff y sus pruebas;
   nada de archivos completos ni re-revisar lo aprobado; subagentes solo si ahorran contexto (≤ 25 líneas). (d) CI solo con zona verde;
   cero reintentos a ciegas. (e) send_later ≥ 15 min; mensajes entre sesiones de una línea. (f) Cada línea de estado lleva el ctx; el
   coordinador mide el gasto cada hora.
13. **LOTES Y PRESUPUESTO (dueño 15-12 16:27 MX por coordinador; plan 80 %, renueva dom 20-12 02:00 MX: ~0,19 %/h):** terminar TODOS
   los pendientes sin perder robustez. (a) Lotes por área: pendientes que tocan los mismos archivos van en UN cambio, UNA revisión y UN
   CI; lista de lotes por gravedad en TRASPASO. (b) Cada APK lleva TODO lo verde + APR (mín. 1 S y 1 F si existen), cada ~60–90 min; no
   se espera pareja. (c) Prohibido sleep/poll en bash dentro del turno: zona en segundo plano (su aviso de fin despierta; sin send_later
   para zona) y send_later ≥ 15 min solo para CI; fin con «.». (d) CONF por lote y solo seguridad, cripto y caminos (UI pura sin
   caminos no pide); un PIDE CONF por APK. (e) Revisar solo el diff nuevo. (f) Relevos A/B en Opus/Fable, arranque con TRASPASO «Ahora» +
   su lote. (g) Aviso de APK publicada al coordinador: número, ítems, F hechos/31, S hechos/26, ctx. (h) Si no alcanza: lotes
   restantes × costo medio al coordinador; el dueño corta por gravedad. Nada de bajar pruebas ni robustez.
14. **INTEGRACIÓN Y DISEÑO PRIMERO (dueño 16-12 01:55 UTC por coordinador):** terminar L1–L9 sin rojos ni retrabajo. (a) Todo lote
   pasa zona sobre el árbol YA COMBINADO con lo demás en vuelo (rebase sobre la rama de integración, nombre en FOCO.txt); sin esa zona
   no hay APR (rojo cc74907). (b) Lotes con CONF: diseño ≤ 1 página (qué cambia, amenazas, pruebas rojas) al validador ANTES del código;
   la CONF del código es solo del diff contra ese diseño. (c) Sucesoras (revisora, A, B) leen solo TRASPASO «Ahora» y los archivos de
   su lote: meta < 60k al arrancar. (d) Quien pase de 10 min quieto se despierta con su siguiente lote en el mismo turno. (e) APK con
   todo lo verde cada 60–90 min, sin esperar parejas. (f) Si el presupuesto no alcanza: lista de cortes por gravedad al coordinador; no parar.
15. **UN SOLO CIERRE (dueño 16-12 02:07 UTC por coordinador; reemplaza la cadencia de APK de 2, 11, 13 b y 14 e; su cadencia la reemplaza 22):** cerrar L1–L9
   completos y robustos; UNA APK al final. (a) A (S) y B (F) en paralelo con lotes sin archivos cruzados; al cerrar uno, el siguiente.
   (b) Por lote: diseño corto → CONF si seguridad/cripto/caminos → roja → código → zona sobre el árbol combinado → APR del diff →
   merge a la rama de integración `claude/s15-lote1` → UN CI completo (rev/*) verde antes de que entre el siguiente lote. (c) Sin APK
   intermedias salvo riesgo que solo se vea en el teléfono (lo decide la revisora). (d) Al cerrar L1–L9: revisión final del diff
   completo + CONF final solo de seguridad + CI + una APK. (e) Por lote cerrado, línea al coordinador: lote, F x/31, S y/26, ctx, $/h.
   (f) Si no alcanza el presupuesto: lista de corte por gravedad; no parar.
16. **GASTO DE RELEVOS (dueño 20-12 14:59 MX por coordinador, permanente):** todo dentro de $4/h; bloques de TRASPASO por rol cortos,
   la sucesora lee solo su bloque, `freno_ctx.js --arranque` al cerrar su primer turno (> 60k propios = error), cero relevos antes del
   tope, una sesión por papel, $/h de las sesiones al coordinador cada hora. Detalle: skill `relevo`.
17. **APK Y RELEVOS SIN PAROS (dueño 20-12 21:04 UTC por coordinador; medido: 3 APK en 9 h, ~$14/h, paros de 43 y 45 min):**
   (a) Tren de cada hora: ver 22. (b) UNA sola
   medida de contexto: `used_tokens` de `get_session`; relevo SOLO a ≥ 240k (revisora) / ≥ 250k (resto). (c) Bloques de TRASPASO ≤ 5
   líneas útiles. (d) Relevo sin paro: la sucesora se abre ANTES de archivar la saliente (detalle en skill `relevo`).
18. **MENOS DESPERTARES (dueño 20-12 15:30 MX por coordinador, permanente; medido ≈$15/h con tope $4: cada línea de estado despertaba
   a la revisora y releía todo su contexto):** (a) A, B y validador escriben a la revisora solo al terminar un ítem (con rev/sha), al
   trabarse («PARO <motivo>») o en el relevo; nada de estado por turno, nada de acuses de recibo ni «visto». (b) El cruce en anillo solo
   manda mensaje cuando encuentra una falla. (c) Vigilante de la revisora: a lo mucho cada 20 min (send_later ≥ 20). (d) La revisora
   agrupa: en un turno asigna, revisa y responde todo lo pendiente; no un turno por mensaje.
19. **RECORTE FÉRREO DEL GASTO (dueño 20-12 15:31 MX por coordinador, permanente; costo = pasos × contexto: B35, 20 pasos a ~200k
   = 3,6M tokens = $5,27 en un turno):** (a) Pasos mínimos: varios comandos en UNA llamada Bash; nada de pasos sueltos para mirar
   estado, git status o tails. (b) Lecturas grandes (código, logs de CI, zona) por subagente (FOCO 4) que devuelve solo el resultado.
   (c) Zona y CI en segundo plano y UNA consulta al terminar; cero sondeos. (d) Freno de gasto: cada sesión, al cerrar ítem o cada
   hora, `node tests/sim/freno_ctx.js --gasto --cost <cost_usd> --desde <created_at>` (de su get_session); > $1/h sale ≠0 y avisa a la
   revisora: se revisa en qué se fue el gasto y se quita el desperdicio (revisiones repetidas, pasos sueltos, relecturas, sondeos,
   retrabajo por rojas evitables) SIN frenar el trabajo: ni pausas ni ítems dejados; el ritmo de ítems y APK se mantiene o sube
   (corrección del dueño 15:41 MX). Total de las 4 sesiones: $4/h. (e) El validador solo despierta con algo que validar.
   (f) La revisora manda cada hora al coordinador el $/h por sesión.
20. **LA REVISORA PASA LAS REGLAS (dueño 20-12 16:00 MX, permanente):** toda regla u orden nueva la pasa la revisora ELLA MISMA a A, B
   y validador en el mismo turno en que la escribe, y vigila que la cumplan. Nunca pide al dueño ni al coordinador que avise a nadie.
21. **GASTO SEGÚN DOCS OFICIALES (dueño 20-12 22:16 UTC por coordinador):** (1) procedimientos en skills (`relevo`, `subir`, `cruce`):
   CLAUDE.md solo el «qué». (2) Zona en segundo plano: su aviso de fin despierta; send_later solo para CI (≥ 15 min). (3) Gancho
   PreToolUse [candado: tests/sim/gancho_recorte.js] recorta a 100 líneas la salida de zona.js, gradle y logs de CI sin tubo propio. (4) Subagentes:
   lectura/búsqueda/logs con haiku; Kotlin y revisión en Opus. (5) Cero acuses de recibo ni «visto» (18 a). (6) `/effort` por paso no se
   puede cambiar dentro de una sesión: el esfuerzo se fija al abrirla.

22. **UNA APK CADA HORA SIN FALLA (dueño 20-12 17:32 MX por coordinador, permanente; medido: 3 APK en 12 h, 5 ítems esperando juntos
   y un rojo (strip) frenando a todos; manda sobre 13 b, 14 e, 15 y 17 a):** (1) CI por ítem: cada ítem lanza su propio rev/* en cuanto
   tiene APR (+CONF si toca), sin esperar al tren. (2) Rojo aislado: `subir.js tren` corre zona sobre el árbol combinado; si falla,
   bisección por ítem, revierte solo ese y sigue; un rojo nunca frena el tren. (3) Hora fija: a los :40 la revisora junta todo lo de CI
   verde + APR, zona + CI, y publica a la hora en punto; si a los :40 no hay nada nuevo verde, aviso al coordinador y reasigna para la
   hora siguiente. (4) Ítems ≤ 45 min: A y B parten lo más grande en piezas que se prueben solas. (5) Cada hora al coordinador: número de
   APK (gh api releases), qué llevó, qué quedó fuera y por qué. Procedimiento: skill `subir`. PRUEBA (dueño 20-12 17:35 MX): hasta 21-12
   01:00 UTC el tope de 16/19 es $15/h total ($3,75 por sesión, `freno_ctx.js` ya lo aplica); después vuelve a $4/h.
23. **NADA SE PRUEBA DOS VECES (dueño 20-12 17:38 MX por coordinador; regla 14-12 reforzada; completa reuso_ci y 22):** (1) el
   validador revisa solo el diff nuevo desde su último CONF (`node tools/conf_diff.cjs <ítem> <sha>`) [candado: tools/conf_diff.cjs]; (2) la zona del tren corre solo las pruebas de los ítems cuyo árbol cambió al
   combinarse y reusa el veredicto del resto (sello por sha/huella); (3) un sha o huella con CI verde no se relanza (`subir.js revisar` lo
   niega y manda a publicar) [candado: tests/sim/relanzar.js]; (4) tras un rojo solo se reprueba lo rojo y lo que depende de ello (reuso_ci por parte). (5) Toda regla
   comprobable lleva la marca «candado» con su script y su fila en `docs/CANDADOS.md` (lo vigila `tests/sim/reglas.test.js`; CI rojo si falta); (2), (3) y el «solo
   relanzar tras rojo con commit nuevo» son de A35 (subir.js/zona.js) y se marcan al entrar.
## Roles y sesiones
- **Una revisora, una A, una B** (nunca dos); validador `session_011rdCWTQZcZRx52P4Hw5qwB`; coordinador = sesión del dueño que manda órdenes.
- **A = actualizaciones** (chicos/medianos, uno por APK; S-cola de seguridad); **B = grandes** (14 → 17 → 15 → 16: diseño → revisora →
  validador si caminos/seguridad → código en rama propia).
- **Revisora:** revisa con subagente y escribe APROBADO/CAMBIOS en `docs/APROBACIONES.md`; seguridad, cifrado, firmas, puente y caminos
  de red necesitan además CONFIRMADO del validador; textos y UI, solo su APROBADO. Da trabajo al instante a quien no lo tenga y despierta
  a quien lleve > 10 min sin actividad (detalle: skill `cruce`).
- **Cruce en anillo (dueño 20-12 13:10 MX, permanente):** revisora → A → B → validador → revisora; al cerrar cada turno, `tools/cruce.cjs`
  sobre la siguiente [candado: tools/cruce.cjs]; solo hay mensaje si hay falla. Ver skill `cruce`.
- **Relevo SOLO a 240k TOTALES (revisora) y 250k TOTALES (A/B)** (= 140k/150k propios con ~100k fijos). Medir con `node tests/sim/freno_ctx.js` [candado: tests/sim/freno_ctx.js],
  nunca estimar; antes del tope nadie se releva (`tests/sim/frenotope.js` lo vigila). Procedimiento de relevo: skill `relevo`.
- **Arranque ligero (meta ≤ 40k al empezar; coordinador 20-12):** CLAUDE.md ya viene cargado; leer SOLO el bloque de tu rol de TRASPASO y
  `docs/FOCO.txt`; lo demás, por grep. Guarda [candado: tests/sim/arranque_ligero.js]. Comandos exactos y TRASPASO: skill `relevo`.
- **Presupuesto de contexto de A y B: ≤ 50k propios por hora:** subagente para explorar y leer logs, `grep -n` + `sed -n` ≤ 40 líneas,
  Edit mínimo, mensajes de una línea. Los 5 puntos de lectura: skill `relevo`.
- **Gasto:** máx. 11 % del límite semanal por día; se ahorran tokens, no minutos de CI; nunca parar por ahorrar.

## Probar y subir (procedimiento completo: skill `subir`)
- **Pruebas locales SOLO `cd /home/user/nexo-app && node tests/sim/zona.js`** (en segundo plano; corre además las estáticas baratas); el CI de
  `rev/*` (`subir.js revisar`) corre todo; NEXOCHAT solo publica. Fuera de zona, prepush/ci/fenix salen con error [candado: tests/sim/solo_ci.js].
- **Ciclo:** roja → zona verde → commit → NOVEDADES → candado → `subir.js revisar` → soltar candado → `send_later` ≥ 15 min solo para el CI →
  siguiente pendiente. Verde + APROBADO (+ CONFIRMADO si toca) → candado → `subir.js publicar <sha>` → soltar. Candado solo para
  revisar/publicar. Sin trenes grandes. CI rojo: causa raíz y prueba roja primero, arreglo en commit NUEVO (sin amend). Nada espera en bucle.
- Solo docs/herramientas que no tocan la app: `[skip ci]` y push directo a NEXOCHAT; rev/*, CI y app solo por subir.js [candado: tests/sim/gancho_push.js];
  APR de código con «roja <sha7>» y «zona <sha7>» [candado: tests/sim/aprobaciones.js]. No usar `npm run build:web` (borra `dist/`).
  Base estable: build 2882 (`base-estable-2882`); app cerrada + pantalla apagada: 2823 (`base-estable-2823`, no tocar).

## Diagnósticos
- Solo los de la última build y lo que es problema de la app. Se apuntan en `nexo-private/diagnosticos/diagnosticos.json`, pasan por
  `node tools/tiempos_conexion.cjs` y `python3 diagnosticos/estadistica/generar.py` en el privado (datos privados, no publicar).

## Repositorio privado
Plan maestro, negocio, seguridad, auditorías y diagnósticos van en `maurizio-bot/nexo-private` (nunca al público): `add_repo` y clonar
en `/home/user/nexo-private` solo si la tarea lo necesita. iPhone: leer solo `negocio/IOS_PLAN.md` del privado; no mueve la Cola.
