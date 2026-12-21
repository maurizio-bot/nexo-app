'use strict';
// «sin deps» (revisora 21-12): en un contenedor nuevo zona.js / roja_zona.js instalan lo que falta ANTES de probar (node_modules de la
// raíz y de tests/sim, tests/sim/.deps de build.sh/undef.js) y nunca dan un rojo falso por «Cannot find module jsdom/acorn».
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const D = require('./zona_deps');
const R = '/r';
const pasos = D.faltan(R, () => false);
assert.deepStrictEqual(pasos.map((p) => p.dir), [R, path.join(R, 'tests/sim'), path.join(R, 'tests/sim/.deps')]);
assert.ok(pasos.every((p) => /npm (ci|install)/.test(p.cmd)));
assert.deepStrictEqual(D.faltan(R, () => true), [], 'todo instalado: nada que hacer');
// solo falta .deps (el caso del 21-12: undef.js «Cannot find module .deps/node_modules/acorn»)
assert.deepStrictEqual(D.faltan(R, (f) => !/\.deps/.test(f)).map((p) => p.dir), [path.join(R, 'tests/sim/.deps')]);
// asegura corre los pasos en orden y un fallo de red no tumba la zona (lo dirá la prueba que lo necesite)
const corridos = []; const r = D.asegura(R, { existe: () => false, correr: (c, dir) => { corridos.push(dir); if (/\.deps/.test(dir)) throw new Error('sin red'); } });
assert.strictEqual(corridos.length, 3); assert.strictEqual(r.fallos.length, 1);
// zona.js y la zona en worktree (roja_zona.enWorktree) lo llaman antes de probar
const zona = fs.readFileSync(path.join(__dirname, 'zona.js'), 'utf8'), rz = fs.readFileSync(path.join(__dirname, 'roja_zona.js'), 'utf8');
assert.ok(/require\('\.\/zona_deps'\)\.asegura\(ROOT\)/.test(zona), 'zona.js asegura las dependencias');
assert.ok(/require\('\.\/zona_deps'\)\.asegura\(root\)/.test(rz), 'roja_zona.enWorktree asegura las dependencias de la principal');
console.log('ZONADEPS ' + JSON.stringify({ resultado: 'OK' }));
