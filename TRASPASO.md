# TRASPASO — lo único que se lee al empezar

**RELEVO A ~150 000 TOKENS (dueño 13-12 14:01) en revisora, A y B:** cada turno relee todo el contexto; a ~350k costaban $13–18 c/u. Medir con `get_session` → `context_usage.used_tokens`.

**SIN CANDADOS NI REGLAS DE PROCESO (dueño 13-12 13:25): `cbfedf0`** (sin ganchos en .claude/settings.json; subir.js sin B7/B17; CI solo con las pruebas de la APK). Las sesiones reciben órdenes del coordinador.

**LOTE DE BLOQUEOS APLICADO (13-12 13:33 México): `0ecaa8f`** (B17b «DESCARTADA rev/<sha7>» + tope B17 2 h, candado por paquete, K6 de atasco, Stop de silencio). Ya rige el candado por paquete: `candado.js tomar <tema> --archivos a,b`.

**ALTO (13-12 07:11, APROBACIONES 090263d): nada del puente se sube sin APROBADO de la revisora Y CONFIRMADO de `session_011rdCWWCa8NShqfkZQLK3p6` (esquema de abajo, punto 2).**
****Roles (dueño 13-12, manda sobre lo anterior):** el ejecutor hace el código; la revisora revisa y APRUEBA (o pide CAMBIOS) los diseños y paquetes del ejecutor y vigila que trabaje; el coordinador (Claude Duet) supervisa a la revisora: reglas, tiempos, problemas graves y dudas que ella le escale. Los 7 paquetes que esperaban APROBADO (b0e178d) los aprueba ahora la revisora nueva, empezando por el puente f88af55 contra las 3 faltas de f4fca16. Las notas del coordinador ya escritas en APROBACIONES (cd35449, 65b1fa1–7bdfeeb) son insumo para ella.** **Esquema de aprobación (dueño 13-12, «Sí, aplícalo»):** (1) paquetes normales: la revisora aprueba y publica sin esperar al coordinador; después la sesión del coordinador `session_011rdCWWCa8NShqfkZQLK3p6` audita cada aprobación sin bloquear y, si halla una falla, la pone primera en la Cola y la anota en `docs/APROBACIONES.md` como «falla de revisión». (2) Seguridad, cifrado, firmas, puente de llamada y caminos de red: tras su APROBADO la revisora manda el paquete a `session_011rdCWWCa8NShqfkZQLK3p6` con `send_message`; no se publica hasta que esa sesión escriba CONFIRMADO o CAMBIOS en `docs/APROBACIONES.md`. (3) Más de 15 min sin avance (ejecutor parado, CI atorado, sin sesión siguiente): la revisora corrige la causa y avisa a `session_011rdCWWCa8NShqfkZQLK3p6`; si no se resuelve, ella lo escala. **Dos ejecutores (dueño 13-12):** la revisora mantiene siempre DOS ejecutores activos («Sigue A» y «Sigue B»); les reparte paquetes de la Cola que no toquen los mismos archivos y cada uno toma el candado de su paquete; si uno se queda sin trabajo o pasa su relevo, ella abre al siguiente en < 15 min. Primero los 7 con prueba roja de b0e178d: puente f88af55 con las CAMBIOS de cd35449, luego P6c, vaivén, «no probó», grandes, D1 y D2. Los grandes (14 caminos con un solo decisor, 15 I2 migración atómica, 16 lote 2 de auditoría) los diseña un hilo del coordinador en `docs/diseños_grandes/`; no se empiezan hasta que su diseño esté ahí. **Hoy `candado.js` es de sesión ÚNICA (B7): el primer paquete de A es pasarlo a candado por paquete (tema + archivos, máx. 2, sin solaparse), en `candado.js`, `gancho_bash.js` y `subir.js`; hasta entonces B prepara su paquete sin commit de código.**
> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 15:06 México · por `session_011rdCWXTFD8rW7pAo9Wgbn9` (A; relevo a ~300k con S2 en código WIP subido; «Sigue A» lo abre la revisora). B: relevo de `session_011rdCWUQ6NmSMbAosYLG9hg` (~195k) escrito 13-12-2026 15:33.
Revisora: `session_011rdCWUSdBJDQW5efc3MMcB` (relevo 14:08) (rama + sha antes de cada `subir.js revisar`/`publicar`; antes, leer `docs/APROBACIONES.md`).
## Ahora
- **APK 3341 publicada y verde.** **Tren 2 PUBLICADO 14:31:** rev/34c56c6 verde #3347 → NEXOCHAT 1a2c597 (D2 + P6c + vaivén + S1 + S1b; arreglo
  Kotlin 3457685: link_dial.json regenerado + DUP_RSSI_DB en LinkFsmTest). **APK 3348 verde 14:53** (AREAS al día).
