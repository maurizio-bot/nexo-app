// node tests/sim/gancho_vigilante_prog.test.js
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const G = require('./gancho_vigilante_prog.js');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vigp-')), f = (n, t) => fs.writeFileSync(path.join(d, n), t);
f('malo.sh', 'git rm -q tests/sim/gancho_vigilante.js\n'); f('malo.py', "open('tests/sim/parado.sh','w').write('')\n"); f('bueno.sh', 'rm -f /tmp/x; echo hola\n'); f('mira.sh', 'pgrep -af parado.sh\n');
for (const c of ['bash malo.sh', 'python3 -I malo.py', './malo.sh', 'cd ' + d + ' && sh malo.sh', "python3 - <<'E'\nopen('tests/sim/parado.sh','w')\nE", "node -e \"require('fs').writeFileSync('tests/sim/parado.sh','')\""]) assert(G.revisa(c, d), c);
for (const c of ['bash bueno.sh', 'bash mira.sh', 'bash tests/sim/parado.sh', 'node tests/sim/zona.js --cambio', "python3 - <<'E'\nopen('NOVEDADES.md','w')\nE"]) assert(!G.revisa(c, d), c);
const pide = (n, i) => G.manejar({ tool_name: n, tool_input: i, cwd: d, transcript_path: '' }, { sesion: 'x' });
assert(pide('Write', { file_path: d + '/z.sh', content: 'rm tests/sim/parado.sh' })); assert.strictEqual(pide('Write', { file_path: d + '/z.md', content: 'rm tests/sim/parado.sh' }), null);
fs.rmSync(d, { recursive: true, force: true }); console.log('✓ gancho_vigilante_prog');
