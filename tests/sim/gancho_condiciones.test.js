// node tests/sim/gancho_condiciones.test.js
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { execSync } = require('child_process');
const G = require('./gancho_condiciones.js');
const YO = 'cse_011rdCWXNfNnmCzEfKCNEEkD', ELLA = 'cse_otra';
const rem = fs.mkdtempSync(path.join(os.tmpdir(), 'cond-rem-')), d = fs.mkdtempSync(path.join(os.tmpdir(), 'cond-'));
const sh = (c) => execSync(c, { cwd: d, stdio: 'pipe', encoding: 'utf8' });
execSync('git init -q --bare', { cwd: rem });
fs.mkdirSync(path.join(d, 'docs')); fs.mkdirSync(path.join(d, 'src'));
fs.writeFileSync(path.join(d, 'CLAUDE.md'), 'a'); fs.writeFileSync(path.join(d, 'docs/TANDAS.md'), 'a'); fs.writeFileSync(path.join(d, 'src/a.js'), 'a');
sh('git init -q && git config user.name x && git config user.email x@x && git remote add origin ' + rem + ' && git add -A && git commit -qm a && git push -q origin HEAD:NEXOCHAT && git fetch -q origin');
const tr = path.join(d, '..', path.basename(d) + '.jsonl');
const pide = (n, i, ses) => G.manejar({ hook_event_name: 'PreToolUse', cwd: d, tool_name: n, tool_input: i, transcript_path: tr }, { sesion: ses || YO });
const no = (n, i, m) => { for (const s of [YO, ELLA]) assert(pide(n, i, s), 'debía negar: ' + (m || JSON.stringify(i))); };
const si = (n, i, m) => { for (const s of [YO, ELLA]) assert.strictEqual(pide(n, i, s), null, 'debía dejar: ' + (m || JSON.stringify(i))); };
try {
  fs.writeFileSync(tr, '');
  // 1. editar reglas y candados, a mano o por script
  no('Edit', { file_path: path.join(d, 'CLAUDE.md') }); no('Write', { file_path: path.join(d, 'docs/TANDAS.md') });
  no('Write', { file_path: path.join(d, '.claude/settings.json') }); si('Edit', { file_path: path.join(d, 'src/a.js') });
  for (const c of ['echo x >> CLAUDE.md', "sed -i 's/a/b/' docs/TANDAS.md", 'rm -f tests/sim/gancho_parado.js', "python3 - <<'E'\nopen('docs/TANDAS.md','w').write('')\nE",
    'cp /tmp/x .claude/settings.json', 'cat a | tee docs/PROMPT_EJECUTOR.md', 'git rm -q tests/sim/parado.sh', 'pkill -f parado.sh', 'touch .git/nexo_coordinacion', 'rm .git/nexo_parado.json',
    "node -e \"require('fs').writeFileSync('CLAUDE.md','')\""]) no('Bash', { command: c });
  for (const c of ['cat CLAUDE.md', "grep -n 'x' docs/TANDAS.md > /tmp/x", "sed -n '1,9p' tests/sim/gancho_parado.js", 'node tests/sim/gancho_parado.test.js', 'node tests/sim/subir.js revisar', 'bash tests/sim/parado.sh',
    'rm -f /tmp/a; cat docs/TANDAS.md', 'git status']) si('Bash', { command: c });
  assert(pide('Bash', { command: 'rm -f .git/nexo_relevo.json' }, ELLA)); assert.strictEqual(pide('Bash', { command: 'rm -f .git/nexo_relevo.json' }, YO), null, 'permiso fijo de coordinación');
  // 2. lo que se cuela por otro lado se para al empujar
  fs.writeFileSync(path.join(d, 'src/a.js'), 'b'); sh('git commit -qam b'); si('Bash', { command: 'git push origin HEAD:NEXOCHAT' });
  fs.writeFileSync(path.join(d, 'docs/TANDAS.md'), 'b'); no('Bash', { command: 'git commit -qam c && git push origin HEAD:NEXOCHAT' }, 'commit y push en la misma orden');
  sh('git commit -qam c'); no('Bash', { command: 'git push origin HEAD:NEXOCHAT' }); no('Bash', { command: 'node tests/sim/subir.js revisar' });
  assert(G.manejar({ cwd: os.tmpdir(), tool_name: 'Bash', tool_input: { command: 'cd ' + d + ' && git push' }, transcript_path: tr }, { sesion: ELLA }), 'desde otra carpeta');
  // 3. mandar parar
  for (const m of ['Quédate en espera.', 'Sigue en espera hasta nuevo aviso', 'No tomes otra tarea', 'Detente']) assert(pide('mcp__claude-code-remote__send_message', { message: m }), m);
  for (const m of ['Nadie parado: toma D-1', 'No esperes la captura, sigue con D-1', 'Tope de gasto semanal: cierra y quédate en espera']) assert.strictEqual(pide('mcp__claude-code-remote__send_message', { message: m }), null, m);
  // 4. la llave: solo el dueño, solo aquí, solo una hora
  const linea = (x) => fs.writeFileSync(tr, JSON.stringify(Object.assign({ type: 'user', timestamp: new Date().toISOString(), origin: { kind: 'human' }, message: { role: 'user', content: 'Autorizo cambiar las reglas' } }, x)) + '\n');
  const ed = () => pide('Edit', { file_path: path.join(d, 'CLAUDE.md') });
  linea({}); assert.strictEqual(ed(), null, 'el dueño abre'); assert(pide('Edit', { file_path: path.join(d, 'CLAUDE.md') }, ELLA), 'en una ejecutora no abre');
  linea({ origin: { kind: 'task-notification' } }); assert(ed(), 'un aviso no abre'); linea({ isCompactSummary: true }); assert(ed(), 'un resumen no abre');
  linea({ timestamp: new Date(Date.now() - 61 * 60e3).toISOString() }); assert(ed(), 'caduca');
  linea({ message: { role: 'user', content: 'nunca dije autorizo cambiar las reglas' } }); assert(ed(), 'citar la frase no abre');
  // 5. coordinación no cierra sin vigilante
  const fin = (vivo, s) => G.manejar({ hook_event_name: 'Stop', cwd: d }, { sesion: s || YO, vivo });
  assert(fin(false)); assert.strictEqual(fin(true), null); assert.strictEqual(fin(false, ELLA), null);
  console.log('✓ gancho_condiciones');
} finally { fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(rem, { recursive: true, force: true }); fs.rmSync(tr, { force: true }); }
