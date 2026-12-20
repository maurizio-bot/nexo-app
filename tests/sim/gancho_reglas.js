// Gancho PreToolUse (matchers Bash y mcp__claude-code-remote__send_later), revisora 20-12: reglas que eran texto y se saltaban.
//  · «Nada espera en bucle» (CLAUDE.md FOCO 3, 13 c, 19 c, 21 · 2; skill subir): niega `sleep` > 5 s, bucles while/until con sleep,
//    `gh run watch` y `node tests/sim/espera.js` (la zona va en segundo plano y su aviso despierta; el CI, con send_later ≥ 15 min).
//  · send_later de menos de 15 min (FOCO 3 / 12 e; el vigilante de la revisora va a ≥ 20, FOCO 18 c, que no se distingue aquí).
//  · `npm run build:web` (borra dist/) y mover o borrar las etiquetas base-estable-* («Probar y subir»).
// subir.js y sus reintentos usan sleep por child_process: no pasan por aquí. Prueba: tests/sim/gancho_reglas.test.js.
'use strict';
const MIN_SEND_LATER = 15;
const segs = (c) => String(c || '').split(/\n|;|&&|\|\||\||&/).map((s) => s.trim()).filter(Boolean);
const CMD = (re) => new RegExp('^(?:\\(\\s*)?(?:(?:do|then|else|time|nohup)\\s+)*(?:[A-Za-z_]\\w*=\\S*\\s+)*' + re);

function segundos(arg) {
  const m = String(arg || '').match(/^(\d+(?:\.\d+)?)([smhd]?)$/); if (!m) return Infinity;
  return Number(m[1]) * ({ '': 1, s: 1, m: 60, h: 3600, d: 86400 })[m[2]];
}
function bash(cmd) {
  const ss = segs(cmd);
  for (const s of ss) {
    const sl = s.match(CMD('sleep\\s+(\\S+)'));
    if (sl && segundos(sl[1]) > 5) return 'sleep ' + sl[1] + ': nada espera en bucle (zona en segundo plano, su aviso despierta; CI con send_later ≥ 15 min)';
    if (CMD('gh\\s+run\\s+watch\\b').test(s)) return '`gh run watch` es un sondeo: send_later ≥ 15 min para el CI';
    if (CMD('node\\s+\\S*tests/sim/espera\\.js\\b').test(s)) return 'espera.js: nada espera en bucle (skill subir); zona en segundo plano, CI con send_later ≥ 15 min';
    if (CMD('npm\\s+run\\s+build:web\\b').test(s)) return '`npm run build:web` borra dist/ («Probar y subir»)';
    if (CMD('git\\s+tag\\b').test(s) && /\s(-d|--delete|-f|--force)\b/.test(s) && /base-estable-/.test(s)) return 'las etiquetas base-estable-* no se tocan («Probar y subir»)';
    if (CMD('git\\s+push\\b').test(s) && /(\s:|--delete\b|-d\s|--force\b|-f\b|\+)[^\n]*base-estable-|refs\/tags\/base-estable-[^\n]*--force/.test(s)) return 'las etiquetas base-estable-* no se tocan («Probar y subir»)';
  }
  if (ss.some((s) => CMD('(while|until)\\b').test(s)) && ss.some((s) => CMD('sleep\\s+\\S+').test(s))) return 'bucle de espera (while/until + sleep): nada espera en bucle';
  return null;
}
// «at»: RFC3339 o «YYYY-MM-DDTHH:MM:SS[Zona/IANA]» (hora local de esa zona)
function instante(at) {
  const z = String(at).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?\[([^\]]+)\]$/);
  if (!z) return Date.parse(at);
  const t = Date.UTC(+z[1], z[2] - 1, +z[3], +z[4], +z[5], +(z[6] || 0));
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: z[7], hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(t).map((x) => [x.type, x.value]));
    const comoUtc = Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    return t - (comoUtc - t);
  } catch (e) { return NaN; }
}
function sendLater(i, ahora) {
  i = i || {};
  const min = i.delay_minutes !== undefined ? Number(i.delay_minutes) : (instante(i.at) - (ahora || Date.now())) / 60000;
  if (!(min >= MIN_SEND_LATER)) return 'send_later de ' + (isFinite(min) ? Math.round(min) : '?') + ' min: mínimo ' + MIN_SEND_LATER + ' (solo para el CI; la zona avisa sola; vigilante ≥ 20)';
  return null;
}
function manejar(e, ahora) {
  if (!e) return null;
  const ti = e.tool_input || {};
  const no = e.tool_name === 'Bash' ? bash(ti.command) : /send_later$/.test(e.tool_name || '') ? sendLater(ti, ahora) : null;
  return no ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'CANDADO (docs/CANDADOS.md): ' + no } } : null;
}
module.exports = { manejar, bash, sendLater, instante };
if (require.main === module) {
  let s = '';
  process.stdin.on('data', (d) => { s += d; });
  process.stdin.on('end', () => {
    let r = null;
    try { r = manejar(JSON.parse(s)); } catch (e) { /* entrada rara: no estorba */ }
    if (r) process.stdout.write(JSON.stringify(r));
    process.exit(0);
  });
}
