// #64 base del simulador (B38, 20-12; entra con F1): reproduce los diagnósticos reales como pruebas con reloj falso (sim_base.js) y la
// tabla de casos (sim_casos.js). Los «pendiente» no fallan, pero cada uno debe nombrar el lote que lo pasa a prueba (FOCO 10).
// Uso: node simulador.js <dir_build> [id_caso]
'use strict';
const fs = require('fs');
const path = require('path');
const { mundo } = require('./sim_base');
const CASOS = require('./sim_casos');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const solo = process.argv[3] || '';

(async () => {
  const r = { prueba: 'simulador', build: path.basename(buildDir), casos: {}, pendientes: [], fallos: [] };
  r.pendientes_con_lote = CASOS.filter((c) => c.pendiente).every((c) => /^F\d+$/.test(c.lote || '') && !!c.diag);
  CASOS.filter((c) => c.pendiente).forEach((c) => r.pendientes.push(c.id + ':' + c.lote));
  const w = await mundo(buildDir);
  let A, B;
  try { let ll; ({ A, B, llaves: ll } = await w.pareja()); if (ll === null) { r.fallos.push('pareja: sin llaves de presencia'); A = null; } } catch (e) { r.fallos.push('pareja: ' + e.message); }
  if (A) {
    for (const c of CASOS) {
      if (c.pendiente || (solo && c.id !== solo)) continue;
      let out;
      try { out = await c.run(w, A, B); } catch (e) { out = { error: String(e && e.message).slice(0, 200) }; }
      r.casos[c.id] = out;
      const malos = Object.keys(out).filter((k) => out[k] === false || k === 'error');
      if (malos.length) r.fallos.push(c.id + ' (' + c.diag + '): ' + malos.join(','));
    }
  }
  r.errores = w.logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  r.resultado = r.pendientes_con_lote && !r.fallos.length && Object.keys(r.casos).length > 0 ? 'OK' : 'FALLO';
  console.log('SIMULADOR ' + JSON.stringify(r));
  try { fs.writeFileSync(path.join(__dirname, 'last_logs_simulador.txt'), w.logs.join('\n')); } catch (e) {}
  await w.fin();
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('SIMULADOR ' + JSON.stringify({ prueba: 'simulador', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
