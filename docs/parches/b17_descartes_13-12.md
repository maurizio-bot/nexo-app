# B17b — descartar una rev/* sin borrar la rama (revisora, 13-12)

**Falla medida (13-12 11:43–11:50 México):** `rev/3d92abe` (puente con CAMBIOS de seguridad: empeoraba E-1) salió VERDE y quedó viva.
B17 de `subir.js revisar` frenó la revisión de D2 + diag_cuadre (normales, aprobados) y nadie pudo descartarla: `subir.js descartar`
hace `git push --delete`, que el proxy de las sesiones niega (solo empujan a su rama) y el modo auto niega borrar ramas ajenas; cancelar
el CI también se niega. La APK pasó de 4 h de atraso esperando al dueño.

**Causa raíz:** «descartar» dependía de BORRAR una rama (acción que las sesiones no pueden hacer); B17 solo mira si la rama existe.

**Arreglo:** el descarte es un HECHO escrito en el repo: la línea `DESCARTADA rev/<sha7>` en `docs/APROBACIONES.md` de NEXOCHAT (la
escribe la revisora, commit `[skip ci]`). B17 no cuenta esa revisión y `publicar` la niega (hermano: que nadie publique lo descartado).
Una mención del sha sin la marca exacta (p. ej. una línea de APROBADO o CAMBIOS) NO descarta.

**Archivos:**
- NUEVO `tests/sim/rev_descartes.js` (función pura `descartadas(texto)` + `descartadasRepo(sh)`) y su prueba
  `tests/sim/rev_descartes.test.js` (D1–D6; roja antes: el módulo no existía; verde después). Ya están en esta rama.
- `tests/sim/subir.js` (B5, modo Default), cuatro cambios:
  1. En `descartar`, antes del `git push --delete`:
     `if (require('./rev_descartes').descartadasRepo(sh).has(s7)) { console.log('✓ rev/' + s7 + ' ya está DESCARTADA en docs/APROBACIONES.md.'); process.exit(0); }`
     y el mensaje del `catch` pasa a: «no pude borrar rev/<s7>: escribe en docs/APROBACIONES.md de NEXOCHAT la línea «DESCARTADA rev/<s7>»
     con el motivo (commit [skip ci], push aparte); B17 deja de contarla y `publicar` la niega (B17b).»
  2. En `revisionesPendientes()`: `const out = [], visto = new Set(), desc = require('./rev_descartes').descartadasRepo(sh);`
  3. Tras `if (r.status === 'completed' && r.conclusion !== 'success') continue;`:
     `if (desc.has(String(r.head_sha).slice(0, 7))) continue; // B17b`
  4. En `publicar`, tras `console.log('✓ revisión verde: ' …)`:
     `{ const d7 = String(r.run.head_sha || '').slice(0, 7); if (require('./rev_descartes').descartadasRepo(sh).has(d7)) no('rev/' + d7 + ' está DESCARTADA en docs/APROBACIONES.md: no se publica (B17b).'); }`
- Registrar `rev_descartes.test.js` donde corren las pruebas de herramientas (junto a `ganchos.test.js`).
- REVISION.md B17: añadir «o, si no se puede borrar, `DESCARTADA rev/<sha7>` en APROBACIONES (B17b)».

**Reglas y ganchos comprobados:** B5/guardas (subir.js es bloqueo → modo Default; el módulo nuevo no es bloqueo), B17 (se mantiene: solo
deja fuera lo descartado por escrito), B27 (sin APK: solo herramientas, `[skip ci]`), K6 (commits de herramientas tras 3 h sin APK:
este va DESPUÉS de la APK de D2), CLAUDE.md «Esquema de aprobación» (herramienta normal: lo aprueba la revisora) y C9 (un commit de docs).
