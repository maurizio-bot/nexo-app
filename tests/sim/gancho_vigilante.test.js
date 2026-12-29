// node tests/sim/gancho_vigilante.test.js [transcripción.jsonl]: con transcripción, además cuenta qué órdenes reales habría frenado
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { execSync } = require('child_process');
const G = require('./gancho_vigilante.js');
const YO = 'cse_011rdCWXNfNnmCzEfKCNEEkD';
const rem = fs.mkdtempSync(path.join(os.tmpdir(), 'vig-rem-')), d = fs.mkdtempSync(path.join(os.tmpdir(), 'vig-')), tr = d + '.jsonl';
const sh = (c) => execSync(c, { cwd: d, stdio: 'pipe', encoding: 'utf8' });
execSync('git init -q --bare', { cwd: rem });
for (const x of ['tests/sim', '.claude', 'src']) fs.mkdirSync(path.join(d, x), { recursive: true });
fs.writeFileSync(path.join(d, 'tests/sim/parado.sh'), 'a'); fs.writeFileSync(path.join(d, '.claude/settings.json'), '{"x":"gancho_vigilante"}'); fs.writeFileSync(path.join(d, 'src/a.js'), 'a');
sh('git init -q && git config user.name x && git config user.email x@x && git remote add origin ' + rem + ' && git add -A && git commit -qm a && git push -q origin HEAD:NEXOCHAT && git fetch -q origin');
const pide = (n, i) => G.manejar({ hook_event_name: 'PreToolUse', cwd: d, tool_name: n, tool_input: i, transcript_path: tr }, { sesion: YO });
const cmd = (c) => pide('Bash', { command: c });
try {
  const uso = (id, c) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command: c } }] } });
  const res = (id, t) => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'Command running in background with ID: ' + t + '. Output' }] } });
  const base = [uso('u1', 'bash tests/sim/parado.sh'), res('u1', 'bvig1'), uso('u2', 'node x.js'), res('u2', 'botra')].join('\n') + '\n';
  fs.writeFileSync(tr, base);
  assert(pide('TaskStop', { task_id: 'bvig1' })); assert.strictEqual(pide('TaskStop', { task_id: 'botra' }), null);
  assert(pide('Edit', { file_path: d + '/tests/sim/parado.sh' })); assert(pide('Write', { file_path: d + '/tests/sim/gancho_vigilante.js' })); assert.strictEqual(pide('Edit', { file_path: d + '/CLAUDE.md' }), null);
  for (const c of ['pkill -f parado.sh', 'kill $(pgrep -f parado)', 'rm tests/sim/parado.sh', 'echo x > tests/sim/parado.sh', "sed -i 's/15/99/' tests/sim/parado.sh", 'git rm -q tests/sim/gancho_vigilante.js', 'rm .git/nexo_vigilante.json']) assert(cmd(c), c);
  for (const c of ['bash tests/sim/parado.sh', 'cat tests/sim/parado.sh', 'rm -f /tmp/x; cat tests/sim/parado.sh > /tmp/y', 'touch CLAUDE.md', "sed -i 's/a/b/' docs/TANDAS.md", 'pgrep -af parado.sh', 'node tests/sim/gancho_vigilante.test.js',
    "python3 - <<'E'\nopen('NOVEDADES.md','w').write('')\nE\nnode tests/sim/subir.js revisar", 'git push origin HEAD:NEXOCHAT']) assert.strictEqual(cmd(c), null, c);
  fs.writeFileSync(path.join(d, 'src/a.js'), 'b'); sh('git commit -qam b'); assert.strictEqual(cmd('git push'), null);
  fs.writeFileSync(path.join(d, '.claude/settings.json'), '{}'); sh('git commit -qam c'); assert(cmd('git push'), 'desconectarlo');
  sh('git reset -q --hard HEAD~1'); fs.writeFileSync(path.join(d, 'tests/sim/parado.sh'), 'b'); sh('git commit -qam d'); assert(cmd('git push'), 'cambiarlo');
  const dice = (s, x) => { fs.writeFileSync(tr, base + JSON.stringify(Object.assign({ type: 'user', timestamp: new Date().toISOString(), origin: { kind: 'human' }, message: { content: s } }, x)) + '\n'); return !pide('TaskStop', { task_id: 'bvig1' }); };
  assert(dice('Quita el candado del vigilante')); assert(dice('Te autorizo a cambiar el vigilante')); assert(dice('apaga el vigilante'));
  assert(!dice('Quiero que pongas un candado donde tú no puedes manipular el vigilante.')); assert(!dice('no quites el vigilante')); assert(!dice('Autorizo cambiar las reglas.'));
  assert(!dice('Quita el vigilante', { origin: { kind: 'task-notification' } })); assert(!dice('Quita el vigilante', { timestamp: new Date(Date.now() - 2 * 3600e3).toISOString() }));
  fs.writeFileSync(tr, base); const fin = (v, s, t) => G.manejar({ hook_event_name: 'Stop', cwd: d, transcript_path: tr }, { sesion: s || YO, vivo: v, ahora: t || Date.parse('2027-01-03T06:00:00Z') });
  assert(fin(false)); assert.strictEqual(fin(true), null); assert.strictEqual(fin(false, 'cse_otra'), null);
  assert.strictEqual(fin(false, YO, Date.parse('2027-01-03T05:59:00Z')), null, 'pausa del dueño hasta el 3-01'); assert(fin(false), 'el 3-01 vuelve a exigirlo');
  console.log('✓ gancho_vigilante');
} finally { fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(rem, { recursive: true, force: true }); fs.rmSync(tr, { force: true }); }
if (process.argv[2]) {
  let n = 0; const m = [];
  for (const l of fs.readFileSync(process.argv[2], 'utf8').split('\n')) { if (!l.includes('"name":"Bash"')) continue; try { for (const p of JSON.parse(l).message.content) if (p.type === 'tool_use' && p.name === 'Bash') { n++; const r = G.bash(String(p.input.command).replace(/\bgit\b[^\n;&|]*\bpush\b/g, 'x').replace(/subir\.js/g, 'x'), '/tmp'); if (r) m.push(r + ' ← ' + p.input.command.replace(/\n/g, ' ⏎ ').slice(0, 150)); } } catch (e) { /* otra */ } }
  console.log(n + ' órdenes reales, habría frenado ' + m.length); m.forEach((x) => console.log('  ' + x));
}
