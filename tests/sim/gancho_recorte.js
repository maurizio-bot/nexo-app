// Gancho PreToolUse (matcher Bash), regla 21 (dueño 20-12 22:16 UTC): recorta a 100 líneas la salida de zona.js, gradle y logs de CI
// (ci_fallos) cuando el comando NO trae ya tubo ni redirección en esa parte. Conserva el código de salida (pipefail).
// Entrada: JSON de hook por stdin. Salida: JSON updatedInput o nada (exit 0).
'use strict';
const PATRON = /(zona\.js|gradlew|\bgradle\b|ci_fallos|gh run view[^\n]*--log|gh api[^\n]*\/logs)/;
function recortar(cmd) {
  if (typeof cmd !== 'string' || !PATRON.test(cmd)) return null;
  if (/^\s*set -o pipefail; \( /.test(cmd)) return null; // ya envuelto
  // el comando propio ya recorta o redirige si tras la parte que coincide hay '|' o '>'
  const i = cmd.search(PATRON);
  const resto = cmd.slice(i);
  if (/[|>]/.test(resto.replace(/\|\||&&|2>&1|>&2/g, ''))) return null;
  return 'set -o pipefail; ( ' + cmd + ' ) 2>&1 | tail -n 100';
}
function manejar(entrada) {
  const ti = (entrada && entrada.tool_input) || {};
  if ((entrada && entrada.tool_name) && entrada.tool_name !== 'Bash') return null;
  const nuevo = recortar(ti.command);
  if (!nuevo) return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', updatedInput: Object.assign({}, ti, { command: nuevo }) } };
}
module.exports = { recortar, manejar };
if (require.main === module) {
  let s = '';
  process.stdin.on('data', (d) => { s += d; });
  process.stdin.on('end', () => {
    try { const r = manejar(JSON.parse(s)); if (r) process.stdout.write(JSON.stringify(r)); } catch (e) { /* sin salida: no estorba */ }
    process.exit(0);
  });
}
