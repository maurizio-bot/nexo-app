'use strict';
// Candado de archivo (coordinador 21-12 01:36): no se archiva una sesión con trabajo sin subir (get_session → unpushed_work true).
const assert = require('assert');
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const S = path.join(__dirname, 'archivar.js');
const corre = (args) => spawnSync(process.execPath, [S].concat(args), { encoding: 'utf8' });
const si = corre(['--unpushed', 'true', '--sesion', 'session_x']);
assert.notStrictEqual(si.status, 0, 'unpushed_work true → niega'); assert.ok(/sin subir/.test(si.stdout + si.stderr));
assert.strictEqual(corre(['--unpushed', 'false', '--sesion', 'session_x']).status, 0, 'false → se puede archivar');
assert.notStrictEqual(corre(['--sesion', 'session_x']).status, 0, 'sin dato → niega (hay que mirarlo con get_session)');
const sk = fs.readFileSync(path.join(__dirname, '../../.claude/skills/relevo/SKILL.md'), 'utf8');
assert.ok(/archivar\.js --unpushed/.test(sk), 'la skill relevo manda correrlo antes de archive_session');
const cd = fs.readFileSync(path.join(__dirname, '../../docs/CANDADOS.md'), 'utf8');
assert.ok(/`tests\/sim\/archivar\.js` \| `archivar\.test\.js`/.test(cd), 'fila en CANDADOS.md');
console.log('ARCHIVAR ' + JSON.stringify({ resultado: 'OK' }));
