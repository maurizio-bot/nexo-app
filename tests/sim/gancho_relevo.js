// CANDADO DE RELEVO (dueño 21-12): gancho PreToolUse de create_session / archive_session. Una ejecutora no abre sucesora ni se
// archiva si (1) hay cambios sin commit (git status no limpio), (2) hay commits que no están en ninguna rama remota, o (3) docs/TRASPASO.md
// de origin/NEXOCHAT no se reescribió en ESTE turno (commit posterior al último mensaje escrito de la transcripción; sin transcripción,
// en los últimos 30 min) o no tiene el formato fijo (≤ 20 líneas, sección «## S» y sección «## F»).
// PORQUÉ: relevos con trabajo sin subir y bloques de TRASPASO acumulados en las colas; la sucesora no sabía dónde seguir.
'use strict';
const fs = require('fs');
const { execSync } = require('child_process');

const HERR = /^mcp__claude-code-remote__(create_session|archive_session)$/;
const sh = (c, cwd) => execSync(c, { cwd, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 10000 }).trim();

// inicio del turno: último mensaje escrito (no resultado de herramienta) de la transcripción .jsonl
function inicioTurno(file) {
  let txt = '';
  try { txt = fs.readFileSync(file, 'utf8'); } catch (e) { return null; }
  let t = null;
  for (const l of txt.split('\n')) {
    if (!l.includes('"user"')) continue;
    let j; try { j = JSON.parse(l); } catch (e) { continue; }
    if (j.type !== 'user' || !j.message || j.message.role !== 'user' || !j.timestamp) continue;
    const c = j.message.content;
    const escrito = typeof c === 'string' || (Array.isArray(c) && c.some((p) => p && p.type === 'text'));
    if (escrito) { const v = Date.parse(j.timestamp); if (v > 0) t = v; }
  }
  return t;
}

function formatoMal(txt) {
  const lineas = String(txt || '').trimEnd().split('\n');
  if (lineas.length > 20) return 'tiene ' + lineas.length + ' líneas (máx 20)';
  if (!/^## S\b/m.test(txt) || !/^## F\b/m.test(txt)) return 'le falta la sección «## S» o «## F»';
  return null;
}

function decidir(entrada) {
  entrada = entrada || {};
  if (!HERR.test(entrada.tool_name || '')) return null;
  const cwd = entrada.cwd || process.cwd();
  try { sh('git rev-parse --git-dir', cwd); } catch (e) { return null; } // fuera de un repo: no estorba
  let sucio = '';
  try { sucio = sh('git status --porcelain', cwd); } catch (e) { sucio = ''; }
  if (sucio) return 'hay cambios sin commit (git status no está limpio): commit y push antes del relevo.\n' + sucio.split('\n').slice(0, 5).join('\n');
  let sinSubir = 0;
  try { sinSubir = Number(sh('git rev-list --count HEAD --not --remotes', cwd)) || 0; } catch (e) { sinSubir = 0; }
  if (sinSubir > 0) return sinSubir + ' commit(s) sin empujar en ' + (() => { try { return sh('git rev-parse --abbrev-ref HEAD', cwd); } catch (e) { return 'HEAD'; } })() + ': git push antes del relevo.';
  try { sh('git fetch -q origin NEXOCHAT', cwd); } catch (e) { /* sin red: lo que haya */ }
  let ct = 0, txt = '';
  try { ct = Number(sh('git log -1 --format=%ct origin/NEXOCHAT -- docs/TRASPASO.md', cwd)) * 1000 || 0; } catch (e) { ct = 0; }
  try { txt = sh('git show origin/NEXOCHAT:docs/TRASPASO.md', cwd); } catch (e) { txt = ''; }
  if (!ct || !txt) return 'docs/TRASPASO.md no está en origin/NEXOCHAT: reescribe tu sección (tarea, rama+sha, último CI, siguiente paso, bloqueos), commit [skip ci] y push.';
  const desde = (entrada.transcript_path && inicioTurno(entrada.transcript_path)) || (Date.now() - 30 * 60e3);
  if (ct < desde) return 'docs/TRASPASO.md no se actualizó en este turno (último cambio ' + new Date(ct).toISOString() + '): reescribe tu sección y empújala antes del relevo.';
  const mal = formatoMal(txt);
  if (mal) return 'docs/TRASPASO.md ' + mal + ': formato fijo, se reescribe, no se acumula.';
  return null;
}

// R12 (dueño 21-12: una sola S y una sola F siempre): abrir la sucesora deja una marca en .git; con la marca, otra sucesora se niega y el
// turno no termina (Stop) hasta archivar (archive_session la quita). Así la anterior queda archivada en el mismo turno del relevo.
function marca(cwd) { try { return require('path').join(require('path').resolve(cwd, sh('git rev-parse --git-dir', cwd)), 'nexo_relevo.json'); } catch (e) { return null; } }
function marcaViva(cwd) { const m = marca(cwd); if (!m) return false; try { return Date.now() - JSON.parse(fs.readFileSync(m, 'utf8')).at < 6 * 3600e3; } catch (e) { return false; } }
function manejar(entrada) {
  entrada = entrada || {};
  const cwd = entrada.cwd || process.cwd();
  if (entrada.hook_event_name === 'Stop') {
    return marcaViva(cwd) ? { decision: 'block', reason: 'CANDADO DE RELEVO: abriste la sucesora y no te archivaste: archive_session de esta sesión en este mismo turno (una sola S y una sola F).' } : null;
  }
  let no = decidir(entrada);
  if (!no && /create_session$/.test(entrada.tool_name || '') && marcaViva(cwd)) no = 'ya abriste una sucesora en este relevo: no se abre otra (una sola por frente); archívate.';
  if (!no && HERR.test(entrada.tool_name || '')) {
    const m = marca(cwd);
    if (m) { try { if (/create_session$/.test(entrada.tool_name)) fs.writeFileSync(m, JSON.stringify({ at: Date.now() })); else fs.rmSync(m, { force: true }); } catch (e) { /* sin disco: no estorba */ } }
  }
  if (!no) return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'CANDADO DE RELEVO: ' + no } };
}
module.exports = { manejar, decidir, inicioTurno, formatoMal };
if (require.main === module) {
  let s = '';
  process.stdin.on('data', (d) => { s += d; });
  process.stdin.on('end', () => {
    let r = null;
    try { r = manejar(JSON.parse(s || '{}')); } catch (e) { /* entrada rara: no estorba */ }
    if (r) process.stdout.write(JSON.stringify(r));
    process.exit(0);
  });
}
