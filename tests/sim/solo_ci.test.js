// Prueba de tests/sim/solo_ci.js («pruebas locales solo con zona.js»): fuera del CI y sin zona.js entre los antecesores, sale 3.
// Para no depender de quién la lanza (zona.js la lanza en local), la prueba se corre bajo 14 niveles de sh: solo_ci mira 12.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { spawnSync } = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'soloci-'));
const sh = path.join(tmp, 'n.sh');
fs.writeFileSync(sh, 'if [ "$1" -gt 0 ]; then sh "$0" $(($1-1)); r=$?; exit $r; fi\n"$NODO" -e "require(process.env.SOLO)"\nr=$?; exit $r\n');
const correr = (extra) => {
  const env = { PATH: process.env.PATH, NODO: process.execPath, SOLO: path.join(__dirname, 'solo_ci.js') };
  return spawnSync('sh', [sh, '14'], { env: Object.assign(env, extra || {}), encoding: 'utf8' }).status;
};
assert.strictEqual(correr(), 3, 'fuera del CI y sin zona.js: sale 3');
assert.strictEqual(correr({ CI: 'true' }), 0, 'en el CI (CI=true): pasa');
assert.strictEqual(correr({ GITHUB_ACTIONS: 'true' }), 0, 'en Actions: pasa');
console.log('SOLOCI ' + JSON.stringify({ resultado: 'OK' }));
