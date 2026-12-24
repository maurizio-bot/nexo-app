// node tests/sim/gancho_parado.test.js
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { execSync, spawn, spawnSync } = require('child_process');
const G = require('./gancho_parado.js');
const T = 1e12;
// qué cuenta como pruebas corriendo
assert.strictEqual(G.pruebasDesde('  90 node tests/sim/zona.js --cambio\n 5 node otra.js', T), T - 90000);
assert.strictEqual(G.pruebasDesde('  90 bash -c node tests/sim/zona.js x.js; tail\n 7 grep zona.js', T), 0, 'la orden que la nombra no es la prueba');
assert.strictEqual(G.pruebasDesde('', T), 0);
// reglas
assert(G.decide({ desde: 0 }).cierra, 'sin pruebas se cierra');
assert(G.decide({ desde: T, coordinacion: true }).cierra); assert(G.decide({ desde: T, aviso: true }).cierra, 'avisó del freno');
let r = G.decide({ desde: T, trabajo: 1, est: null }); assert(!r.cierra);
r = G.decide({ desde: T, trabajo: 1, est: r.est }); assert(!r.cierra, 'segunda vez sin tocar nada');
assert(G.decide({ desde: T, trabajo: 1, est: r.est }).cierra, 'tope: no da vueltas sin fin');
r = G.decide({ desde: T, trabajo: 9, est: r.est }); assert(!r.cierra, 'trabajó: la cuenta empieza otra vez y sigue sin cerrar');
assert(!G.decide({ desde: T + 60000, trabajo: 9, est: { tanda: T, negadas: 2, trabajo: 9 } }).cierra, 'otra tanda, cuenta nueva');
// de punta a punta, como lo llama el arnés: repo de mentira y un zona.js de mentira vivo
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'parado-'));
fs.mkdirSync(path.join(d, 'tests/sim'), { recursive: true }); fs.writeFileSync(path.join(d, 'tests/sim/zona.js'), 'setTimeout(()=>{},60000)');
const rem = fs.mkdtempSync(path.join(os.tmpdir(), 'parado-rem-')); execSync('git init -q --bare', { cwd: rem });
execSync('git init -q && git remote add origin ' + rem + ' && git add -A && git -c user.name=x -c user.email=x@x commit -qm a', { cwd: d });
const llama = (tr) => spawnSync('node', [path.join(__dirname, 'gancho_parado.js')], { input: JSON.stringify({ hook_event_name: 'Stop', cwd: d, transcript_path: tr }), encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_prueba1' }) }).stdout;
const aviso = () => { for (let i = 0; i < 40; i++) { try { return execSync('git log -1 --format=%s aviso/parado-prueba1', { cwd: rem, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { execSync('sleep 0.1'); } } return ''; };
const otra = G.pruebasDesde(execSync('ps -eo etimes=,args=', { encoding: 'utf8' }), Date.now()) > 0; // si en la máquina ya corre una tanda de verdad, «sin pruebas» no se puede mirar aquí
if (!otra) assert.strictEqual(llama(''), '', 'sin pruebas no estorba');
const p = spawn('node', ['tests/sim/zona.js', 'x.js'], { cwd: d, stdio: 'ignore' });
setTimeout(() => {
  try {
    assert(/NADIE PARADO/.test(llama('')), 'con pruebas corriendo no deja cerrar'); assert(/INTENTÓ PARARSE.*skip ci/.test(aviso()), 'avisa a coordinación'); assert(/NADIE PARADO/.test(llama('')));
    assert.strictEqual(llama(''), '', 'tope'); execSync('sleep 1'); assert(/PARADA/.test(aviso()), 'y también cuando se para');
    fs.mkdirSync(path.join(d, 'src')); fs.writeFileSync(path.join(d, 'src/a.js'), '1'); assert(/NADIE PARADO/.test(llama('')), 'tras trabajar, sigue sin poder pararse');
    const tr = path.join(d, 't.jsonl'); fs.writeFileSync(tr, JSON.stringify({ timestamp: new Date(Date.now() + 1000).toISOString(), message: { content: [{ type: 'tool_use', name: 'mcp__claude-code-remote__send_message' }] } }) + '\n');
    assert.strictEqual(llama(tr), '', 'avisó: puede cerrar');
    fs.writeFileSync(path.join(d, '.git/nexo_coordinacion'), ''); assert.strictEqual(llama(''), '', 'la coordinación no');
    console.log('✓ gancho_parado');
  } finally { p.kill(); fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(rem, { recursive: true, force: true }); }
}, 1500);
