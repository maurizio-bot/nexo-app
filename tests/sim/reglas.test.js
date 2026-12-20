// REGLAS CON CANDADO (dueño 20-12 17:39 MX por coordinador): causa raíz de que cada relevo aplique las reglas a medias = son texto.
// Toda regla comprobable de CLAUDE.md lleva «[candado: <ruta>]» con el script que impide hacerla mal; este test falla si:
//  · una marca «[candado: x]» apunta a un archivo que no existe, o una regla dice «[comprobable]» sin su candado;
//  · un candado de la TABLA no existe o su prueba no está registrada en tests/sim/ci.js;
//  · la herramienta del validador (tools/conf_diff.cjs) no da SOLO el diff desde su último CONF del ítem (FOCO 23 · 1; sin CONF, error).
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const RAIZ = path.join(__dirname, '..', '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');

const TABLA = [
  ['REGLA 1 silencio «.»', 'tests/sim/gancho_silencio.js', 'gancho_silencio.test.js'],
  ['FOCO 1 solo ramas de docs/FOCO.txt', 'tests/sim/subir.js', null],
  ['FOCO 7 docs/diag no se publican solos', 'tests/sim/subir.js', null],
  ['Pruebas solo con zona (solo_ci)', 'tests/sim/solo_ci.js', null],
  ['Roja aparte + zona combinada', 'tests/sim/roja_zona.js', 'rojazona.test.js'],
  ['Tren por ítem (FOCO 17 a / 22)', 'tests/sim/tren.js', 'tren.test.js'],
  ['Relevo solo al tope / freno de gasto (16, 17 b, 19 d)', 'tests/sim/freno_ctx.js', 'freno_ctx.test.js'],
  ['Arranque ligero (≤ 60k)', 'tests/sim/arranque_ligero.js', null],
  ['Recorte de salida (21 · 3)', 'tests/sim/gancho_recorte.js', 'gancho_recorte.test.js'],
  ['Candado B7', 'tests/sim/candado.js', null],
  ['CI incremental (reuso_ci)', 'tests/sim/reuso_ci.js', null],
  ['Cruce en anillo', 'tools/cruce.cjs', null],
  ['Validador solo el diff desde su CONF (23 · 1)', 'tools/conf_diff.cjs', 'reglas.test.js'],
];
const ci = leer('tests/sim/ci.js');
for (const [regla, script, prueba] of TABLA) {
  assert.ok(fs.existsSync(path.join(RAIZ, script)), regla + ': falta su candado ' + script);
  if (prueba) assert.ok(ci.includes("'" + prueba + "'"), regla + ': su prueba ' + prueba + ' no está en tests/sim/ci.js');
}

const md = leer('CLAUDE.md');
const marcas = [...md.matchAll(/\[candado: ([^\]]+)\]/g)].map((m) => m[1].trim());
assert.ok(marcas.length >= 5, 'CLAUDE.md debe marcar con [candado: ruta] sus reglas comprobables');
for (const m of marcas) assert.ok(fs.existsSync(path.join(RAIZ, m)), 'CLAUDE.md [candado: ' + m + '] no existe');
assert.ok(!/\[comprobable\]/.test(md), 'CLAUDE.md tiene una regla [comprobable] sin candado');

// conf_diff: el sha del último CONF del ítem
const CD = require(path.join(RAIZ, 'tools/conf_diff.cjs'));
const apr = [
  '- 20-12 22:00 UTC · Validador · **Código F1/#64 claude/s20-f1sim 1111111 · CONFIRMADO (caminos)**',
  '- 20-12 23:28 UTC · Validador · **Código F1/#64 claude/s20-f1sim (diff 8b87921a..978c21da -- src) · CONFIRMADO (caminos)**',
  '- 20-12 23:30 UTC · Revisora: APROBADO F1/#64 abcdef0',
].join('\n');
assert.strictEqual(CD.ultimoConf(apr, 'F1/#64'), '978c21da', 'toma el diff..HASTA del último CONF');
assert.strictEqual(CD.ultimoConf(apr, 'P9·S9'), null, 'sin CONF del ítem: null (la CLI sale con error)');
console.log('REGLAS ' + JSON.stringify({ resultado: 'OK', candados: TABLA.length, marcas: marcas.length }));
