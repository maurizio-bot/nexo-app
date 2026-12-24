// CANDADO DEL VIGILANTE, 2.ª parte (dueño 24-12 14:03 MX: «agrega que nadie puede hacerlo, solo yo»). gancho_vigilante.js mira la orden; este mira
// POR DENTRO el programa que la orden va a ejecutar (un .sh, .py o .js, o el texto que se le mete por <<) y el que se escribe con Write/Edit.
// PORQUÉ: el candado anterior se quitó con un programa aparte. Lo abre solo el dueño, igual que el otro.
'use strict';
const fs = require('fs'), path = require('path');
const COORD = '011rdCWXNfNnmCzEfKCNEEkD', HORA = 3600e3;
const NOMBRE = /parado\.sh|gancho_vigilante|nexo_vigilante/;
const PROPIO = /(^|\/)tests\/sim\/(parado\.sh|gancho_vigilante(_prog)?(\.test)?\.js)$/;
const TOCA = /(^|[\s;&|(`'"])(rm|mv|cp|tee|truncate|ln|chmod|unlink|p?kill|killall)\s|\bsed\s+(-\S+\s+)*-\w*i|\bgit\b[^\n]*\b(rm|revert|push|restore|update-ref)\b|writeFile|appendFile|\.(write|write_text|unlink|rmSync|rename|remove|kill)\w*\(|open\([^)\n]*['"][wa]/;
const malo = (t) => NOMBRE.test(t) && TOCA.test(t);
function permiso(transcript, sesion, ahora) {
  if (!String(sesion || '').endsWith(COORD)) return false;
  let t = ''; try { t = fs.readFileSync(transcript, 'utf8'); } catch (e) { return false; }
  return t.split('\n').some((l) => {
    if (!/vigilante/i.test(l) || !/"human"/.test(l)) return false;
    try {
      const j = JSON.parse(l), c = j.message && j.message.content;
      if (j.type !== 'user' || !j.origin || j.origin.kind !== 'human' || j.isCompactSummary || ahora - Date.parse(j.timestamp) > HORA) return false;
      const s = typeof c === 'string' ? c : (c || []).filter((p) => p.type === 'text').map((p) => p.text).join(' ');
      return /vigilante/i.test(s) && /\b(quit|cambi|apag|modific|autoriz)/i.test(s) && !/\b(no|nunca|nadie|impid\w*)\b[^.]*\b(quit|cambi|apag|modific|autoriz|manipul)/i.test(s);
    } catch (e) { return false; }
  });
}
const INTERP = /(?:^|[\s;&|(])(?:bash|sh|zsh|source|\.|python3?|node|perl|ruby)\s+((?:-\S+\s+)*)(["']?)([^\s"';&|()<>]+)\2/g;
function revisa(cmd, cwd) {
  const texto = String(cmd);
  // lo que se le mete a un intérprete por <<
  for (const m of texto.matchAll(/([^\n]*)<<-?\s*(["']?)(\w+)\2[^\n]*\n([\s\S]*?)\n\3(?=\n|$)/g)) if (/\b(bash|sh|python3?|node|perl|ruby)\b[^|;&]*$/.test(m[1]) && malo(m[4])) return true;
  const fuera = texto.replace(/<<-?\s*(["']?)(\w+)\1([^\n]*)\n[\s\S]*?\n\2(?=\n|$)/g, ' $3');
  if (/\b(python3?|node|perl|ruby|bash|sh)\s+(-\S+\s+)*-(c|e)\s/.test(fuera) && malo(fuera)) return true;
  const dirs = [cwd]; for (const m of fuera.matchAll(/\bcd\s+(["']?)([^\s"';&|]+)\1/g)) dirs.push(path.resolve(cwd, m[2]));
  const fs2 = [...fuera.matchAll(INTERP)].map((m) => m[3]).concat([...fuera.matchAll(/(?:^|[\s;&|(])((?:\.{0,2}\/)[^\s"';&|()<>]+)/g)].map((m) => m[1]).filter((f) => /\.(sh|py|m?js|cjs|pl|rb)$/.test(f)));
  for (const f of fs2) for (const d of dirs) {
    const p = path.resolve(d, f); if (PROPIO.test(p)) continue;
    try { const st = fs.statSync(p); if (st.isFile() && st.size < 2e6 && malo(fs.readFileSync(p, 'utf8'))) return true; } catch (e) { /* no existe ahí */ }
  }
  return false;
}
function manejar(e, q) {
  const n = e.tool_name || '', ti = e.tool_input || {}, ses = (q && q.sesion) || process.env.CLAUDE_CODE_REMOTE_SESSION_ID || '';
  let no = false;
  if (n === 'Bash') no = revisa(ti.command || '', e.cwd || process.cwd());
  else if (/^(Edit|Write|MultiEdit)$/.test(n)) { const f = String(ti.file_path || ''); no = PROPIO.test(f) || (/\.(sh|py|m?js|cjs|pl|rb)$/.test(f) && malo(String(ti.content || ti.new_string || ''))); }
  if (!no || permiso(e.transcript_path, ses, Date.now())) return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'CANDADO DEL VIGILANTE (dueño 24-12: «nadie, solo yo»): ese programa toca el vigilante de paros o su candado. Solo el dueño lo abre, escribiéndolo él. No se rodea.' } };
}
module.exports = { manejar, revisa, malo };
if (require.main === module || !require.main) { // sin require.main = node -e, como lo llama .claude/settings.json (siempre la versión de NEXOCHAT)
  let s = ''; process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => {
    let r = null; try { r = manejar(JSON.parse(s || '{}')); } catch (e) { r = null; }
    if (r) process.stdout.write(JSON.stringify(r));
  });
}
