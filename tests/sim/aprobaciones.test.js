// Prueba del candado «APR de código con roja antes y zona verde» (tests/sim/aprobaciones.js; revisora 20-12 23:45 UTC: APR dados sin
// roja previa ni zona del sha). Cada línea nueva de la revisora con APROBADO de código (no diseño) lleva «roja <sha7>» y «zona <sha7>».
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const RAIZ = path.join(__dirname, '..', '..');
const A = require('./aprobaciones');
const ok = (l) => A.revisarLinea(l) === null;
// código sin roja/zona: falla; con ambas: pasa
assert.ok(!ok('- 21-12 00:10 UTC · Revisora TwFLT · **F1 #20 abc1234 (B38) · APROBADO.** conducta: caminos — x'), 'APR de código sin roja ni zona');
assert.ok(!ok('- 21-12 00:10 UTC · Revisora TwFLT · **F1 #20 abc1234 · APROBADO.** roja 1111111'), 'falta zona');
assert.ok(!ok('- 21-12 00:10 UTC · Revisora TwFLT · **F1 #20 abc1234 · APROBADO.** zona abc1234 verde'), 'falta roja');
assert.ok(ok('- 21-12 00:10 UTC · Revisora TwFLT · **F1 #20 abc1234 · APROBADO.** roja 1111111 · zona abc1234 verde · conducta: caminos — x'), 'completa');
// diseño, CAMBIOS, CONF del validador y menciones: no aplican
assert.ok(ok('- 21-12 00:10 UTC · Revisora TwFLT · **Diseño F1 #20 (B38) · APROBADO.** condiciones'), 'diseño');
assert.ok(ok('- 21-12 00:10 UTC Revisora TwFLT: APROBADO diseño F1 #20 (B38, claude/s20-f1n20)'), 'diseño detrás');
assert.ok(ok('- 21-12 00:10 UTC · Revisora TwFLT · **F1 #20 abc1234 · CAMBIOS.** falta x'), 'CAMBIOS');
assert.ok(ok('- 21-12 00:10 UTC · Validador V7XkA · **Código F1 abc1234 · CONFIRMADO (caminos)**, con el APROBADO de la revisora'), 'validador');
assert.ok(ok('- 21-12 00:10 UTC · Revisora TwFLT · F1 sigue sin APROBADO: falta zona'), 'negación');
// por fecha: solo desde 20-12 23:45 UTC (MX = UTC−6)
const txt = ['- 20-12 23:31 UTC · Revisora UD1NQ · **F1/#64 978c21da · APROBADO.** viejo', '- 20-12 17:50 MX · Revisora X · **F2 abc1234 · APROBADO.** 23:50 UTC',
  '- 21-12 00:10 UTC · Revisora TwFLT · **F3 abc1234 · APROBADO.** roja 1111111 · zona abc1234', '- 13-12 10:40 UTC · Revisora · **viejo · APROBADO**'].join('\n');
const f = A.revisarTexto(txt);
assert.deepStrictEqual(f.map((x) => x.n), [2], 'solo la de 17:50 MX (= 23:50 UTC) sin roja/zona falla');
// el archivo real cumple
const real = A.revisarTexto(fs.readFileSync(path.join(RAIZ, 'docs/APROBACIONES.md'), 'utf8'));
assert.deepStrictEqual(real, [], 'docs/APROBACIONES.md: APR de código sin «roja <sha7>» y «zona <sha7>»: ' + real.map((x) => x.n).join(', '));
// la plantilla del skill subir lo dice
assert.ok(/APROBADO[^\n]*roja <sha7>[^\n]*zona <sha7>/.test(fs.readFileSync(path.join(RAIZ, '.claude/skills/subir/SKILL.md'), 'utf8')), 'skill subir: plantilla de la línea APR con «roja <sha7>» y «zona <sha7>»');
// el gancho de push la aplica a las líneas añadidas (también sin fecha)
assert.ok(/require\('\.\/aprobaciones'\)/.test(fs.readFileSync(path.join(__dirname, 'gancho_push.js'), 'utf8')), 'gancho_push.js debe revisar las líneas nuevas de APROBACIONES');
console.log('APROBACIONES ' + JSON.stringify({ resultado: 'OK' }));
