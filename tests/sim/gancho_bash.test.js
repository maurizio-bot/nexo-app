// Prueba del gancho de Bash (gancho_bash.js): la detección de pushes a NEXOCHAT y de build:web, y un caso real en un clon temporal
// (commit de código → negado; solo docs con [skip ci] → pasa; solo docs sin [skip ci] → negado). Uso: node tests/sim/gancho_bash.test.js
'use strict';
const assert = require('assert');
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('./gancho_bash');
let ok = 0;
const t = (n, f) => { f(); ok++; console.log('✓ ' + n); };

t('detecta pushes a NEXOCHAT', () => {
  assert.strictEqual(G.pushANexochat('git push origin HEAD:NEXOCHAT', 'x'), 'HEAD');
  assert.strictEqual(G.pushANexochat('cd /a && git push -q -u origin mi:NEXOCHAT', 'x'), 'mi');
  assert.strictEqual(G.pushANexochat('git -C /a push origin +HEAD:refs/heads/NEXOCHAT', 'x'), 'HEAD');
  assert.strictEqual(G.pushANexochat('git push', 'NEXOCHAT'), 'HEAD');
  assert.strictEqual(G.pushANexochat('git push origin NEXOCHAT', 'x'), 'NEXOCHAT');
  assert.strictEqual(G.pushANexochat('git push --all origin', 'x'), 'HEAD');
  assert.strictEqual(G.pushANexochat('git push -u origin ccr-79da8006-mm5wq0', 'x'), null);
  assert.strictEqual(G.pushANexochat('git push', 'otra'), null);
  assert.strictEqual(G.pushANexochat('node tests/sim/subir.js', 'NEXOCHAT'), null);
  assert.strictEqual(G.pushANexochat('echo "git push origin HEAD:NEXOCHAT"', 'x'), null);
});

t('build:web solo en una copia aparte', () => {
  const R = path.resolve(__dirname, '../..');
  assert.ok(G.revisar('npm run build:web', R));
  assert.ok(G.revisar('cd ' + R + ' && npm run build:web', R));
  assert.strictEqual(G.revisar('cd /tmp/copia && npm run build:web', R), null);
});

t('caso real en un clon temporal', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gancho-'));
  const sh = (c, cwd) => execSync(c, { cwd: cwd || d, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  sh('git init -q --bare remoto.git');
  sh('git clone -q remoto.git w');
  const w = path.join(d, 'w');
  sh('git config user.email t@t && git config user.name t && git checkout -q -b NEXOCHAT', w);
  fs.writeFileSync(path.join(w, 'a.js'), '1'); sh('git add . && git commit -qm base && git push -q origin NEXOCHAT', w);
  sh('git checkout -q -b trabajo', w);
  fs.mkdirSync(path.join(w, 'docs')); fs.writeFileSync(path.join(w, 'docs/x.md'), 'x');
  sh('git add . && git commit -qm "docs"', w);
  assert.ok(/skip ci/.test(G.revisar('git push origin HEAD:NEXOCHAT', w) || ''), 'docs sin [skip ci] debe negarse');
  sh('git commit -q --amend -m "docs [skip ci]"', w);
  assert.strictEqual(G.revisar('git push origin HEAD:NEXOCHAT', w), null, 'docs con [skip ci] pasa');
  fs.writeFileSync(path.join(w, 'a.js'), '2'); sh('git commit -qam "codigo [skip ci]"', w);
  assert.ok(/Trae código: a\.js/.test(G.revisar('git push origin HEAD:NEXOCHAT', w) || ''), 'código debe negarse aunque diga [skip ci]');
  assert.strictEqual(G.revisar('git push -u origin trabajo', w), null, 'su propia rama pasa');
  fs.rmSync(d, { recursive: true, force: true });
});

t('el gancho real niega con salida 2', () => {
  const R = path.resolve(__dirname, '../..');
  let code = 0;
  try { execSync('node ' + path.join(__dirname, 'gancho_bash.js'), { input: JSON.stringify({ tool_input: { command: 'npm run build:web' }, cwd: R }), stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 2);
});
console.log('gancho_bash: ' + ok + '/4 verdes');
