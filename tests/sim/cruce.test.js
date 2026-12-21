// Prueba de tools/cruce.cjs (cruce en anillo, dueño 20-12 13:10 MX). Sin red ni git (PATH vacío): solo los campos dados.
// Revisora 20-12: «Modelo: solo Fable u Opus» (CLAUDE.md Siempre) — cruce marcaba Fable como falla (choque resuelto: Opus o Fable).
'use strict';
const path = require('path');
const assert = require('assert');
const { spawnSync } = require('child_process');
const C = path.join(__dirname, '..', '..', 'tools', 'cruce.cjs');
const cruce = (...a) => spawnSync(process.execPath, [C, ...a], { encoding: 'utf8', env: { PATH: '' } }).stdout.trim();
const ahora = new Date().toISOString();
assert.strictEqual(cruce('--yo', 'A', '--status', 'running', '--model', 'claude-opus-5-5', '--ctx', '150000', '--upd', ahora), '', 'Opus ligero: sin salida');
assert.strictEqual(cruce('--yo', 'A', '--status', 'running', '--model', 'fable', '--ctx', '150000', '--upd', ahora), '', 'Fable: sin salida');
assert.ok(/modelo claude-sonnet/.test(cruce('--yo', 'A', '--model', 'claude-sonnet-4-5', '--ctx', '150000')), 'Sonnet: CRUCE modelo');
assert.ok(/modelo haiku/.test(cruce('--yo', 'A', '--model', 'haiku')), 'Haiku: CRUCE modelo');
assert.ok(/ctx 250k ≥ 250k/.test(cruce('--yo', 'A', '--model', 'opus', '--ctx', '250000')), 'B a 250k sin relevo: CRUCE');
assert.ok(/ctx 240k ≥ 240k/.test(cruce('--yo', 'Validador', '--model', 'opus', '--ctx', '240000')), 'revisora a 240k: CRUCE');
assert.ok(/archivada/.test(cruce('--yo', 'A', '--status', 'ARCHIVED', '--model', 'opus')), 'archivada sin sucesora: CRUCE');
assert.ok(/sin avance 2\d min/.test(cruce('--yo', 'A', '--model', 'opus', '--upd', new Date(Date.now() - 25 * 60000).toISOString())), '> 10 min quieta: CRUCE');
console.log('CRUCE_PRUEBA ' + JSON.stringify({ resultado: 'OK' }));
