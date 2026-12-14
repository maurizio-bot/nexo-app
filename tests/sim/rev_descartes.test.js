// Prueba de rev_descartes.js (B17b). Uso: node tests/sim/rev_descartes.test.js
'use strict';
const { descartadas, descartadasRepo } = require('./rev_descartes');
const fallos = [];
const ok = (k, v) => { if (!v) fallos.push(k); };
const t = [
  '- 13-12 11:50 · Revisora · **DESCARTADA rev/3d92abe** (empeora E-1; la sustituye S1)',
  '- 13-12 10:50 · Puente CAMBIOS (rev/3d92abe) · **APROBADO**',          // mencionar el sha no lo descarta
  '- 13-12 · DESCARTADA rev/abc1234 · otra',
  '- DESCARTADA rev/abc12 (sha corto: no cuenta)',
  '- descartada rev/1111111 (minúsculas: no cuenta, la marca es exacta)',
].join('\n');
const s = descartadas(t);
ok('D1_marca', s.has('3d92abe'));
ok('D2_dos_marcas', s.has('abc1234') && s.size === 2);
ok('D3_mencion_no_descarta', descartadas('rev/3d92abe · APROBADO · CAMBIOS').size === 0);
ok('D4_vacio', descartadas('').size === 0 && descartadas(null).size === 0);
ok('D5_sin_repo', descartadasRepo(() => { throw new Error('sin archivo'); }).size === 0);
ok('D6_repo', descartadasRepo(() => t).has('3d92abe'));
// D7 (14-12, cbfedf0 quitó la llamada): `revisar` vuelve a mirar las otras rev/* (B17) y deja fuera las DESCARTADAS (B17b)
const sub = require('fs').readFileSync(require('path').join(__dirname, 'subir.js'), 'utf8');
ok('D7_revisar_llama_b17', /pend\s*=\s*revisionesPendientes\(\)/.test(sub));
console.log('REV_DESCARTES ' + JSON.stringify({ resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
process.exit(fallos.length ? 1 : 0);
