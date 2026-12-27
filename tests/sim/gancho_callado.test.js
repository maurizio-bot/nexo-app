// node tests/sim/gancho_callado.test.js
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execSync, spawnSync } = require('child_process');
const G = require('./gancho_callado.js');
const U = (t, k) => JSON.stringify({ type: 'user', origin: { kind: k }, message: { content: t } }), H = () => JSON.stringify({ type: 'user', toolUseResult: {}, message: { content: [{ type: 'tool_result', content: 'x' }] } });
let n = 0; const A = (t) => JSON.stringify({ type: 'assistant', uuid: 'u' + (++n), message: { content: [{ type: 'text', text: t }, { type: 'tool_use', name: 'Bash' }] } });
const E = (...l) => G.escrito(l);
assert(!E(U('aviso', 'task-notification'), A('.')), 'solo un punto'); assert(!E(U('aviso', 'task-notification'), A('')), 'nada');
assert(E(U('aviso', 'task-notification'), A('Sellada. La guardo.'), H(), A('.')), 'entre comandos');
assert(E(U('aviso', 'task-notification'), A('. Sigo'), H()), 'un punto y algo más'); assert(!E(U('¿cómo vas?', 'human'), A('Bien'), H(), A('Ya acabo')), 'contesta al dueño');
assert(!E(U('x', 'human'), A('Hola'), U('aviso', 'task-notification'), A('.')), 'lo de otro turno no cuenta'); assert(!E(U('x', 'peer'), A('Traspaso de contexto: …')), 'el traspaso');
assert(E(U([{ type: 'text', text: 'mensaje de otra sesión' }], 'peer'), A('Entendido')), 'a otra sesión no se le contesta en el chat');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'callado-'));
try {
  execSync('git init -q', { cwd: d }); const tr = path.join(d, 't.jsonl'), av = [], ev = { hook_event_name: 'Stop', cwd: d, transcript_path: tr }, M = () => G.manejar(ev, { avisa: (c, t) => av.push(t) });
  const L = [U('aviso', 'task-notification'), A('Voy con las pruebas')], pon = () => fs.writeFileSync(tr, L.join('\n') + '\n');
  pon(); assert(/CANDADO DE SILENCIO/.test(M().reason)); assert(/ESCRIBIÓ/.test(av[0])); L.push(A('.')); pon(); assert(!M(), 'ya corregida, cierra'); assert.strictEqual(av.length, 1);
  L.push(A('Perdón')); pon(); assert(M()); L.push(A('Otra')); pon(); assert(M()); L.push(A('Más')); pon(); assert(!M(), 'con el tope no da vueltas');
  // por donde lo llama Claude: gancho_parado.js, con su aviso apagado (sin id de sesión)
  const llama = () => spawnSync('node', [path.join(__dirname, 'gancho_parado.js')], { input: JSON.stringify(ev), encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_CODE_REMOTE_SESSION_ID: '' }) }).stdout;
  L.push(U('aviso', 'task-notification'), A('Lista la prueba')); pon(); const s = llama(); assert(/CANDADO DE SILENCIO|NADIE PARADO/.test(s), s);
  fs.writeFileSync(path.join(d, '.git/nexo_coordinacion'), ''); L.push(A('hola')); pon(); assert(!M(), 'la coordinación no');
  console.log('✓ gancho_callado');
} finally { fs.rmSync(d, { recursive: true, force: true }); }
