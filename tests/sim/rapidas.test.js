// zona.js --cambio lleva siempre las pruebas que en el CI duran 1 s o menos, y no gastan su tope (rapidas.js). Camino real: prepush.js --list como lo
// lanza zona.js, sin ningún cambio frente a la base (nada las elige por otro motivo).
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');
const R = require('./rapidas'), r = { resultado: 'FALLO' };
const lista = (cambio) => {
  const env = Object.assign({}, process.env, { PREPUSH_SIN_CACHE: '1', CI_TOPE_HASTA: String(Date.now() + 600000), ZONA_CAMBIO: cambio ? '1' : '' }); delete env.PREPUSH_SOLO; // la pone zona.js al correr esta sola: dejaría la lista en ella misma
  const o = spawnSync(process.execPath, [path.join(__dirname, 'prepush.js'), '--base', 'HEAD', '--list'], { cwd: path.join(__dirname, '..', '..'), env, encoding: 'utf8', maxBuffer: 1 << 26 }).stdout || '';
  return { o, l: new Set([...o.matchAll(/^ {2}(\S+) ← /gm)].map((m) => m[1])) };
};
const con = lista(true), sin = lista(false), t = R.tabla(),
  enCI = new Set(require('./grafo_imports').escenarios(require('fs').readFileSync(path.join(__dirname, 'ci.js'), 'utf8')).map((s) => s.file)), todas = Object.keys(t).filter((f) => enCI.has(f));
r.R1_hay_tabla = todas.length > 100 && todas.reduce((a, f) => a + t[f], 0) <= R.TOPE_S;
r.R2_van_todas = todas.length > 0 && todas.filter((f) => !con.l.has(f)).length === 0;
r.R3_solo_en_cambio = todas.some((f) => !sin.l.has(f));
const m = /Sin tope: (\d+) de \d+/.exec(con.o); r.R4_sin_tope = !!m && Number(m[1]) >= todas.length;
// si no caben, primero las que leen src/ como texto; nunca más del tope
const e = R.elige(['a.js', 'b.js', 'c.js', 'larga.js', 'sinmedir.js'], (f) => (f === 'c.js' ? "fs.readFileSync(R + 'src/x.js')" : ''), { 'a.js': 1, 'b.js': 0, 'c.js': 1, 'larga.js': 7 }, 1);
r.R5_tope = e.archivos.join() === 'c.js,b.js' && e.suma === 1;
r.resultado = Object.keys(r).filter((k) => /^R\d/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
r.rapidas = todas.length; r.faltan = todas.filter((f) => !con.l.has(f)).slice(0, 5);
console.log('RAPIDAS ' + JSON.stringify(r));
process.exit(r.resultado === 'OK' ? 0 : 1);