- rev/5f8acdf (S1 solo, rojo fotocalidad «#nexo-est-hint bajo #ble-panel») = INESTABLE: 4/4 verde en local sobre c5b3935 y en su CI. Queda descartado.
- **Archivos grandes por relés:** `claude/grandes-reles-1797177447` = **fb3ee7e** (rojas 857ffdd): APROBADO 13:58 + CONFIRMADO 14:05 → tren 3 tras el
  tren 2 de B (no publicarlo aparte).
- **D1 ANOM/T:** `claude/d1-anom-t-1797173863` = **c25c00a** (roja 9cc54db = diaganom2.js, en ci.js; zona aa2b2b6b96): enganche hecho (noack en
  `_onAckTimeout`, T envío en `_applyAck`/rendirse, T conn en `_setDeviceState`, dup en ble_receive, hueco desde `_rutaEnl`). **APROBADO** (4531d04). **Tren 3 (B):** `claude/tren3-grandes-d1-1797193975` = **5398710** (grandes fb3ee7e + D1 c25c00a + a19b37d `blob_tope.js` [#3349 rojo syncocupado por @noble] + a07e035 zona por grafo de imports y .mjs, pedido del coordinador); rev/5398710 en CI (f824d7b DESCARTADA). Visto de la revisora a a19b37d (ef0abd5); falta visto a a07e035. Publicar en verde y avisar nº/hora a revisora, coordinador y hilo del dueño …UKr8HVgfEcyBMv85d.
- **B siguiente:** (a) D1 en rama aparte chica (tren 4): `diag_v2.camDeDispositivo` no reconoce MAC de 12 hex sin «:» (MSG con cam=?) y hora doble en EVENTOS v2, cada uno con roja; (b) **S3 código** (CONFIRMADO 317a928 + 7fdcfc7) en `claude/s3-soloadmin-1797194662` = 791c940 sobre la roja gsysoloadmin (sin tocarla): `gsWriteOk` único en group_state.js; vivo (directo/sobre/gsy/edit/pin/dsp) = estado de hoy; ghr = estado de su hora (g.sl) + fuera lo posterior a mi alta o futuro +2 min; vote/del fuera del filtro. Contrapruebas gruposoloadmin, grupohistorial, sincro2, gruposadmin_unit. ble_ack.js en 999: lo siguiente que crezca ahí, partirlo.
- **S2 E1 de control (A):** `claude/s2-e1control-1797192970` = **7b06aa1** (WIP). Diseño APROBADO + CONFIRMADO (APROBACIONES 14:35/14:45/14:50, 4 condiciones).
  Rojas: e1control (F1 F2 W1 W2 Y1 F3 T1 T2), e1reflejo (R1 R2 R3), e1bandera (D), e1repetido (ESPACIO, A LA VEZ); ya en ci.js. Código hecho: `src/vault/e2e_ctl.js`
  (C1 Noise K/X, huella síncrona, ventana ±10 min, piso de arranque), `e2e_proto` (e2eSealControl/e2eOpenControl/e2ePeerC1, huella E1 canónica, E1 de contacto
  en el 2 fuera), Fénix (trozo C1 por internet y por Bluetooth vía `_sendFileBest`; clave fija por guardián, no pisa), wifi_direct/caminos ('wa'/'ya' C1 atado al
  id), ble_privacy (k2 C1, ts monótono, sin la llave propia), ble_keys (c1 + firma 'kf' «nexo-kx-3», fija), ble_ack_resume (`_fxC1File`). Medido VERDE local:
  las 4 rojas, caminosnuevos, wd*, rid*, kx*, fenix3/piezas/pin/oprf/entorno. **FALTA:** zona.js entera (cortada por el relevo), revisora → CONFIRMADO del
  coordinador → tren. Prueba-cambiada en 7b06aa1 (fenixentorno E11 y precondición de e1reflejo). Ojo: `fenix.js` (sim) ya fallaba en la base 860703a (no está en ci.js).
## Cola
0. **A (relevo):** S2 7b06aa1: `node tests/sim/zona.js` verde → rama+sha a la revisora → CONFIRMADO → tren (con D1 y grandes).
1. **B (relevo):** confirmar la APK del tren 2 (TRASPASO/AREAS, «### APK N» en NOVEDADES con el paquete siguiente); luego el paquete de seguridad que le
   reparta la revisora (S3 `gsCan` si S2 sigue con A), diseño + roja primero, sin tocar los archivos de S2/D1. Tren 3 de A: grandes + D1.
2. **Seguridad primero (coordinador 13-12, prueba 3341; privado `seguridad/COLA_3341.md` 9f3758c manda en el detalle), justo tras el puente y por delante de lo no-seguridad sin código, cada una con roja antes y CONFIRMADO del escriba antes de publicar:** S2 E1 de control (E-2+E-3+P-17) → S3 grupo solo-admin con `gsCan` único (E-5, `ghr`) → S4 N10+M5+P-5+P-6 reapunte con kx (16 E1) → S5 en reposo E-4+P-26+P-27+I2 (15) → S6 diagnósticos E-6+P-31 técnico → S7 Fénix fq/H4+P-23 (16 E2) + P-21/P-18/P-24/P-22/P-25 técnicos + P-19 verde en CI → S8 buzón E-7+P-12+P-13+P-16 → S9 primer contacto E-11+P-14+P-15 → S10 P-1+P-29 → S11 14A (16 E3) → S12 I3 → S13 tandas chicas (2 por paquete). Decisiones del dueño P-19/E-8/P-20/P-21/P-24/P-31/P-32/P-33e-f: APROBACIONES 13-12 17:40 (ya en S6, S7, S13).
4. Registrar en ci.js cada roja al arreglarla. INVESTIGACION al día (P6c y «no probó», c2fea6d). Revisora: archivos por relés hecho.
## Esperando al dueño
- Registro crudo de diagnósticos (o NEXO_DIAG_PRIV en el entorno) para confirmar ab2f, vaivén y «no probó».
- **Platicar (12-12 02:00):** al borrar un contacto, ¿qué pasa con la conversación? · Aviso de seguridad de G (.part 24 h). · Seguridad 3341: decidido (APROBACIONES 13-12 17:40), solo falta que el dueño declare P-33d en Play.
## Cuidado
- Diseño → revisora (APROBADO en `docs/APROBACIONES.md`) ANTES de código — REVISION.md §Estándar 7.
- Cambiar una comprobación de prueba pide `-m "Prueba-cambiada: …"` con lo medido (B19). Commit y push en comandos separados (B2).
- i18n nuevos en `xx_b.js`; NexoBlePlugin.kt lleno (lo nuevo en Plugin*.kt); el nombre NUNCA en el anuncio Bluetooth.
- Si falta jsdom: `npm install` en tests/sim; builds/wip con `bash tests/sim/build.sh wip` (nunca compilar la web dentro del repo).
