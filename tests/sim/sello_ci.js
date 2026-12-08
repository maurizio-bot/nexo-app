// B8 (dueño 08-12: «si realmente limitan los errores, aplícalas»): el CI comprueba AL EMPEZAR que lo que va a compilar es exactamente lo
// que pasó la revisión completa en verde. subir.js deja la huella revisada en un commit «Sello-revision: <huella>»; aquí se recalcula
// la huella del árbol y se busca entre los últimos commits (los de solo documentos encima no la cambian). Si no está: «subido sin
// revisión» y el CI para en ~1 min en vez de compilar y probar ~30 min para dar un rojo que la revisión habría dado antes.
// PORQUÉ: los bloqueos de Claude Code (B2/B3) solo valen en sesiones con los ganchos; esto vale para CUALQUIER push a NEXOCHAT.
// Uso (CI, tras el checkout con historia corta): node tests/sim/sello_ci.js [n_commits=40]
'use strict';
const { execSync } = require('child_process');
const HU = require('./huella');
// → { ok, huella, sellos }
function revisar(root, n) {
  const h = HU.huella(root);
  const msgs = execSync('git log -n ' + n + ' --format=%B%x1e', { cwd: root, encoding: 'utf8' });
  const sellos = [...msgs.matchAll(/^Sello-revision:\s*([0-9a-f]{40})\s*$/gm)].map((m) => m[1]);
  return { ok: sellos.includes(h), huella: h, sellos };
}
module.exports = { revisar };
if (require.main === module) {
  const n = Number(process.argv[2]) || 40, r = revisar(HU.ROOT, n);
  if (r.ok) { console.log('✓ SELLO: este árbol pasó la revisión completa en verde (' + r.huella.slice(0, 10) + ')'); process.exit(0); }
  console.log('✗ SUBIDO SIN REVISIÓN (B8, docs/REVISION.md): la huella de este árbol (' + r.huella.slice(0, 10) + ') no está en ningún «Sello-revision» de los últimos ' + n +
    ' commits' + (r.sellos.length ? ' (el último sellado: ' + r.sellos[0].slice(0, 10) + ')' : '') + '. Subir solo con `node tests/sim/subir.js` tras `node tests/sim/prepush.js` completo en verde.');
  process.exit(1);
}
