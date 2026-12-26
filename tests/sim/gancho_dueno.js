// DOS CANDADOS DEL DUEÑO (26-12, 15:46 MX):
//  1) «no vas a poder ni tú ni nadie agregar reglas sin mi permiso»: nadie agrega, cambia ni quita reglas ni candados. Protege SOLO los archivos de
//     ARCH y las líneas «REGLA» nuevas de las colas y el traspaso; lo demás no lo mira (el del 24-12 frenaba órdenes normales y lo mandó quitar).
//  2) «no pueden brincarse las reglas»: niega lo que las reglas prohíben y se puede ver en la orden, y coordinación no cierra el turno con una
//     revisión verde sin publicar, ni con más de 30 min desde la última APK sin nada en revisión (se lo recuerda una vez cada 15 min).
// Lo abre solo el dueño: un mensaje suyo de la última hora que hable de la regla o el candado y diga agregar, poner, cambiar, quitar o autorizar.
'use strict';
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const COORD = '011rdCWXNfNnmCzEfKCNEEkD', HORA = 3600e3;
const ARCH = /(^|\/)(CLAUDE\.md|docs\/PROMPT_EJECUTOR\.md|\.claude\/(settings(\.local)?\.json|skills\/.+)|tests\/sim\/(gancho_\w+(\.test)?\.js|sello_ci\.js|relanzar\.js|solo_rojo\.js))$/;
const COLAS = ['docs/TRASPASO.md', 'docs/COLA_S.md', 'docs/COLA_F.md', 'docs/CUENTA_PENDIENTES.md', 'docs/TANDAS.md'];
const run = (c, a, cwd, t) => { try { return execFileSync(c, a, { cwd, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: t || 8000, maxBuffer: 1 << 26 }); } catch (e) { return ''; } };
const git = (a, cwd) => run('git', a, cwd);

