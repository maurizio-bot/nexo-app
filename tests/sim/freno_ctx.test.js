// Prueba del freno de contexto (tests/sim/freno_ctx.js) y de su cableado (gancho Stop + subir.js).
// ROJA antes del parche docs/parches/freno_ctx_15-12.patch (B5): la parte «cableado» falla porque el gancho Stop dejaba cerrar
// a 236k totales y subir.js no medía nada (revisora 15-12 hasta ~236k).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const F = require('./freno_ctx');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'frenoctx-'));
const trans = (total, extra) => { const f = path.join(tmp, 't' + total + '.jsonl'); fs.writeFileSync(f, [
  JSON.stringify({ type: 'assistant', message: { usage: { input_tokens: 2, cache_read_input_tokens: total - 502, cache_creation_input_tokens: 0, output_tokens: 500 } } }),
  JSON.stringify({ type: 'assistant', isSidechain: true, message: { usage: { input_tokens: 9, cache_read_input_tokens: 10 } } })].concat(extra || []).join('\n')); return f; };
// Medida
assert.strictEqual(F.tokens(trans(236000)), 236000, 'suma la última respuesta propia, ignora subagentes');
assert.strictEqual(F.tokens(path.join(tmp, 'no_existe.jsonl')), null);
// Topes por rol: revisora 140k propios (240k totales), A/B 150k (250k)
assert.strictEqual(F.evaluar({ tokens: 236000, rol: 'revisora' }).nivel, 'aviso');
assert.strictEqual(F.evaluar({ tokens: 240000, rol: 'revisora' }).nivel, 'freno');
assert.strictEqual(F.evaluar({ tokens: 245000, rol: 'trabajo' }).nivel, 'aviso');
assert.strictEqual(F.evaluar({ tokens: 250000, rol: 'trabajo' }).nivel, 'freno');
assert.strictEqual(F.evaluar({ tokens: 180000, rol: 'trabajo' }).nivel, 'ok');
// Sin medida NUNCA pasa callado
assert.strictEqual(F.evaluar({ tokens: null, rol: 'revisora' }).nivel, 'sin_medida');
assert.strictEqual(F.medir({ env: { NEXO_ROL: 'revisora' }, root: tmp }).nivel, 'sin_medida');
assert.strictEqual(F.medir({ env: { NEXO_ROL: 'revisora', NEXO_CTX: '260000' }, root: tmp }).nivel, 'freno');
assert.strictEqual(F.rutaTranscripcion({ CLAUDE_CODE_SESSION_ID: 'abc' }, '/home/user/nexo-app'),
  path.join(os.homedir(), '.claude/projects/-home-user-nexo-app/abc.jsonl'));
