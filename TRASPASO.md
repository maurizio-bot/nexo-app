# TRASPASO — lo único que se lee al empezar

**SIN CANDADOS NI REGLAS DE PROCESO (dueño 13-12 13:25): `cbfedf0`** (sin ganchos en .claude/settings.json; subir.js sin B7/B17; CI solo con las pruebas de la APK). Las sesiones reciben órdenes del coordinador.

**LOTE DE BLOQUEOS APLICADO (13-12 13:33 México): `0ecaa8f`** (B17b «DESCARTADA rev/<sha7>» + tope B17 2 h, candado por paquete, K6 de atasco, Stop de silencio). Ya rige el candado por paquete: `candado.js tomar <tema> --archivos a,b`.

**ALTO (13-12 07:11, APROBACIONES 090263d): nada del puente se sube sin APROBADO de la revisora Y CONFIRMADO de `session_011rdCWWCa8NShqfkZQLK3p6` (esquema de abajo, punto 2).**
****Roles (dueño 13-12, manda sobre lo anterior):** el ejecutor hace el código; la revisora revisa y APRUEBA (o pide CAMBIOS) los diseños y paquetes del ejecutor y vigila que trabaje; el coordinador (Claude Duet) supervisa a la revisora: reglas, tiempos, problemas graves y dudas que ella le escale. Los 7 paquetes que esperaban APROBADO (b0e178d) los aprueba ahora la revisora nueva, empezando por el puente f88af55 contra las 3 faltas de f4fca16. Las notas del coordinador ya escritas en APROBACIONES (cd35449, 65b1fa1–7bdfeeb) son insumo para ella.** **Esquema de aprobación (dueño 13-12, «Sí, aplícalo»):** (1) paquetes normales: la revisora aprueba y publica sin esperar al coordinador; después la sesión del coordinador `session_011rdCWWCa8NShqfkZQLK3p6` audita cada aprobación sin bloquear y, si halla una falla, la pone primera en la Cola y la anota en `docs/APROBACIONES.md` como «falla de revisión». (2) Seguridad, cifrado, firmas, puente de llamada y caminos de red: tras su APROBADO la revisora manda el paquete a `session_011rdCWWCa8NShqfkZQLK3p6` con `send_message`; no se publica hasta que esa sesión escriba CONFIRMADO o CAMBIOS en `docs/APROBACIONES.md`. (3) Más de 15 min sin avance (ejecutor parado, CI atorado, sin sesión siguiente): la revisora corrige la causa y avisa a `session_011rdCWWCa8NShqfkZQLK3p6`; si no se resuelve, ella lo escala. **Dos ejecutores (dueño 13-12):** la revisora mantiene siempre DOS ejecutores activos («Sigue A» y «Sigue B»); les reparte paquetes de la Cola que no toquen los mismos archivos y cada uno toma el candado de su paquete; si uno se queda sin trabajo o pasa su relevo, ella abre al siguiente en < 15 min. Primero los 7 con prueba roja de b0e178d: puente f88af55 con las CAMBIOS de cd35449, luego P6c, vaivén, «no probó», grandes, D1 y D2. Los grandes (14 caminos con un solo decisor, 15 I2 migración atómica, 16 lote 2 de auditoría) los diseña un hilo del coordinador en `docs/diseños_grandes/`; no se empiezan hasta que su diseño esté ahí. **Hoy `candado.js` es de sesión ÚNICA (B7): el primer paquete de A es pasarlo a candado por paquete (tema + archivos, máx. 2, sin solaparse), en `candado.js`, `gancho_bash.js` y `subir.js`; hasta entonces B prepara su paquete sin commit de código.**
> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 12:53 México · por `session_011rdCWTjcM82dZUPgSYPkip` (A; cierra por contexto, el relevo lo crea la revisora).
Revisora: `session_011rdCWU5NF3NTfpYWG1d2B4` (rama + sha antes de cada `subir.js revisar`/`publicar`; antes, leer `docs/APROBACIONES.md`).
## Ahora
- **APK 3341 publicada y verde** (puente etapa 2; los CAMBIOS f88af55 la corrigen, no se revierte).
- **Coordinador cerrado:** nada nuevo en `docs/APROBACIONES.md` desde 08:42. TODO lo de abajo espera su APROBADO (lo aprueba la revisora, regla de arriba).
- Puente CAMBIOS: `claude/puente-cambios-1797169918` = **f88af55** (3 de 08:42 hechos). Etapa 3: `claude/puente9c-1797166254` = 9d32304c.
- Rojas listas (diseño enviado a la revisora, con su visto; código solo con APROBADO):
  - **P6c** «Sin clave» cada 5 s: `claude/p6c-sinclave-1797175832` = 959dc3b, `tests/sim/p6csinclave.js` (C1/C1b kx 12→≤4 por nx, C3 por el hecho
    `_noteSenderKey`, C4 pendiente_viejo). Al arreglar: C3 de dbfe por `_notePeerBundle` con paquete real (patrón identidadpisada.js).
  - **Vaivén BT** c283↔c95d: `claude/vaiven-bt-1797176851` = 5eaefcb, `tests/sim/vaivenbt.js` (V1/V4 rojas: S8 `dupOf` corta el enlace de 517
    por un 2.º sin verificar o con MTU 23). Arreglo en gemelo `link_fsm.js` + `LinkFsm.kt` + vector nuevo con `linkvec_gen.js`.
  - **Archivos grandes por relés:** `claude/grandes-reles-1797177447` = bc417aa, `tests/sim/grandesreles.js` (G1/G4/G5 rojas).
  - **Enlace «no probó»:** `claude/no-probo-1797177975` = 521e7a3, `tests/sim/noprobo.js` (llave de pareja al nativo por reloj de 6 s,
    no por el hecho: push de ackKeys al guardar contacto).
  - **D2 batería + diag_cuadre (A, APROBADOS):** `claude/d2-bateria-1797178882` = 9e20b5ad (zona verde, NOVEDADES); van también en el tren de B
    `claude/tren-p6c-vaiven` = 7229a38. Sale por `subir.js` v1 tras `prepush.js` completo (el de A se cortó en 217/527 sin rojas).
  - **D1 ANOM/T:** `claude/d1-anom-t-1797173863` = b89fbe9 (`diaganom.js`, falta registrarla en ci.js).
