'use strict';
// «sin deps» (revisora 21-12; prueba: zona_deps.test.js). PORQUÉ: en un contenedor nuevo la primera zona salía roja por
// «Cannot find module» (undef.js sin tests/sim/.deps, jsdom sin node_modules): un rojo falso que no dice nada del cambio.
// Antes de probar se instala lo que falte; si la red falla se sigue (la prueba que lo necesite lo dirá con su propio error).
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
function faltan(root, existe = fs.existsSync) {
  const sim = path.join(root, 'tests/sim'), deps = path.join(sim, '.deps');
  const out = [];
  if (!existe(path.join(root, 'node_modules'))) out.push({ dir: root, cmd: 'npm ci --no-audit --no-fund' });
  if (!existe(path.join(sim, 'node_modules'))) out.push({ dir: sim, cmd: 'npm ci --no-audit --no-fund' });
  // lo mismo que build.sh (webpack-cli) y undef.js (acorn, eslint-scope) esperan en .deps
  if (!existe(path.join(deps, 'node_modules', 'acorn')) || !existe(path.join(deps, 'node_modules', 'webpack-cli'))) {
    out.push({ dir: deps, cmd: 'mkdir -p ' + JSON.stringify(deps) + ' && cp ' + JSON.stringify(path.join(root, 'package.json')) + ' ' +
      JSON.stringify(path.join(root, 'package-lock.json')) + ' ' + JSON.stringify(deps) + '/ && npm install --no-audit --no-fund' });
  }
  return out;
}
function asegura(root, opt = {}) {
  const existe = opt.existe || fs.existsSync;
  const correr = opt.correr || ((cmd, dir) => { fs.mkdirSync(dir, { recursive: true }); execSync(cmd, { cwd: dir, stdio: 'ignore', timeout: 10 * 60e3 }); });
  const hechos = [], fallos = [];
  for (const p of faltan(root, existe)) {
    console.log('zona: falta ' + path.relative(root, p.dir || root) + ' → ' + p.cmd.split(' && ').pop());
    try { correr(p.cmd, p.dir); hechos.push(p.dir); } catch (e) { fallos.push(p.dir + ': ' + String(e.message || e).split('\n')[0]); }
  }
  return { hechos, fallos };
}
module.exports = { faltan, asegura };
