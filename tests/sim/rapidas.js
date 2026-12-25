// Las pruebas que en el CI duran 1 s o menos entran SIEMPRE en `zona.js --cambio`, sin gastar su tope (coordinación 24-12: dos de las tres
// revisiones rojas del día fueron e6b.js, que dura 0 s y --cambio no había elegido). Los segundos son los del CI (ci_rapidas.json), no los de esta
// máquina: un contenedor nuevo no tiene los suyos. Si entre todas pasan de TOPE_S, primero las que leen src/ como texto (ni el grafo de imports ni el
// mapa de cobertura las ven) y luego las más cortas, hasta el tope.
// Poner al día la tabla: node tests/sim/rapidas.js <carpeta con los registros .log de todas las partes de una revisión verde> <número de la corrida>
'use strict';
const fs = require('fs');
const path = require('path');
const TOPE_S = 90, MAX_S = 1, TABLA = path.join(__dirname, 'ci_rapidas.json');
const leeSrc = (txt) => /readFileSync/.test(txt) && /src[\/'"]/.test(txt);
// files: las del CI · texto(f): su código · segs: { archivo: segundos en el CI }
function elige(files, texto, segs, tope = TOPE_S) {
  const l = files.filter((f) => segs[f] >= 0 && segs[f] <= MAX_S).map((f) => ({ f, s: segs[f], src: leeSrc(texto(f)) ? 0 : 1 }));
  l.sort((a, b) => a.src - b.src || a.s - b.s || (a.f < b.f ? -1 : 1));
  const out = []; let suma = 0;
  for (const x of l) if (suma + x.s <= tope) { out.push(x.f); suma += x.s; }
  return { archivos: out, suma };
}
const tabla = () => { try { return JSON.parse(fs.readFileSync(TABLA, 'utf8')).segundos || {}; } catch (e) { return {}; } };
// Un archivo con varias pruebas en ci.js cuenta la suma de todas, y solo si salieron todas
function deRegistros(carpeta) {
  const esc = require('./grafo_imports').escenarios(fs.readFileSync(path.join(__dirname, 'ci.js'), 'utf8')), de = new Map(esc.map((s) => [s.name.trim(), s.file])), n = {}, v = {}, s = {};
  esc.forEach((x) => { n[x.file] = (n[x.file] || 0) + 1; });
  for (const a of fs.readdirSync(carpeta).filter((x) => /\.log$/.test(x))) for (const l of fs.readFileSync(path.join(carpeta, a), 'utf8').split('\n')) {
    const m = /^(?:\S+Z )?✓ (.*) \((\d+) s\)\s*$/.exec(l), f = m && de.get(m[1].trim());
    if (f) { v[f] = (v[f] || 0) + 1; s[f] = (s[f] || 0) + Number(m[2]); }
  }
  return Object.fromEntries(Object.keys(s).filter((f) => v[f] >= n[f] && s[f] <= MAX_S).sort().map((f) => [f, s[f]]));
}
module.exports = { elige, tabla, deRegistros, TOPE_S };
if (require.main === module) {
  const segundos = deRegistros(path.resolve(process.argv[2]));
  fs.writeFileSync(TABLA, JSON.stringify({ nota: 'Segundos en el CI de las pruebas de 1 s o menos (rapidas.js)', corrida: process.argv[3] || '', segundos }, null, 1) + '\n');
  console.log(Object.keys(segundos).length + ' pruebas, ' + Object.values(segundos).reduce((a, b) => a + b, 0) + ' s');
}
