// Prueba del candado de relevo (tests/sim/gancho_relevo.js; dueño 21-12): una ejecutora no abre sucesora ni se archiva
// (create_session / archive_session) con trabajo sin subir (git status sucio o commits sin empujar) ni sin haber reescrito
// docs/TRASPASO.md (formato fijo: ≤ 20 líneas, sección S y sección F) en NEXOCHAT en el turno del relevo.
// Camino real: el gancho se lanza como lo lanza Claude Code (node gancho_relevo.js con el JSON por stdin). Repo de juguete en /tmp.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execSync, spawnSync } = require('child_process');
const RAIZ = path.join(__dirname, '..', '..');
const GANCHO = path.join(__dirname, 'gancho_relevo.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grelevo-'));
const sh = (c, cwd, env) => execSync(c, { cwd: cwd || tmp, stdio: 'pipe', encoding: 'utf8', env: Object.assign({}, process.env, env || {}) });
sh('git init -q --bare origen.git');
sh('git clone -q origen.git w');
const w = path.join(tmp, 'w');
sh('git config user.email t@t && git config user.name t && git checkout -q -b NEXOCHAT', w);
fs.writeFileSync(path.join(w, 'a.md'), 'x\n'); sh('git add -A && git commit -q -m base && git push -q origin NEXOCHAT', w);

const TR_OK = '# TRASPASO\n## S\n- tarea: S-6\n- rama: claude/x abc1234\n- CI: 3576 verde\n- siguiente: publicar\n- bloqueos: ninguno\n' +
  '## F\n- tarea: F-1\n- rama: claude/y def5678\n- CI: 3575 rojo\n- siguiente: arreglo\n- bloqueos: ninguno\n';