// Cableado (rojo antes del parche): el gancho Stop no deja cerrar el turno a 245k con «.»; subir.js lo llama.
if (process.argv[2] !== '--solo-modulo') {
  process.env.NEXO_SILENCIO_DIR = tmp; process.env.NEXO_ROL = 'revisora';
  const G = require('./gancho_silencio');
  const r = G.manejar('Stop', { session_id: 'x', transcript_path: trans(245000, [JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: '.' }] } })]) },
    Date.parse('2026-12-15T12:00:00Z'), tmp, { saltos: [], aprobados: [] });
  assert.strictEqual(r.code, 2, 'Stop a 145k propios (revisora) debe frenar');
  assert.ok(/FRENO DE CONTEXTO/.test(r.err || ''), r.err);
  const s = fs.readFileSync(path.join(__dirname, 'subir.js'), 'utf8');
  assert.ok(/require\(['"]\.\/freno_ctx['"]\)/.test(s), 'subir.js debe medir con freno_ctx antes de revisar/publicar');
}
// Freno de gasto: $1/h por sesión
{ const t0 = Date.parse('2026-12-20T20:00:00Z');
  assert.strictEqual(F.evaluarGasto(0.9, '2026-12-20T20:00:00Z', t0 + 3600000).nivel, 'ok');
  assert.strictEqual(F.evaluarGasto(1.5, '2026-12-20T20:00:00Z', t0 + 3600000).nivel, 'gasto_alto');
  assert.strictEqual(F.evaluarGasto(0.2, '2026-12-20T20:00:00Z', t0 + 60000).nivel, 'ok', '15 min mínimos al arrancar');
  assert.strictEqual(F.evaluarGasto(NaN, '').nivel, 'sin_medida'); }
// Prueba del dueño 20-12 17:35 MX: $15/h entre las 4 sesiones (= $3,75/h cada una) solo hasta 21-12 01:00 UTC; después vuelve a $1/h
{ const t = Date.parse('2026-12-21T00:00:00Z');
  assert.strictEqual(F.evaluarGasto(3.5, '2026-12-20T23:00:00Z', t).nivel, 'ok', 'prueba $15/h: 3,5 $/h pasa');
  assert.strictEqual(F.evaluarGasto(4, '2026-12-20T23:00:00Z', t).nivel, 'gasto_alto');
  const d = Date.parse('2026-12-21T02:00:00Z');
  assert.strictEqual(F.evaluarGasto(3.5, '2026-12-21T01:00:00Z', d).nivel, 'gasto_alto', 'tras 01:00 UTC vuelve a $1/h'); }
// ARRANQUE CON MODELO (revisora 20-12; dueño: sesión en Sonnet/Haiku = salto): `--arranque` exige `--modelo <session_context.model>`
// y sale ≠0 si no es Opus/Fable; sin --modelo, también ≠0. Una sola versión en CLAUDE.md y skill relevo: nada de «relevos en sonnet».
{
  const { spawnSync } = require('child_process');
  assert.strictEqual(F.evaluarArranque(120000, 'claude-opus-5-5').nivel, 'ok');
  assert.strictEqual(F.evaluarArranque(120000, 'fable').nivel, 'ok');
  assert.strictEqual(F.evaluarArranque(120000, 'claude-sonnet-4-5').nivel, 'modelo');
  assert.strictEqual(F.evaluarArranque(120000, 'haiku').nivel, 'modelo');
  assert.strictEqual(F.evaluarArranque(120000, '').nivel, 'sin_modelo');
  assert.strictEqual(F.evaluarArranque(170000, 'opus').nivel, 'arranque_pesado');
  const cli = (...a) => spawnSync(process.execPath, [path.join(__dirname, 'freno_ctx.js'), '--arranque', ...a], { encoding: 'utf8' }).status;
  assert.strictEqual(cli('--ctx', '120000', '--modelo', 'claude-opus-5-5'), 0, 'opus ligero: 0');
  assert.notStrictEqual(cli('--ctx', '120000'), 0, 'sin --modelo: ≠0');
  assert.notStrictEqual(cli('--ctx', '120000', '--modelo', 'claude-sonnet-4-5'), 0, 'sonnet: ≠0');
  const RAIZ = path.join(__dirname, '..', '..');
  const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
  for (const f of ['CLAUDE.md', '.claude/skills/relevo/SKILL.md', 'docs/prompt_sucesora.md'])
    assert.ok(!/(relevos?|sucesoras?|arrancan|A\/B)[^.\n]{0,40}\bsonnet\b/i.test(leer(f)), f + ': dice relevos/sesiones en sonnet (solo Opus/Fable)');
  for (const f of ['.claude/skills/relevo/SKILL.md', 'docs/prompt_sucesora.md'])
    assert.ok(/--arranque[^\n]*--modelo/.test(leer(f)), f + ': el comando de arranque debe llevar --modelo <session_context.model>');
}
// --hora (coordinador 21-12 01:36): el crecimiento de propios se corta también DESPUÉS del arranque: ≤ 60k + 50k por hora
{ const F = require('./freno_ctx'), t0 = Date.parse('2026-12-21T00:00:00Z');
  assert.strictEqual(F.evaluarHora(150000, '2026-12-21T00:00:00Z', t0 + 30 * 60e3).nivel, 'ok', '50k propios a la media hora: ok');
  const alto = F.evaluarHora(200000, '2026-12-21T00:00:00Z', t0 + 30 * 60e3);
  assert.strictEqual(alto.nivel, 'crece'); assert.ok(/50k/.test(alto.msg) && /subagente/.test(alto.msg));
  assert.strictEqual(F.evaluarHora(260000, '2026-12-21T00:00:00Z', t0 + 3 * 3600e3).nivel, 'ok', '160k a las 3 h: ok (60k + 150k)');
  assert.strictEqual(F.evaluarHora(NaN, '', t0).nivel, 'sin_medida');
  const { spawnSync } = require('child_process');
  const r = spawnSync(process.execPath, [require('path').join(__dirname, 'freno_ctx.js'), '--hora', '--ctx', '400000', '--desde', new Date(Date.now() - 10 * 60e3).toISOString()], { encoding: 'utf8' });
  assert.strictEqual(r.status, 6, '--hora por encima del ritmo sale 6'); }
console.log('FRENOCTX ' + JSON.stringify({ resultado: 'OK' }));
