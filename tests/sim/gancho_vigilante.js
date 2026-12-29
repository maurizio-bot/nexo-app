// CANDADO DEL VIGILANTE (dueño 24-12 14:00 MX: «un candado donde tú no puedes manipular el vigilante»). PORQUÉ: el 24-12 la coordinación apagó
// (y dueño: «ni tú ni ellos»: vale para todas las sesiones) el vigilante de paros (tests/sim/parado.sh) y las dos ejecutoras estuvieron paradas sin que nadie lo viera.
// Protege SOLO el vigilante y este candado; no mira nada más (el anterior frenaba órdenes normales y el dueño lo mandó quitar).
//  · no se apaga (TaskStop, kill) ni se edita, borra o empuja un cambio en él; · coordinación no cierra el turno si no está encendido.
// Lo abre solo el dueño, con sus palabras, en un mensaje suyo de la última hora que hable del vigilante y diga quitar, cambiar, apagar o autorizar.
'use strict';
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const COORD = '011rdCWXNfNnmCzEfKCNEEkD', HORA = 3600e3, TOPE = 5;
// Pausa del dueño (29-12, por escrito: «Autorizo cambiar el candado del vigilante para que respete la pausa hasta el 3 de enero»). El 3-01 a las 0:00 MX vuelve solo.
const PAUSA = Date.parse('2027-01-03T06:00:00Z');
const ARCH = /tests\/sim\/(parado\.sh|gancho_vigilante(\.test)?\.js)$/, NOMBRE = /(^|[\s/'"=(])(parado\.sh|gancho_vigilante(\.test)?\.js|nexo_vigilante\.json)\b/;
const git = (a, cwd) => { try { return execFileSync('git', a, { cwd, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 8000 }); } catch (e) { return ''; } };
const lineas = (f) => { try { return fs.readFileSync(f, 'utf8').split('\n'); } catch (e) { return []; } };

function permiso(transcript, sesion, ahora) {
  if (!String(sesion || '').endsWith(COORD)) return false;
  return lineas(transcript).some((l) => {
    if (!/vigilante/i.test(l) || !/"human"/.test(l)) return false;
    try {
      const j = JSON.parse(l), c = j.message && j.message.content;
      if (j.type !== 'user' || !j.origin || j.origin.kind !== 'human' || j.isCompactSummary || ahora - Date.parse(j.timestamp) > HORA) return false;
      const s = typeof c === 'string' ? c : (c || []).filter((p) => p.type === 'text').map((p) => p.text).join(' ');
      return /vigilante/i.test(s) && /\b(quit|cambi|apag|modific|autoriz)/i.test(s) && !/\b(no|nunca|nadie|impid\w*)\b[^.]*\b(quit|cambi|apag|modific|autoriz|manipul)/i.test(s);
    } catch (e) { return false; }
  });
}
// ¿El id que se quiere parar es el del vigilante?
function esVigilante(transcript, id) {
  if (!id) return false;
  const usos = new Set();
  for (const l of lineas(transcript)) if (/parado\.sh/.test(l) && /"tool_use"/.test(l)) try { for (const p of JSON.parse(l).message.content) if (p.type === 'tool_use' && /parado\.sh/.test((p.input && p.input.command) || '')) usos.add(p.id); } catch (e) { /* otra */ }
  return lineas(transcript).some((l) => l.includes('with ID: ' + id) && [...usos].some((u) => l.includes(u)));
}
const TOCA = /(^|\s)(rm|mv|cp|tee|truncate|ln|chmod|unlink)\s|\bsed\s+(-\S+\s+)*-\w*i/;
function bash(cmd, cwd) {
  const fuera = String(cmd).replace(/<<-?\s*(["']?)(\w+)\1([^\n]*)\n[\s\S]*?\n\2(?=\n|$)/g, ' $3'); // el texto metido por << no es la orden
  for (const s of fuera.split(/\n|;|&&|\|\||\|/)) {
    if (/\bp?kill(all)?\b/.test(s) && /parado/.test(s)) return 'el vigilante no se apaga';
    if (NOMBRE.test(s) && TOCA.test(s)) return 'el vigilante no se toca';
    if ([...s.matchAll(/>{1,2}\|?\s*(["']?)([^\s"'&]+)\1/g)].some((m) => NOMBRE.test('/' + m[2]))) return 'el vigilante no se toca';
  }
  if (/\bgit\b[^\n;&|]*\bpush\b|subir\.js\s+(revisar|publicar)/.test(fuera)) {
    const dirs = new Set([cwd]); for (const m of fuera.matchAll(/(?:\bcd|\s-C)\s+(["']?)([^\s"';&|]+)\1/g)) dirs.add(path.resolve(cwd, m[2]));
    for (const d of dirs) {
      const f = git(['diff', '--name-only', 'origin/NEXOCHAT...HEAD'], d).split('\n').filter((x) => ARCH.test('/' + x) || ARCH.test(x));
      if (f.length) return 'lo que se empuja cambia ' + f.join(', ');
      const antes = git(['show', 'origin/NEXOCHAT:.claude/settings.json'], d), ahora = git(['show', 'HEAD:.claude/settings.json'], d), base = git(['merge-base', 'origin/NEXOCHAT', 'HEAD'], d).trim();
      if (/gancho_vigilante/.test(antes) && !/gancho_vigilante/.test(ahora) && /gancho_vigilante/.test(git(['show', base + ':.claude/settings.json'], d))) return 'lo que se empuja desconecta el candado del vigilante';
    }
  }
  return null;
}
function vivo() { try { return execFileSync('ps', ['-eo', 'args='], { encoding: 'utf8' }).split('\n').some((l) => /^(\/\S*\/)?bash\s+(\S*\/)?tests\/sim\/parado\.sh\s*$/.test(l)); } catch (e) { return true; } }
function manejar(e, q) {
  q = q || {};
  const cwd = e.cwd || process.cwd(), ses = q.sesion || process.env.CLAUDE_CODE_REMOTE_SESSION_ID || '', ti = e.tool_input || {}, n = e.tool_name || '';
  if (e.hook_event_name === 'Stop') {
    if (!String(ses).endsWith(COORD)) return null;
    const f = path.join(path.resolve(cwd, git(['rev-parse', '--git-common-dir'], cwd).trim() || '.git'), 'nexo_vigilante.json');
    let k = 0; try { k = JSON.parse(fs.readFileSync(f, 'utf8')).k || 0; } catch (x) { /* primera */ }
    const ok = (q.ahora || Date.now()) < PAUSA || (q.vivo !== undefined ? q.vivo : vivo()) || permiso(e.transcript_path, ses, Date.now());
    if (ok || k >= TOPE) { try { fs.rmSync(f, { force: true }); } catch (x) { /* nada */ } return null; } // el tope solo evita dar vueltas sin fin si el vigilante está roto
    try { fs.writeFileSync(f, JSON.stringify({ k: k + 1 })); } catch (x) { /* nada */ }
    return { decision: 'block', reason: 'CANDADO DEL VIGILANTE: está apagado y así no se cierra el turno. Enciéndelo en segundo plano, desde la raíz del repo: bash tests/sim/parado.sh' };
  }
  let no = null;
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(n)) { if (ARCH.test(String(ti.file_path || ''))) no = 'el vigilante no se edita'; }
  else if (n === 'Bash') no = bash(ti.command || '', cwd);
  else if (n === 'TaskStop') { if (esVigilante(e.transcript_path, ti.task_id || ti.shell_id)) no = 'el vigilante no se apaga'; }
  if (!no || permiso(e.transcript_path, ses, Date.now())) return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'CANDADO DEL VIGILANTE (dueño 24-12): ' + no + '. Solo el dueño lo abre, escribiéndolo él. No se rodea.' } };
}
module.exports = { manejar, bash, permiso, esVigilante };
if (require.main === module || !require.main) { // sin require.main = node -e, como lo llama .claude/settings.json (siempre la versión de NEXOCHAT)
  let s = ''; process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => {
    let r = null; try { r = manejar(JSON.parse(s || '{}')); } catch (e) { r = null; }
    if (r) process.stdout.write(JSON.stringify(r));
  });
}
