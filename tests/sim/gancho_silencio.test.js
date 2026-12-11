// Prueba del gancho «dueño ausente = silencio» (tests/sim/gancho_silencio.js).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silencio-'));
process.env.NEXO_SILENCIO_DIR = tmp;
const G = require('./gancho_silencio');
const T0 = Date.parse('2026-12-11T07:00:00Z'), MIN = 60000;
// Quién es el dueño
assert.ok(G.esDelDueno('Sí, pero se tiene que implementar en los documentos'));
for (const p of ['<system-reminder>x</system-reminder>', '[SYSTEM NOTIFICATION - NOT USER INPUT] algo', 'Vuelta revisora: get_session',
  'Revisora (01:02): vas en 224k', '<other-session nonce="1">hola</other-session>', '']) assert.ok(!G.esDelDueno(p), p);
// Sesión nueva: ausente desde el inicio
let r = G.manejar('SessionStart', { session_id: 's1' }, T0, tmp);
assert.ok(/MODO AUSENTE/.test(r.out));
// El dueño escribe: presente, sin aviso
G.manejar('UserPromptSubmit', { session_id: 's1', prompt: 'sigue' }, T0, tmp);
r = G.manejar('UserPromptSubmit', { session_id: 's1', prompt: '[SYSTEM NOTIFICATION] vuelta' }, T0 + 5 * MIN, tmp);
assert.ok(!r.out);
// Pasan 11 min sin el dueño: aviso
r = G.manejar('UserPromptSubmit', { session_id: 's1', prompt: '[SYSTEM NOTIFICATION] vuelta' }, T0 + 11 * MIN, tmp);
assert.ok(/MODO AUSENTE/.test(r.out));
// Stop con texto largo y dueño ausente: frena una vez y lo apunta
const tr = path.join(tmp, 't.jsonl');
const linea = (o) => JSON.stringify(o) + '\n';
fs.writeFileSync(tr, linea({ type: 'user', message: { content: 'aviso' } }) + linea({ type: 'assistant', message: { content: [{ type: 'text', text: 'x'.repeat(400) }] } }));
r = G.manejar('Stop', { session_id: 's1', transcript_path: tr }, T0 + 12 * MIN, tmp);
assert.strictEqual(r.code, 2);
assert.ok(fs.readFileSync(path.join(tmp, 'builds', 'silencio.log'), 'utf8').includes('s1 400'));
assert.strictEqual(G.manejar('Stop', { session_id: 's1', transcript_path: tr, stop_hook_active: true }, T0 + 12 * MIN, tmp).code, 0);
// Texto corto: pasa
fs.writeFileSync(tr, linea({ type: 'user', message: { content: 'aviso' } }) + linea({ type: 'assistant', message: { content: [{ type: 'text', text: 'Hecho.' }] } }));
assert.strictEqual(G.manejar('Stop', { session_id: 's1', transcript_path: tr }, T0 + 12 * MIN, tmp).code, 0);
// Dueño presente: texto largo permitido
G.manejar('UserPromptSubmit', { session_id: 's1', prompt: '¿cómo vamos?' }, T0 + 20 * MIN, tmp);
fs.writeFileSync(tr, linea({ type: 'user', message: { content: '¿cómo vamos?' } }) + linea({ type: 'assistant', message: { content: [{ type: 'text', text: 'y'.repeat(900) }] } }));
assert.strictEqual(G.manejar('Stop', { session_id: 's1', transcript_path: tr }, T0 + 21 * MIN, tmp).code, 0);
console.log('gancho_silencio: OK');
