# TRASPASO de ESTADO.md: entradas retiradas el 08-12 (ya hechas)

- **08-12 ~05:20 México — «Revisión de sesiones y documento» (session_011rdCWXCr2gTJ4XMaGLa3yb) = COORDINADORA y ÚNICA que toca código
  (tiene el candado B7). EMPEZAR AQUÍ.** Dueño aprobó B7 y B8 («si realmente limitan los errores, las aplicas»): hechos en la rama
  `ccr-2432ef57-qhs7tm` (9bd5f5c) = 7f02 + bloqueos 6c46b34 + segunda APK bd30 + B7 (`tests/sim/candado.js`, rama `candado-codigo`)
  + B8 (trabajo `sello` del CI, `sello_ci.js`) + FENIX3 arreglada (carrera: su arranque no esperaba al Nexbeat ID). Revisión completa
  corriendo desde ~05:20. La sesión «Arreglos 3247 textos y APK» sube SOLA la 7f02 si su vuelta sale verde (se le pidió); luego
  esta sube la integración con `subir.js`. Al abrir sesión nueva con código: `node tests/sim/candado.js` (quién lo tiene).
- **08-12 ~05:10 México — «Sesiones abiertas management» (cerrada por límite). EMPEZAR AQUÍ. UNA sola sesión toca código.**
  **1) Revisión estándar con bloqueos (dueño: «reglas inquebrantables… bloqueos reales»):** hecha en la rama `ccr-c09e7b4b-326us2`
  (6c46b34, zona verde): `docs/REVISION.md` (pasos 0–9) + B1 commit de código solo con `node tests/sim/zona.js` en verde, B2 push a
  NEXOCHAT solo `subir.js`, B3 sello, B4 gancho Stop (no cerrar turno con código sin subir ni CI sin vigilar; `ci_aviso.js`), B5 los
  bloqueos piden permiso al dueño, B6 nada de git en `bash -c`/`eval`; prueba `ganchos.test.js` (GANCHOS en ci.js). AÚN NO está en
  NEXOCHAT (es código): va JUNTO con la APK de arreglos 3247. Pendiente de decisión del dueño: B7 candado de sesión única (rama
  `candado-codigo`) y B8 el CI comprueba el sello al empezar.
  **2) APK arreglos 3247: SIN SUBIR.** Rama `ccr-7f02a30e-ikw6ns` (2bd2c09), sesión «Arreglos 3247 textos y APK» (abierta; su revisión
  completa corre desde ~04:50; se le pidió NO subir). Rojas vistas: Kotlin, Fénix ×2, foto de grupo, tamaño net_link.js, menú de la
  burbuja (espera fija → arreglada), relés de reserva R4 (inestable, falla también en NEXOCHAT). **En la revisión de esta sesión sobre
  f2b2b01: ✗ FENIX3 (`fenix3.js`: «TypeError: Cannot read properties of null (reading 'toLowerCase')») — la otra no la reportó: mirar.**
  **Siguiente:** juntar 2bd2c09 + 6c46b34 (chocan `tests/sim/gancho_bash.js` y `.claude/settings.json`: quedarse con 6c46b34, que ya
  trae lo de 7f02) → FENIX3 → zona → NOVEDADES → `prepush.js` completo → `subir.js` → CI hasta verde. Cerrar la sesión de arreglos.
  **3) Segunda APK:** rama `ccr-bd30bd13-wn0s00` (5471319: a0 + 2 topes de (e) + G7; sesión cerrada). Al juntarla con 7f02 solo choca
  `tests/sim/ci.js`: dejar la línea «SEGURIDAD 08-12 … búferes por msgId» (CHUNKTOPES) de bd30 y la de GRUPOFOTO de 7f02. Resto de su
  cola, diferido: (b) F1–F4 CAMINOS §6; (c) M11b, (d) Aware (piden teléfonos); (e) §12 errores tipificados LAN/WD/Jump; EDC cambio 6.
  Decisión del dueño pendiente: aceptación sellada con la app cerrada sin notificación nativa (un aviso genérico sería texto visible).
