// Gancho PreToolUse de Edit/Write/MultiEdit/NotebookEdit (.claude/settings.json), docs/REVISION.md bloqueo B5 (dueño 08-12: «reglas
// inquebrantables… bloqueos reales»): tocar los archivos de los bloqueos (tests/sim/guardas.js) PIDE PERMISO al dueño en pantalla;
// escribir un sello a mano se NIEGA siempre (los sellos los escriben prepush.js y zona.js al salir en verde).
// H0 (09-12): en modo automático lo que pediría permiso se NIEGA (guardas.segunModo): ahí el «ask» se aprobaba solo.
// Prueba: node tests/sim/ganchos.test.js
'use strict';
const G = require('./guardas');
function decidir(ruta) {
  if (!ruta) return null;
  if (G.esSello(ruta)) return { no: 'Escribir un sello a mano está negado (B5): lo escribe la revisión al salir en verde (zona.js / prepush.js).' };
  if (G.esGuardado(ruta)) return { pedir: 'Cambiar ' + ruta + ' (archivo de los bloqueos de docs/REVISION.md): solo con permiso del dueño (B5).' };
  return null;
}
module.exports = { decidir };
if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (d) => { raw += d; });
  process.stdin.on('end', () => {
    let r = null;
    try { const j = JSON.parse(raw || '{}'); const ti = j.tool_input || {}; r = G.segunModo(decidir(ti.file_path || ti.notebook_path || ti.path || ''), j.permission_mode); } catch (e) { r = null; }
    if (r && r.no) { process.stderr.write('✗ ' + r.no + '\n'); process.exit(2); }
    if (r && r.pedir) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: r.pedir } }));
    process.exit(0);
  });
}
