# TRASPASO — lo único que se lee al empezar

**RELEVO A ~150 000 TOKENS (dueño 13-12 14:01) en revisora, A y B:** cada turno relee todo el contexto; a ~350k costaban $13–18 c/u. Medir con `get_session` → `context_usage.used_tokens`.

**SIN CANDADOS NI REGLAS DE PROCESO (dueño 13-12 13:25): `cbfedf0`** (sin ganchos en .claude/settings.json; subir.js sin B7/B17; CI solo con las pruebas de la APK). Las sesiones reciben órdenes del coordinador.

**LOTE DE BLOQUEOS APLICADO (13-12 13:33 México): `0ecaa8f`** (B17b «DESCARTADA rev/<sha7>» + tope B17 2 h, candado por paquete, K6 de atasco, Stop de silencio). Ya rige el candado por paquete: `candado.js tomar <tema> --archivos a,b`.

**ALTO (13-12 07:11, APROBACIONES 090263d): nada del puente se sube sin APROBADO de la revisora Y CONFIRMADO de `session_011rdCWWCa8NShqfkZQLK3p6` (esquema de abajo, punto 2).**
****Roles (dueño 13-12, manda sobre lo anterior):** el ejecutor hace el código; la revisora revisa y APRUEBA (o pide CAMBIOS) los diseños y paquetes del ejecutor y vigila que trabaje; el coordinador (Claude Duet) supervisa a la revisora: reglas, tiempos, problemas graves y dudas que ella le escale. Los 7 paquetes que esperaban APROBADO (b0e178d) los aprueba ahora la revisora nueva, empezando por el puente f88af55 contra las 3 faltas de f4fca16. Las notas del coordinador ya escritas en APROBACIONES (cd35449, 65b1fa1–7bdfeeb) son insumo para ella.** **Esquema de aprobación (dueño 13-12, «Sí, aplícalo»):** (1) paquetes normales: la revisora aprueba y publica sin esperar al coordinador; después la sesión del coordinador `session_011rdCWWCa8NShqfkZQLK3p6` audita cada aprobación sin bloquear y, si halla una falla, la pone primera en la Cola y la anota en `docs/APROBACIONES.md` como «falla de revisión». (2) Seguridad, cifrado, firmas, puente de llamada y caminos de red: tras su APROBADO la revisora manda el paquete a `session_011rdCWWCa8NShqfkZQLK3p6` con `send_message`; no se publica hasta que esa sesión escriba CONFIRMADO o CAMBIOS en `docs/APROBACIONES.md`. (3) Más de 15 min sin avance (ejecutor parado, CI atorado, sin sesión siguiente): la revisora corrige la causa y avisa a `session_011rdCWWCa8NShqfkZQLK3p6`; si no se resuelve, ella lo escala. **Dos ejecutores (dueño 13-12):** la revisora mantiene siempre DOS ejecutores activos («Sigue A» y «Sigue B»); les reparte paquetes de la Cola que no toquen los mismos archivos y cada uno toma el candado de su paquete; si uno se queda sin trabajo o pasa su relevo, ella abre al siguiente en < 15 min. Primero los 7 con prueba roja de b0e178d: puente f88af55 con las CAMBIOS de cd35449, luego P6c, vaivén, «no probó», grandes, D1 y D2. Los grandes (14 caminos con un solo decisor, 15 I2 migración atómica, 16 lote 2 de auditoría) los diseña un hilo del coordinador en `docs/diseños_grandes/`; no se empiezan hasta que su diseño esté ahí. **Hoy `candado.js` es de sesión ÚNICA (B7): el primer paquete de A es pasarlo a candado por paquete (tema + archivos, máx. 2, sin solaparse), en `candado.js`, `gancho_bash.js` y `subir.js`; hasta entonces B prepara su paquete sin commit de código.**
> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 13:40 México · por `session_011rdCWTE9Yy7tzSGgX3iCEk` (A; cierra por contexto ~360k; relevo «Sigue A» creado por A).
Revisora: `session_011rdCWWny6ekBNqRm3fd8Bu` (nueva, 13:46) (rama + sha antes de cada `subir.js revisar`/`publicar`; antes, leer `docs/APROBACIONES.md`).
## Ahora
- **APK 3341 publicada y verde** (puente etapa 2; S1/S1b la corrigen en el tren 2 `claude/tren2-s1`).
- **Archivos grandes por relés:** `claude/grandes-reles-1797177447` = **e025dd8** (86f86d4 APROBADO 13:31 + `_resumeOut` a 1). Coordinador 13:45:
  **CAMBIOS** (APROBACIONES l.60–62): (1) PISO de `core/ruta/grandes_reles.js` derivado de `MAILBOX_MAX_BYTES` (`net/blob_mailbox.js`; hoy 6,7 M < 6,99 M
  letras del buzón: 4,9 MiB a un ausente con relés en pausa ya no va al buzón) — roja en `grandesreles2.js`; (2) `_resumeOut` de
  `ble_ack_files._startFileStream` guarda el nx destino y exige que coincida (si no, de cero) — roja: corte a A y mismo id a B.
  Pruebas del paquete: grandesreles.js (sin tocar), grandesreles2.js, grandesreles3.js (G6), bigtor, bignet (relés y --tor).
