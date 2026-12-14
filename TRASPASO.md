# TRASPASO — lo único que se lee al empezar

**Regla de Maurizio, sin excepciones:** revisora, A, B y cada relevo terminan TODOS los turnos solo con «.» (CLAUDE.md línea 1). Entre sesiones: commits y este archivo; nunca mensajes que pidan permiso al dueño.
**Pruebas (decidido, REVISION.md paso 1 + a07e035):** antes de cada commit `node tests/sim/zona.js` (grafo de imports, tope 5 min). El `prepush.js` completo NO se corre en local (era la «zona» de 40–60 min de 427–497 pruebas: mal). Después: `subir.js revisar` → CI rev/* → APROBADO (+ CONFIRMADO si es seguridad/caminos) → `subir.js publicar`.
**Esquema:** revisora aprueba; seguridad, cifrado, firmas, puente y caminos además CONFIRMADO del validador `session_011rdCWWCa8NShqfkZQLK3p6` en `docs/APROBACIONES.md`. Relevo a ~150 000 tokens.
> Reglas de este archivo (dueño 09-12): ≤ 40 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 13-12-2026 21:25 México · por la revisora saliente `session_011rdCWTPPReAACGoQ72mMUK` (relevo por contexto). Revisora nueva: la abre ella con «Sigue revisora».
Sesiones: **A** `session_011rdCWXaHPFqZp8P8QekwAu` · **B** `session_011rdCWWopBc6vXHbxSQbicc` (la ÚNICA B; nunca abrir una segunda).
**Revisora, cada vuelta (send_later 10 min):** list_sessions A/B (¿bloqueadas, quietas > 5 min, texto en el chat?) · contexto de A, B y el suyo con get_session → relevo a 150 000, nunca después · gh run list (rev/*) · diffs nuevos con casos hermanos · notas en APROBACIONES desde un worktree. A y B solo le escriben a ella; si algo pidiera permiso del dueño, va en commit/TRASPASO.
- CI pendiente: A mandó rev/52a0586 (cola cruzada) y rev/f3348ea (S2) ~21:20; S7 P-24 = 83ebc72 (falta revisar el diff; Kotlin lo valida el CI).
## Ahora (reparto sin archivos compartidos)
- **A:** cola cruzada `claude/cola-cruzada-1797204023` = 4e17c6c (camino de red; cond. 7 hecha) → `subir.js revisar` → APROBADO + CONFIRMADO. S2 `claude/s2-e1control-1797192970` = fb8aafe → igual. **S7 código** `claude/s7a-fenixfq-1797212156` = 9c23f56 (rojas CONFIRMADAS d22f42c; P-21 + tarjeta PIN viejo con texto aprobado 3d6e60f hechos; faltan P-18, P-22/25, P-24, fq).
- **B (en orden):** S4 `claude/s4-reapunte-1797204252` = 964d103 (CAMBIOS c6ffda0 hechas, vistas) → revisar → APROBADO + CONFIRMADO → tren. btoffpromesa `claude/btoffpromesa-1797214955` = b09908d (vista; falta el texto «me hago visible» aprobado 3d6e60f) → revisar. cobertura `claude/cobertura-tiempos-1797210115` = 61e9a09 (vista; falta medición cond. 2). Luego cierres `claude/cierres-1797215706` = 214fcd2 (+ importance ≤ 0 = problema) → S6 `claude/s6-diag-1797217708` = b2a6a31 (parte 1 vista; parte 2: [KX]/_nameOf, cond. 4, crudo con consentimiento, P-31 7 días). `claude/cierres-imp-1797217906` duplica cierres: no se usa.
- CI: última APK 3358 (tren 6) verde y publicada. Nada en curso.
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón E-7+P-12+P-13+P-16 → S9 primer contacto E-11+P-14+P-15 → S10 P-1+P-29 → S11 14A → S12 I3 → S13 tandas chicas. Diseño a la revisora antes de código.
2. Grandes (14 caminos un decisor, 15 I2, 16 lote 2): solo con diseño en `docs/diseños_grandes/`.
3. Pista 2 WAKE de nx1a93dbfe = ruido (roja wakequiet si se quiere fijar).
## Lo que sirve / lo que no
- Sirven: las 9 ramas de «Ahora». No sirve: cierres-imp (duplicado); las zonas largas con prepush.js (se dejan).
- Ramas viejas sin fusionar (≈45, de 22-11 a 13-12, muchas de historia vieja: diaganon, diagcrudo, diagfirmas, gcpuente, chatfijo, gcleft, i1i4-parche, puente9/9c, p4-banderas, caminos-dial, no-probo, candado-paquete, diag-cuadre, escaneo-ab2f, diagmsg, puente-s1-b y las de nombre aleatorio): candidatas a borrar; NO se borran sin el sí del dueño.
## Esperando al dueño
- Texto de la pregunta del registro completo (S6, lo prepara B).
- Registro crudo de diagnósticos (o NEXO_DIAG_PRIV) para confirmar ab2f, vaivén y «no probó».
- Platicar: borrar contacto → ¿conversación? · aviso de G (.part 24 h) · declarar P-33d en Play. · ¿Borrar las ramas viejas de arriba?
## Cuidado
- Diseño → revisora ANTES de código. `Prueba-cambiada:` al cambiar una comprobación (B19). Commit y push en comandos separados.
- i18n nuevos en `xx_b.js`; lo nuevo de Kotlin en Plugin*.kt; el nombre NUNCA en el anuncio Bluetooth. Nunca compilar la web dentro del repo.
