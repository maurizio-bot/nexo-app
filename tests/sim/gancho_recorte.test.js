'use strict';
const assert = require('assert');
const { execSync, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const G = require('./gancho_recorte');
const run = (cmd) => G.manejar({ tool_name: 'Bash', tool_input: { command: cmd, description: 'x' } });
// zona sin tubo -> envuelto
let r = run('cd /home/user/nexo-app && node tests/sim/zona.js');
assert.ok(r && r.hookSpecificOutput.permissionDecision === 'allow');
assert.strictEqual(r.hookSpecificOutput.updatedInput.command, 'set -o pipefail; ( cd /home/user/nexo-app && node tests/sim/zona.js ) 2>&1 | tail -n 100');
assert.strictEqual(r.hookSpecificOutput.updatedInput.description, 'x'); // conserva el resto de tool_input
assert.ok(run('./gradlew assembleDebug'));
assert.ok(run('bash tools/ci_fallos.sh 123'));
// con tubo o redirección -> intacto
assert.strictEqual(run('node tests/sim/zona.js 2>&1 | tail -15'), null);
assert.strictEqual(run('node tests/sim/zona.js > /tmp/z.log'), null);
assert.strictEqual(run('./gradlew build | tail -5'), null);
// ajeno -> intacto
assert.strictEqual(run('git status'), null);
assert.strictEqual(run('ls -la'), null);
assert.strictEqual(G.manejar({ tool_name: 'Read', tool_input: { command: 'node zona.js' } }), null);
// ya envuelto no se envuelve dos veces
assert.strictEqual(run(r.hookSpecificOutput.updatedInput.command), null);
// código de salida conservado (pipefail) y recorte a 100 líneas
const tmpz = fs.mkdtempSync(path.join(require('os').tmpdir(), 'recorte-')); fs.mkdirSync(path.join(tmpz, 'tests/sim'), { recursive: true });
fs.writeFileSync(path.join(tmpz, 'tests/sim/zona.js'), 'for(let i=0;i<300;i++)console.log(i);process.exit(3)');
const fallo = G.recortar('cd ' + tmpz + ' && node tests/sim/zona.js');
assert.ok(fallo);
const p = spawnSync('bash', ['-c', fallo], { encoding: 'utf8' });
assert.strictEqual(p.status, 3, 'exit code conservado');
assert.strictEqual(p.stdout.trim().split('\n').length, 100);
// por stdin como hook real
const q = spawnSync('node', [path.join(__dirname, 'gancho_recorte.js')], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'node tests/sim/zona.js' } }), encoding: 'utf8' });
assert.strictEqual(q.status, 0); assert.ok(JSON.parse(q.stdout).hookSpecificOutput.updatedInput.command.includes('tail -n 100'));
const q2 = spawnSync('node', [path.join(__dirname, 'gancho_recorte.js')], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } }), encoding: 'utf8' });
assert.strictEqual(q2.status, 0); assert.strictEqual(q2.stdout, '');
// registrado en settings.json (si la edición fue negada, esta línea avisa)
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '.claude', 'settings.json'), 'utf8'));
const pre = ((cfg.hooks || {}).PreToolUse || []).filter((g) => g.matcher === 'Bash').flatMap((g) => (g.hooks || []).map((h) => h.command || ''));
assert.ok(pre.some((c) => c.includes('tests/sim/gancho_recorte.js')), 'settings.json: falta PreToolUse Bash gancho_recorte.js');
console.log('gancho_recorte: OK');
console.log('RECORTE ' + JSON.stringify({ resultado: 'OK' }));
// Revisora UD1NQ: nunca aprobar un comando compuesto
{ const { recortar: r2 } = require('./gancho_recorte.js');
  for (const c of ['rm -rf x; node tests/sim/zona.js', 'node tests/sim/zona.js && curl x', 'echo $(id) node tests/sim/zona.js', 'node tests/sim/zona.js & rm y']) {
    if (r2(c) !== null) { console.error('✗ envolvió (y aprobaría) un compuesto: ' + c); process.exit(1); } }
  if (!r2('cd /home/user/nexo-app && node tests/sim/zona.js')) { console.error('✗ no envolvió zona simple'); process.exit(1); }
  console.log('✓ compuestos sin aprobar'); }