- **D1 ANOM/T:** `claude/d1-anom-t-1797173863` = **d2c5aa7** (zona f9204f0888 verde; espera APROBADO de la revisora): `diag_v2.flujoT/anomalias`,
  `foco.js` (T en eventos + umbrales `lento`), `compose.js` (±20 líneas con IDs anonimizados por ANOM), `ble_startup.js` (bucle desde ENL;
  `window.NEXO_anom`), ci.js. diaganom OK; diagagrupa/diagcrudo/diagficha/diagfirmas/diagmsg/mando OK. **Falta enganchar** noack/dup/hueco y
  los flujos T (conexión, envío…) a sus hechos: funciones puras listas, llamar `window.NEXO_anom({tipo,…})` y `flujoT` donde ocurre.
- Tren 1 (B: D2+P6c+vaivén) y tren 2 (S1+S1b) van antes; grandes es el tren 3.
## Cola
0. **A (relevo):** las 2 CAMBIOS del coordinador en grandes (arriba), con roja cada una → APROBADO → CONFIRMADO; luego enganchar D1.
1. **S1 puente b12f829: APROBADO + CONFIRMADO (APROBACIONES 13:05) → al tren tras D2 y P6c/vaivén. Luego S1b (ventana débil al abrir el tramo: «tengo llave por tramo» en la señal 1-a-1 autenticada), primero de seguridad.**
2. **Seguridad primero (coordinador 13-12, prueba 3341; privado `seguridad/COLA_3341.md` 9f3758c manda en el detalle), justo tras el puente y por delante de lo no-seguridad sin código, cada una con roja antes y CONFIRMADO del escriba antes de publicar:** S2 E1 de control (E-2+E-3+P-17) → S3 grupo solo-admin con `gsCan` único (E-5, `ghr`) → S4 N10+M5+P-5+P-6 reapunte con kx (16 E1) → S5 en reposo E-4+P-26+P-27+I2 (15) → S6 diagnósticos E-6+P-31 técnico → S7 Fénix fq/H4+P-23 (16 E2) + P-21/P-18/P-24/P-22/P-25 técnicos + P-19 verde en CI → S8 buzón E-7+P-12+P-13+P-16 → S9 primer contacto E-11+P-14+P-15 → S10 P-1+P-29 → S11 14A (16 E3) → S12 I3 → S13 tandas chicas (2 por paquete). Decisiones del dueño P-19/E-8/P-20/P-21/P-24/P-31/P-32/P-33e-f: APROBACIONES 13-12 17:40 (ya en S6, S7, S13).
3. Al APROBADO de cada diseño (ramas ya hechas, siguen): arreglo en su rama sobre la roja (sin tocar la prueba), zona, y al tren: puente → P6c → vaivén → «no probó» → grandes → D1 → D2 (A y B en paralelo).
4. Registrar en ci.js cada roja al arreglarla. INVESTIGACION al día (P6c y «no probó», c2fea6d). Revisora: archivos por relés hecho.
## Esperando al dueño
- Registro crudo de diagnósticos (o NEXO_DIAG_PRIV en el entorno) para confirmar ab2f, vaivén y «no probó».
- **Platicar (12-12 02:00):** al borrar un contacto, ¿qué pasa con la conversación? · Aviso de seguridad de G (.part 24 h). · Seguridad 3341: decidido (APROBACIONES 13-12 17:40), solo falta que el dueño declare P-33d en Play.
## Cuidado
- Diseño → revisora (APROBADO en `docs/APROBACIONES.md`) ANTES de código — REVISION.md §Estándar 7.
- Cambiar una comprobación de prueba pide `-m "Prueba-cambiada: …"` con lo medido (B19). Commit y push en comandos separados (B2).
- i18n nuevos en `xx_b.js`; NexoBlePlugin.kt lleno (lo nuevo en Plugin*.kt); el nombre NUNCA en el anuncio Bluetooth.
- Si falta jsdom: `npm install` en tests/sim; builds/wip con `bash tests/sim/build.sh wip` (nunca compilar la web dentro del repo).
