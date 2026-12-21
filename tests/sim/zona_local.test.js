// Candado «zona completa solo en CI» (dueño 21-12): fuera del CI, `node tests/sim/zona.js` sin argumentos (o con más de una prueba)
// se niega al momento y sin tocar nada; en local solo la prueba de la tarea: `node tests/sim/zona.js <prueba>.js`.
// Camino real: se lanza zona.js como lo lanza la sesión, sin CI ni GITHUB_ACTIONS en el entorno.
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');
const ZONA = path.join(__dirname, 'zona.js');
const env = Object.assign({}, process.env); delete env.CI; delete env.GITHUB_ACTIONS;
const corre = (args) => { const t = Date.now(); const r = spawnSync(process.execPath, [ZONA].concat(args), { cwd: path.join(__dirname, '..', '..'), env, encoding: 'utf8', timeout: 60000 }); return { status: r.status, out: (r.stdout || '') + (r.stderr || ''), ms: Date.now() - t }; };
const r = { resultado: 'FALLO' };
const sin = corre([]);
r.Z1 = sin.status !== 0 && /solo en CI/.test(sin.out) && !/^Zona:/m.test(sin.out) && sin.ms < 20000;
const dos = corre(['s9cerca.js', 'btcerca.js']);
r.Z2 = dos.status !== 0 && /solo en CI/.test(dos.out) && !/^Zona:/m.test(dos.out);
const falsa = corre(['no_existe_esta_prueba.js']);
r.Z3 = falsa.status !== 0 && /no existe/.test(falsa.out) && !/^Zona:/m.test(falsa.out);
if (r.Z1 && r.Z2 && r.Z3) r.resultado = 'OK'; else r.porque = JSON.stringify({ sin: sin.out.slice(0, 200), dos: dos.out.slice(0, 200), falsa: falsa.out.slice(0, 200) });
console.log('ZONALOCAL ' + JSON.stringify(r));
process.exit(r.resultado === 'OK' ? 0 : 1);
