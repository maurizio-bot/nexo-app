// Prueba del gancho «dueño ausente = silencio» (tests/sim/gancho_silencio.js).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silencio-'));
process.env.NEXO_SILENCIO_DIR = tmp;
process.env.NEXO_CTX = '110000'; // freno de contexto (freno_ctx.js): las transcripciones de prueba no traen usage
const G = require('./gancho_silencio');
const T0 = Date.parse('2026-12-11T07:00:00Z'), MIN = 60000;
// Quién es el dueño
assert.ok(G.esDelDueno('Sí, pero se tiene que implementar en los documentos'));
for (const p of ['<system-reminder>x</system-reminder>', '[SYSTEM NOTIFICATION - NOT USER INPUT] algo', 'Vuelta revisora: get_session',
  'Revisora (01:02): vas en 224k', '<other-session nonce="1">hola</other-session>', '']) assert.ok(!G.esDelDueno(p), p);
// Sesión nueva: ausente desde el inicio
let r = G.manejar('SessionStart', { session_id: 's1' }, T0, tmp);
assert.ok(/REGLA 1/.test(r.out));
// El dueño escribe: presente, sin aviso
G.manejar('UserPromptSubmit', { session_id: 's1', prompt: 'sigue' }, T0, tmp);
r = G.manejar('UserPromptSubmit', { session_id: 's1', prompt: '[SYSTEM NOTIFICATION] vuelta' }, T0 + 5 * MIN, tmp);
assert.ok(!r.out);
// Pasan 11 min sin el dueño: aviso de la REGLA 1
r = G.manejar('UserPromptSubmit', { session_id: 's1', prompt: '[SYSTEM NOTIFICATION] vuelta' }, T0 + 11 * MIN, tmp);
assert.ok(/REGLA 1/.test(r.out));
const tr = path.join(tmp, 't.jsonl');
const linea = (o) => JSON.stringify(o) + '\n';
const turno = (txt, u) => fs.writeFileSync(tr, linea({ type: 'user', message: { content: u || 'aviso' } }) + linea({ type: 'assistant', message: { content: [{ type: 'text', text: txt }] } }));
const stop = (extra) => G.manejar('Stop', Object.assign({ session_id: 's1', transcript_path: tr }, extra || {}), T0 + 12 * MIN, tmp);
// Texto largo: frena y apunta; 2.ª pasada apunta «repite» y deja pasar
turno('x'.repeat(400));
assert.strictEqual(stop().code, 2);
assert.ok(fs.readFileSync(path.join(tmp, 'builds', 'silencio.log'), 'utf8').includes('s1 400'));
assert.strictEqual(stop({ stop_hook_active: true }).code, 0);
assert.ok(/s1 400 repite/.test(fs.readFileSync(path.join(tmp, 'builds', 'silencio.log'), 'utf8')));
// Texto CORTO también frena (antes pasaba con ≤ 280): «Hecho.», un resumen de una línea
for (const t of ['Hecho.', 'La revisión completa de D2 sigue corriendo.', '..', '. ']) { turno(t); assert.strictEqual(stop().code, t.trim() === '.' ? 0 : 2, JSON.stringify(t)); }
// Solo «.» o nada: pasa
turno('.'); assert.strictEqual(stop().code, 0);
fs.writeFileSync(tr, linea({ type: 'user', message: { content: 'aviso' } }) + linea({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: {} }] } }));
assert.strictEqual(stop().code, 0);
// Traspaso al relevar: permitido; mencionarlo a media frase no
turno(G.TRASPASO + ' sigo en S1, rama x = abc.'); assert.strictEqual(stop().code, 0);
turno('Hecho. ' + G.TRASPASO + ' x'); assert.strictEqual(stop().code, 2);
// Dueño PRESENTE: igual frena (REGLA 1 manda sobre «dueño ausente»)
G.manejar('UserPromptSubmit', { session_id: 's1', prompt: '¿cómo vamos?' }, T0 + 20 * MIN, tmp);
turno('y'.repeat(900), '¿cómo vamos?');
assert.strictEqual(G.manejar('Stop', { session_id: 's1', transcript_path: tr }, T0 + 21 * MIN, tmp).code, 2);
assert.ok(/dueño-presente/.test(fs.readFileSync(path.join(tmp, 'builds', 'silencio.log'), 'utf8')));
// Pendiente 12 (dueño 14-12): el gancho no negaba nada porque cbfedf0 (13-12 13:25) quitó TODOS los ganchos de .claude/settings.json.
// La REGLA 1 volvió (CLAUDE.md línea 1): el gancho de silencio debe estar registrado en Stop, SessionStart y UserPromptSubmit.
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '.claude', 'settings.json'), 'utf8'));
for (const ev of ['Stop', 'SessionStart', 'UserPromptSubmit']) {
  const cmds = ((cfg.hooks || {})[ev] || []).flatMap((g) => (g.hooks || []).map((h) => h.command || ''));
  assert.ok(cmds.some((c) => c.includes('tests/sim/gancho_silencio.js') && c.trim().endsWith(ev)), 'settings.json: falta gancho_silencio.js ' + ev);
}
console.log('gancho_silencio: OK');
console.log('SILENCIO ' + JSON.stringify({ resultado: 'OK' }));
