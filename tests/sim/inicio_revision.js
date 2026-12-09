// Gancho SessionStart (dueño 08-12): al arrancar, la sesión lee los pasos de docs/REVISION.md que los bloqueos hacen cumplir.
// H3 (dueño 09-12, B9/B10): y además el reloj (horas desde la última APK verde) y, al reanudar, el contexto ya usado.
'use strict';
console.log('REVISIÓN ESTÁNDAR (docs/REVISION.md; los ganchos la hacen cumplir): 1 preflight · 2 tras cada cambio `node tests/sim/zona.js` en verde ANTES del commit (si no, el commit se niega) · 3 commit + push a tu rama al momento · 4 antes de APK: NOVEDADES y `node tests/sim/subir.js revisar` (todas las pruebas en el CI, rama rev/*) · 5 en verde, publicar SOLO con `node tests/sim/subir.js publicar` · 6 tras cada uno, send_later ~35 min + `node tests/sim/ci_aviso.js <trigger_id>`; rojo = arreglar ya (tren: el paquete siguiente mientras revisa) · 7 no se cierra el turno con código sin subir ni CI sin vigilar. Una sola sesión toca código.');
try {
  const S = require('./gancho_stop');
  let j = {}; try { j = JSON.parse(require('fs').readFileSync(0, 'utf8') || '{}'); } catch (e) { /* sin entrada */ }
  console.log(S.reloj().texto);
  const c = S.contexto(j.transcript_path ? S.tokensTranscripcion(j.transcript_path) : null);
  if (c.nivel) console.log(c.texto);
} catch (e) { /* el aviso nunca impide arrancar */ }
