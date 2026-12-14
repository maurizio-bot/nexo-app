// SOLO EN CI (dueño 14-12, arreglo de raíz): la regla escrita «en local solo zona.js» no bastó (A corrió fenix.js entero y
// esperó en bucle). Esto la hace imposible de saltar: prepush.js, ci.js y toda prueba que cargue native_mock / srcmod /
// pw_harness salen con error fuera del CI, salvo cuando las lanza zona.js (un antecesor del proceso es `node .../zona.js`,
// comprobado en /proc, no con una variable que se pueda poner a mano). Sin bandera para saltárselo.
'use strict';
const fs = require('fs');

function bajoZona() {
  let pid = process.ppid;
  for (let i = 0; i < 12 && pid > 1; i++) {
    let cmd = '', stat = '';
    try { cmd = fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').split('\0'); } catch (e) { return false; }
    if (cmd.some((a) => /(^|\/)tests\/sim\/zona\.js$|^zona\.js$/.test(a))) return true;
    try { stat = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); } catch (e) { return false; }
    const m = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    pid = Number(m[1]);
  }
  return false;
}

if (process.env.CI !== 'true' && process.env.GITHUB_ACTIONS !== 'true' && !bajoZona()) {
  console.error('solo en CI; en local usa zona.js  →  node tests/sim/zona.js');
  process.exit(3);
}