function dicePermiso(s) {
  const V = '\\b(agre[gu]|pon(er|gan|ga|lo|la)?\\b|cambi|quit|modific|autoriz)';
  return /\b(regla|candado)/i.test(s) && new RegExp(V, 'i').test(s) && !new RegExp('\\b(no|ni|nunca|nadie|sin)\\b[^.]*' + V, 'i').test(s);
}
function permiso(transcript, sesion, ahora) {
  if (!String(sesion || '').endsWith(COORD)) return false;
  let ls = []; try { ls = fs.readFileSync(transcript, 'utf8').split('\n'); } catch (e) { return false; }
  return ls.some((l) => {
    if (!/"human"/.test(l) || !/regla|candado/i.test(l)) return false;
    try {
      const j = JSON.parse(l), c = j.message && j.message.content;
      if (j.type !== 'user' || !j.origin || j.origin.kind !== 'human' || j.isCompactSummary || ahora - Date.parse(j.timestamp) > HORA) return false;
      return dicePermiso(typeof c === 'string' ? c : (c || []).filter((p) => p.type === 'text').map((p) => p.text).join(' '));
    } catch (e) { return false; }
  });
}
// las frases «REGLA…» de un texto, sin adornos: mover o acortar una que ya estaba no cuenta como nueva
const reglas = (t) => new Set([...String(t || '').matchAll(/REGLA[^·|\n]{0,400}/g)].map((m) => m[0].replace(/[*_`\s]+/g, ' ').trim().slice(0, 70)));
function nuevas(antes, ahora) { const a = reglas(antes); return [...reglas(ahora)].filter((r) => !a.has(r)); }

const TOCA = /(^|\s)(rm|mv|cp|tee|truncate|ln|unlink)\s|\bsed\s+(-\S+\s+)*-\w*i|\bgit\s+(checkout|restore)\b[^\n]*--\s/;
const nombra = (s) => String(s).split(/[\s"'=()]+/).some((w) => ARCH.test(w));
function bash(cmd, cwd) {
  const fuera = String(cmd).replace(/<<-?\s*(["']?)(\w+)\1([^\n]*)\n[\s\S]*?\n\2(?=\n|$)/g, ' $3'); // el texto metido por << no es la orden
  let d = cwd;
  for (const s of fuera.split(/\n|;|&&|\|\||\|/).map((x) => x.trim())) {
    const cd = /^\(?\s*cd\s+(["']?)([^\s"']+)\1$/.exec(s); if (cd) { d = path.resolve(d, cd[2]); continue; }
    if ((TOCA.test(s) && nombra(s)) || [...s.matchAll(/>{1,2}\|?\s*(["']?)([^\s"'&]+)\1/g)].some((m) => ARCH.test(m[2]))) return [1, 'las reglas y los candados no se tocan'];
    if (/^(\w+=\S*\s+)*npm\s+run(-script)?\s+build:web\b/.test(s)) return [2, '«npm run build:web» borra dist/'];
    if (/^(\w+=\S*\s+)*git\b.*\b(push|tag|branch|update-ref)\b.*base-estable-(2882|2823)/.test(s)) return [2, 'base-estable no se toca'];
    if (/^(\w+=\S*\s+)*git\b.*\s--no-verify\b/.test(s)) return [2, '«--no-verify» se brinca las comprobaciones'];
    if (/^(\w+=\S*\s+)*git\b.*\bcommit\b.*--amend\b/.test(s) && git(['branch', '-r', '--contains', 'HEAD'], d).trim()) return [2, '«--amend» sobre algo ya subido: el arreglo va en un commit nuevo'];
    if (/\bgit\b.*\bpush\b|subir\.js\s+(revisar|publicar)/.test(s)) {
      const g = /\s-C\s+(["']?)([^\s"']+)\1/.exec(s), dd = g ? path.resolve(d, g[2]) : d;
      const f = git(['diff', '--name-only', 'origin/NEXOCHAT...HEAD'], dd).split('\n').filter((x) => ARCH.test(x));
      if (f.length) return [1, 'lo que se empuja cambia ' + f.slice(0, 4).join(', ')];
      const b = git(['merge-base', 'origin/NEXOCHAT', 'HEAD'], dd).trim();
      for (const c of b ? git(['diff', '--name-only', b, 'HEAD', '--'].concat(COLAS), dd).split('\n').filter(Boolean) : []) {
        const n = nuevas(COLAS.map((x) => git(['show', b + ':' + x], dd)).join('\n'), git(['show', 'HEAD:' + c], dd));
        if (n.length) return [1, c + ' trae una regla nueva («' + n[0] + '»)'];
      }
    }
  }
  return null;
}
// ¿Hay algo terminado esperando? e = { apk: ms de la última APK, revs: [{ status, conclusion, sha, at }], pub: shas ya en NEXOCHAT, zona, ahora, avisado }
function espera(e) {
  const verde = e.revs.find((r) => r.status === 'completed' && r.conclusion === 'success' && r.at > e.apk);
  const corre = e.revs.some((r) => r.status !== 'completed') || e.zona;
  if (verde && !corre) return 'la revisión ' + verde.sha.slice(0, 7) + ' está en verde y sin publicar: publícala ya';
  if (!corre && e.ahora - e.apk > 30 * 60e3 && e.ahora - e.avisado > 15 * 60e3) return 'pasaron ' + Math.round((e.ahora - e.apk) / 60e3) + ' min desde la última APK y no hay nada en revisión: manda a revisión lo que esté terminado, sin esperar a lo demás';
  return null;
}
function mira(cwd, ahora) {
  const R = 'repos/maurizio-bot/nexo-app/', j = (p) => { try { return JSON.parse(run('gh', ['api', p], cwd, 7000)); } catch (e) { return null; } };
  const rel = j(R + 'releases?per_page=1'), w = j(R + 'actions/runs?per_page=20'); if (!rel || !rel[0] || !w) return null; // sin red no se inventa
  const nex = w.workflow_runs.some((r) => r.head_branch === 'NEXOCHAT' && r.status !== 'completed');
  const zona = nex || run('ps', ['-eo', 'args='], cwd).split('\n').some((l) => /^(\/\S*\/)?node\s+(\S*\/)?tests\/sim\/zona\.js/.test(l));
  return { apk: Date.parse(rel[0].published_at), revs: w.workflow_runs.filter((r) => /^rev\//.test(r.head_branch || '')).map((r) => ({ status: r.status, conclusion: r.conclusion, sha: r.head_sha, at: Date.parse(r.created_at) })), zona, ahora };
}
function manejar(e, q) {
  q = q || {};
  const cwd = e.cwd || process.cwd(), ses = q.sesion || process.env.CLAUDE_CODE_REMOTE_SESSION_ID || '', ti = e.tool_input || {}, n = e.tool_name || '', ahora = q.ahora || Date.now();
  if (e.hook_event_name === 'Stop') {
    if (!String(ses).endsWith(COORD)) return null;
    const f = path.join(path.resolve(cwd, git(['rev-parse', '--git-common-dir'], cwd).trim() || '.git'), 'nexo_espera.json');
    let k = {}; try { k = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (x) { /* primera */ }
    const h = q.hechos || mira(cwd, ahora); if (!h) return null;
    const no = espera(Object.assign({ avisado: k.at || 0 }, h)); if (!no || (k.no === no && ahora - (k.at || 0) < 5 * 60e3)) return null; // no da vueltas con lo mismo
    try { fs.writeFileSync(f, JSON.stringify({ at: ahora, no })); } catch (x) { /* nada */ }
    return { decision: 'block', reason: 'CANDADO DEL DUEÑO (26-12): ' + no + '. (No escribas al dueño por esto.)' };
  }
  let no = null;
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(n)) { if (ARCH.test(String(ti.file_path || '').replace(/^.*?(?=(CLAUDE\.md|docs\/|\.claude\/|tests\/sim\/))/, ''))) no = [1, 'las reglas y los candados no se tocan']; }
  else if (n === 'Bash') no = bash(ti.command || '', cwd);
  if (!no || (no[0] === 1 && permiso(e.transcript_path, ses, ahora))) return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'CANDADO DEL DUEÑO (26-12): ' + no[1] + '. ' + (no[0] === 1 ? 'Solo con su permiso, escrito por él. ' : '') + 'No se rodea.' } };
}
module.exports = { manejar, bash, permiso, dicePermiso, nuevas, espera, ARCH };
// Lo llaman gancho_push.js (cada orden) y gancho_parado.js (al cerrar el turno)
if (require.main === module) {
  let s = ''; process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => {
    let r = null; try { r = manejar(JSON.parse(s || '{}')); } catch (e) { r = null; }
    if (r) process.stdout.write(JSON.stringify(r));
  });
}