- **Escaneo ab2f:** con grupo en común NO se reproduce (`claude/escaneo-ab2f-1797175237` = f8ab374, borradoagregar.js verde): falta el
  registro crudo del dueño (tablet + S24). Vaivén y «no probó» también salieron del código/gemelo sin crudo (NEXO_DIAG_PRIV no está en la sesión).
## Cola
1. **S1 puente b12f829: APROBADO + CONFIRMADO (APROBACIONES 13:05) → al tren tras D2 y P6c/vaivén. Luego S1b (ventana débil al abrir el tramo: «tengo llave por tramo» en la señal 1-a-1 autenticada), primero de seguridad.**
2. **Seguridad primero (coordinador 13-12, prueba 3341; privado `seguridad/COLA_3341.md` 9f3758c manda en el detalle), justo tras el puente y por delante de lo no-seguridad sin código, cada una con roja antes y CONFIRMADO del escriba antes de publicar:** S2 E1 de control (E-2+E-3+P-17) → S3 grupo solo-admin con `gsCan` único (E-5, `ghr`) → S4 N10+M5+P-5+P-6 reapunte con kx (16 E1) → S5 en reposo E-4+P-26+P-27+I2 (15) → S6 diagnósticos E-6+P-31 técnico → S7 Fénix fq/H4+P-23 (16 E2) + P-21/P-18/P-24/P-22/P-25 técnicos + P-19 verde en CI → S8 buzón E-7+P-12+P-13+P-16 → S9 primer contacto E-11+P-14+P-15 → S10 P-1+P-29 → S11 14A (16 E3) → S12 I3 → S13 tandas chicas (2 por paquete). Decisiones del dueño P-19/E-8/P-20/P-21/P-24/P-31/P-32/P-33e-f: APROBACIONES 13-12 17:40 (ya en S6, S7, S13).
3. Al APROBADO de cada diseño (ramas ya hechas, siguen): arreglo en su rama sobre la roja (sin tocar la prueba), zona, y al tren: puente → P6c → vaivén → «no probó» → grandes → D1 → D2 (A y B en paralelo).
4. Registrar en ci.js cada roja al arreglarla. INVESTIGACION al día (P6c y «no probó», c2fea6d). Revisora: archivos por relés hecho.
## Esperando al dueño
- Registro crudo de diagnósticos (o NEXO_DIAG_PRIV en el entorno) para confirmar ab2f, vaivén y «no probó».
- **Platicar (12-12 02:00):** al borrar un contacto, ¿qué pasa con la conversación? · Aviso de seguridad de G (.part 24 h). · Seguridad 3341: decidido (APROBACIONES 13-12 17:40), solo falta que el dueño declare P-33d en Play.
- Modo «Default» para aplicar `docs/parches/candado_paquete_13-12.patch` (rama `claude/candado-paquete-1797182007` = 2f8b5c24; candado por paquete, APROBADO) y borrar rev/3d92abe (el auto lo niega).
- En modo silencio, negar el cierre de turno con texto (gancho_silencio.js; toca ganchos = modo «Default», B5).
## Cuidado
- Diseño → revisora (APROBADO en `docs/APROBACIONES.md`) ANTES de código — REVISION.md §Estándar 7.
- Cambiar una comprobación de prueba pide `-m "Prueba-cambiada: …"` con lo medido (B19). Commit y push en comandos separados (B2).
- i18n nuevos en `xx_b.js`; NexoBlePlugin.kt lleno (lo nuevo en Plugin*.kt); el nombre NUNCA en el anuncio Bluetooth.
- Si falta jsdom: `npm install` en tests/sim; builds/wip con `bash tests/sim/build.sh wip` (nunca compilar la web dentro del repo).
