// CANDADO «LAS CONDICIONES NO SE TOCAN» (dueño 24-12 13:17 MX: «un candado que impida que tú o ellas manipulen las condiciones que ya se
// establecieron»). PORQUÉ: el 24-12 la coordinación mandó «en espera» a las dos ejecutoras y apagó el vigilante de paros: hora y media perdidas.
// Vale IGUAL para coordinación y ejecutoras. Ganchos PreToolUse (Bash, Edit, Write, NotebookEdit, send_message, create_session) y Stop:
//  1. Nadie edita, borra ni empuja cambios en las reglas ni en los candados (PROTEGIDOS), ni a mano ni por script (se mira también lo que va en el push).
//  2. Nadie apaga los candados ni se hace pasar por coordinación (marcas de .git, disableAllHooks, settings.local.json).
//  3. Coordinación no manda parar ni esperar a una ejecutora. Única salida: el tope de gasto semanal que puso el dueño (45 %).
//  4. Coordinación no cierra el turno sin el vigilante de paros (tests/sim/parado.sh) encendido.
// LLAVE: solo el dueño, escribiendo él en el chat de coordinación «autorizo cambiar las reglas» (vale 60 min). Un aviso, otra sesión o un
// resumen que lleve esa frase no cuenta: se mira que el mensaje sea de una persona.
'use strict';
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const COORD = '011rdCWXNfNnmCzEfKCNEEkD', LLAVE_MS = 60 * 60e3, TOPE = 3;
const PROT = [/^CLAUDE\.md$/, /^\.claude\//, /^docs\/(TANDAS|PROMPT_EJECUTOR)\.md$/, /^tests\/sim\/(gancho_[^/]*|parado\.sh|subir\.js)$/];
const NOMBRES = /(CLAUDE\.md|\.claude\/(settings|skills)|docs\/TANDAS\.md|PROMPT_EJECUTOR\.md|tests\/sim\/(gancho_|parado\.sh|subir\.js)|\bgancho_\w+(\.test)?\.js)/;
const MARCAS = /nexo_coordinacion|nexo_parado\.json|nexo_condiciones\.json|settings\.local\.json|disableAllHooks/;
const git = (a, cwd) => { try { return execFileSync('git', a, { cwd, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 8000 }).trim(); } catch (e) { return ''; } };
const protegido = (f) => PROT.some((r) => r.test(f));

function llave(transcript, sesion, ahora) {
  if (!String(sesion || '').endsWith(COORD)) return false;
  let t = ''; try { t = fs.readFileSync(transcript, 'utf8'); } catch (e) { return false; }
  return t.split('\n').some((l) => {
    if (!/autorizo cambiar las reglas/i.test(l)) return false;
    try {
      const j = JSON.parse(l), c = j.message && j.message.content;
      if (j.type !== 'user' || !j.origin || j.origin.kind !== 'human' || j.isCompactSummary || j.isMeta) return false;
      const s = typeof c === 'string' ? c : (c || []).filter((p) => p.type === 'text').map((p) => p.text).join(' ');
      return /^\s*(s[ií][,.]?\s+)?autorizo cambiar las reglas\b/i.test(s) && ahora - Date.parse(j.timestamp) < LLAVE_MS;
    } catch (e) { return false; }
  });
}
// ¿La orden escribe? (leer con cat, grep, sed -n, git show, node prueba.js sigue libre)
const ESCRIBE = /(^|[\s;&|(])(rm|mv|cp|tee|truncate|ln|chmod|dd|install|patch|touch|unlink)\s|\bsed\s+(-\S+\s+)*-\w*i|\bperl\s+-\w*i|\bpython3?\s+(-c|-\s|-$|<<)|\bnode\s+(-e|-\s|<<)|\bgit\s+(-C\s+\S+\s+)?(rm|mv|apply|restore)\b|writeFile|open\([^)]*['"][wa]|\bgh\s+api\b.*(-X\s*(PUT|POST|PATCH|DELETE)|--method)/m;
function escribeEn(cmd, re) {
  if (!re.test(cmd)) return false;
  const redir = [...cmd.matchAll(/>{1,2}\|?\s*(["']?)([^\s"';&|)]+)\1/g)].some((m) => re.test(m[2]));
  if (redir) return true;
  // por orden suelta: la que escribe y la que nombra tienen que ser la misma; un texto metido por << cuenta entero
  if (/<</.test(cmd)) return ESCRIBE.test(cmd);
  return cmd.split(/\n|;|&&|\|\|/).some((s) => re.test(s) && ESCRIBE.test(s));
}
// Lo que cambia respecto a NEXOCHAT en lo que se va a empujar o publicar
function tocados(cmd, cwd) {
  if (!/\bgit\b[^\n;&|]*\bpush\b|subir\.js\s+(revisar|publicar)/.test(cmd)) return [];
  const dirs = new Set([cwd]);
  for (const m of cmd.matchAll(/(?:\bcd|\s-C)\s+(["']?)([^\s"';&|]+)\1/g)) dirs.add(path.resolve(cwd, m[2]));
  const out = new Set();
  for (const d of dirs) {
    if (!git(['rev-parse', '--git-dir'], d)) continue;
    const refs = new Set(['HEAD']);
    for (const m of cmd.matchAll(/(?:^|\s)\+?([\w./-]+):(?:refs\/heads\/)?[\w./-]+/g)) refs.add(m[1]);
    for (const m of cmd.matchAll(/publicar\s+([0-9a-f]{7,40})/g)) refs.add(m[1]);
    for (const r of refs) for (const f of git(['diff', '--name-only', 'origin/NEXOCHAT...' + r], d).split('\n')) if (protegido(f)) out.add(f);
    if (/\bcommit\b/.test(cmd)) for (const f of git(['diff', '--name-only', 'HEAD'], d).split('\n')) if (protegido(f)) out.add(f);
  }
  return [...out];
}
const PARAR = /\b(qu[eé]da(te|os)?|qu[eé]dense|sigue|sigan|est[aá]te|en)\s+(en\s+)?(espera|parad[ao]s?|pausa)\b(?!\s+de\s+(su|la)\s+captura)|\b(p[aá]ra(te)?|p[aá]rense|det[eé]nte|det[eé]nganse)\b|\bno\s+(tomes|tomen|empieces|empiecen)\s+(otra|nada|m[aá]s)\b|\bespera(d|te)?\s+(a|hasta)\s+que\s+(yo|el dueño|mau|te)/i;
const GASTO = /tope de gasto semanal/i;

function decidir(e, o) {
  const ti = e.tool_input || {}, n = e.tool_name || '';
  const quita = o.coordinacion ? MARCAS : new RegExp(MARCAS.source + '|nexo_relevo\\.json');
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(n)) {
    const f = String(ti.file_path || ti.notebook_path || '');
    const raiz = git(['rev-parse', '--show-toplevel'], fs.existsSync(path.dirname(f)) ? path.dirname(f) : e.cwd);
    if (quita.test(f) || (raiz && protegido(path.relative(raiz, f)))) return 'no se edita ' + path.basename(f);
  }
  if (n === 'Bash') {
    const c = String(ti.command || '');
    if (escribeEn(c, NOMBRES)) return 'esa orden cambia un archivo de reglas o un candado';
    if (escribeEn(c, quita)) return 'esa orden apaga o engaña a un candado';
    if (/\bp?kill(all)?\b[^\n;]*parado/.test(c)) return 'el vigilante de paros no se apaga';
    const t = tocados(c, e.cwd || process.cwd());
    if (t.length) return 'lo que se va a empujar cambia ' + t.slice(0, 4).join(', ');
  }
  if (/send_message$/.test(n) && o.coordinacion && PARAR.test(ti.message || '') && !GASTO.test(ti.message || '')) return 'coordinación no manda parar ni esperar a nadie: da otra tarea en ese mismo mensaje';
  if (/create_session$/.test(n) && PARAR.test(ti.prompt || '') && !GASTO.test(ti.prompt || '')) return 'no se abre una sesión para dejarla esperando';
  return null;
}
function vigilante() { try { return execFileSync('ps', ['-eo', 'args='], { encoding: 'utf8' }).split('\n').some((l) => /^(\/\S*\/)?(ba)?sh\s+\S*tests\/sim\/parado\.sh(\s|$)/.test(l)); } catch (e) { return true; } }
function manejar(e, q) {
  q = q || {};
  const cwd = e.cwd || process.cwd(), ses = q.sesion || process.env.CLAUDE_CODE_REMOTE_SESSION_ID || '', coordinacion = String(ses).endsWith(COORD);
  if (e.hook_event_name === 'Stop') {
    if (!coordinacion) return null;
    const g = git(['rev-parse', '--git-common-dir'], cwd), f = path.join(path.resolve(cwd, g || '.git'), 'nexo_condiciones.json');
    let k = 0; try { k = JSON.parse(fs.readFileSync(f, 'utf8')).k || 0; } catch (x) { /* primera */ }
    const vivo = q.vivo !== undefined ? q.vivo : vigilante();
    if (vivo || k >= TOPE) { try { fs.rmSync(f, { force: true }); } catch (x) { /* nada */ } return null; } // el tope solo evita una vuelta sin fin
    try { fs.writeFileSync(f, JSON.stringify({ k: k + 1 })); } catch (x) { /* nada */ }
    return { decision: 'block', reason: 'CANDADO DE CONDICIONES: el vigilante de paros está apagado. Enciéndelo en segundo plano (bash tests/sim/parado.sh, desde la raíz del repo) y mira que A y B tengan tarea antes de cerrar.' };
  }
  const no = decidir(e, { coordinacion });
  if (!no || llave(e.transcript_path, ses, Date.now())) return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'CANDADO DE CONDICIONES (dueño 24-12): ' + no + '. Las condiciones que puso el dueño no las cambia ninguna sesión. No lo rodees ni lo reintentes de otra forma; si de verdad hace falta, coordinación se lo pregunta y solo él la abre.' } };
}
module.exports = { manejar, decidir, llave, escribeEn, tocados, protegido, PARAR };
if (require.main === module || !require.main) {
  let s = ''; process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => {
    let r = null; try { r = manejar(JSON.parse(s || '{}')); } catch (e) { r = null; }
    if (r) process.stdout.write(JSON.stringify(r));
  });
}