const traspaso = (txt, fecha) => {
  fs.mkdirSync(path.join(w, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(w, 'docs', 'TRASPASO.md'), txt);
  const env = fecha ? { GIT_COMMITTER_DATE: fecha, GIT_AUTHOR_DATE: fecha } : {};
  sh('git add -A && git commit -q -m "TRASPASO [skip ci]" && git push -q origin NEXOCHAT', w, env);
};
// transcripción con el inicio del turno (último mensaje escrito) en `t`
const transcripcion = (t) => {
  const f = path.join(tmp, 'tr-' + Math.random().toString(36).slice(2) + '.jsonl');
  fs.writeFileSync(f, JSON.stringify({ type: 'user', timestamp: new Date(t).toISOString(), message: { role: 'user', content: 'FRENTE = S' } }) + '\n' +
    JSON.stringify({ type: 'user', timestamp: new Date(t + 5000).toISOString(), message: { role: 'user', content: [{ type: 'tool_result', content: 'ok' }] } }) + '\n');
  return f;
};
const corre = (tool, extra) => {
  const r = spawnSync(process.execPath, [GANCHO], { input: JSON.stringify(Object.assign({ tool_name: tool, tool_input: {}, cwd: w }, extra || {})), encoding: 'utf8', timeout: 30000 });
  let j = null; try { j = JSON.parse(r.stdout || 'null'); } catch (e) { j = null; }
  return { niega: !!(j && j.hookSpecificOutput && j.hookSpecificOutput.permissionDecision === 'deny') || r.status === 2, motivo: (j && j.hookSpecificOutput && j.hookSpecificOutput.permissionDecisionReason) || r.stderr || '' };
};
const CREA = 'mcp__claude-code-remote__create_session', ARCH = 'mcp__claude-code-remote__archive_session';
const r = { resultado: 'FALLO' };
try {
  assert.ok(fs.existsSync(GANCHO), 'falta tests/sim/gancho_relevo.js');
  // R1: sin TRASPASO.md en NEXOCHAT → niega
  r.R1 = corre(CREA).niega; assert.ok(r.R1, 'R1: sin docs/TRASPASO.md debía negar');
  // R2: TRASPASO de hace 2 h, turno que empezó hace 1 min → niega (no se actualizó en el turno del relevo)
  traspaso(TR_OK, new Date(Date.now() - 2 * 3600e3).toISOString());
  r.R2 = corre(ARCH, { transcript_path: transcripcion(Date.now() - 60e3) }).niega; assert.ok(r.R2, 'R2: TRASPASO viejo debía negar');
  // R3: TRASPASO de ahora pero con 25 líneas → niega
  traspaso(TR_OK + '- x\n'.repeat(12));
  r.R3 = corre(CREA, { transcript_path: transcripcion(Date.now() - 60e3) }).niega; assert.ok(r.R3, 'R3: TRASPASO > 20 líneas debía negar');
  // R4: TRASPASO sin sección F → niega
  traspaso('# TRASPASO\n## S\n- tarea: S-6\n');
  r.R4 = corre(CREA, { transcript_path: transcripcion(Date.now() - 60e3) }).niega; assert.ok(r.R4, 'R4: TRASPASO sin sección F debía negar');
  // R5: TRASPASO bien y al día → deja pasar
  traspaso(TR_OK);
  const t0 = Date.now() - 60e3;
  r.R5 = !corre(CREA, { transcript_path: transcripcion(t0) }).niega; assert.ok(r.R5, 'R5: todo limpio y TRASPASO al día debía pasar');
  // R6: cambio sin commit → niega
  fs.appendFileSync(path.join(w, 'a.md'), 'y\n');
  r.R6 = corre(ARCH, { transcript_path: transcripcion(t0) }).niega; assert.ok(r.R6, 'R6: git status sucio debía negar');
  // R7: commit sin empujar (en otra rama) → niega
  sh('git checkout -q -b claude/z && git add -A && git commit -q -m trabajo', w);
  r.R7 = corre(ARCH, { transcript_path: transcripcion(t0) }).niega; assert.ok(r.R7, 'R7: commit sin empujar debía negar');
  // R8: empujada → pasa; otra herramienta nunca se toca
  sh('git push -q -u origin claude/z', w);
  r.R8 = !corre(ARCH, { transcript_path: transcripcion(t0) }).niega && !corre('mcp__claude-code-remote__send_message').niega;
  assert.ok(r.R8, 'R8: rama empujada debía pasar y send_message no se toca');
  // R12 (dueño 21-12, una sola S y una sola F): tras abrir la sucesora, una segunda sucesora se niega y la sesión no puede terminar el
  // turno (Stop) sin archivarse; al archivarse, el turno termina
  const trR = transcripcion(t0);
  const stop = () => { const q = spawnSync(process.execPath, [GANCHO], { input: JSON.stringify({ hook_event_name: 'Stop', cwd: w, transcript_path: trR }), encoding: 'utf8', timeout: 30000 }); let j = null; try { j = JSON.parse(q.stdout || 'null'); } catch (e) { j = null; } return !!(j && j.decision === 'block') || q.status === 2; };
  const stop0 = stop();
  const crea1 = corre(CREA, { transcript_path: trR }).niega, crea2 = corre(CREA, { transcript_path: trR }).niega, stop1 = stop();
  const arch = corre(ARCH, { transcript_path: trR }).niega, stop2 = stop();
  r.R12 = { stop0, crea1, crea2, stop1, arch, stop2 };
  assert.ok(!stop0 && !crea1 && crea2 && stop1 && !arch && !stop2, 'R12: sucesora única y archivo en el mismo turno ' + JSON.stringify(r.R12));
  // R9: registrado en .claude/settings.json para create_session y archive_session
  const st = JSON.parse(fs.readFileSync(path.join(RAIZ, '.claude', 'settings.json'), 'utf8'));
  const reg = (tool) => (st.hooks.PreToolUse || []).some((h) => new RegExp('^(?:' + h.matcher + ')$').test(tool) && h.hooks.some((x) => /tests\/sim\/gancho_relevo\.js/.test(x.command)));
  r.R9 = reg(CREA) && reg(ARCH);
  r.R9 = r.R9 && (st.hooks.Stop || []).some((h) => h.hooks.some((x) => /tests\/sim\/gancho_relevo\.js/.test(x.command))); assert.ok(r.R9, 'R9: gancho_relevo.js no está registrado para create_session y archive_session');
  // R10: el repo trae docs/TRASPASO.md en formato fijo y el prompt y CLAUDE.md mandan leer SOLO CLAUDE.md, cola y TRASPASO.md
  const tr = fs.readFileSync(path.join(RAIZ, 'docs', 'TRASPASO.md'), 'utf8');
  const pr = fs.readFileSync(path.join(RAIZ, 'docs', 'PROMPT_EJECUTOR.md'), 'utf8'), cl = fs.readFileSync(path.join(RAIZ, 'CLAUDE.md'), 'utf8');
  r.R10 = tr.trimEnd().split('\n').length <= 20 && /^## S\b/m.test(tr) && /^## F\b/m.test(tr) && /SOLO CLAUDE\.md, su cola y docs\/TRASPASO\.md/.test(pr) && /docs\/TRASPASO\.md/.test(cl) && /al cerrar una tarea/i.test(pr);
  assert.ok(r.R10, 'R10: docs/TRASPASO.md, PROMPT_EJECUTOR.md o CLAUDE.md sin la regla nueva');
  // R11: la ejecutora (FRENTE = S|F) no lee transcripciones de la sesión anterior, y el gancho está registrado
  const GS = require('./gancho_sesiones'), le = { tool_name: 'mcp__claude-code-remote__list_events', transcript_path: transcripcion(t0) };
  const regS = (st.hooks.PreToolUse || []).some((h) => new RegExp('^(?:' + h.matcher + ')$').test(le.tool_name) && h.hooks.some((x) => /gancho_sesiones\.js/.test(x.command)));
  r.R11 = !!(GS.decidir(le) && GS.decidir(le).no) && regS; assert.ok(r.R11, 'R11: la ejecutora puede leer la transcripción de la anterior');
  r.resultado = 'OK';
} catch (e) { r.porque = e.message; }
console.log('GANCHORELEVO ' + JSON.stringify(r));
process.exit(r.resultado === 'OK' ? 0 : 1);
