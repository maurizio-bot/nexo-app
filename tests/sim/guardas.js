// 08-12 (docs/REVISION.md, bloqueo B5): los archivos que SON los bloqueos. Tocarlos (Edit/Write o un comando que escribe en ellos)
// pide permiso al dueño en pantalla (permissionDecision "ask"): ninguna sesión los puede aflojar por su cuenta. Los sellos no se
// escriben a mano nunca (los escriben prepush.js y zona.js al salir en verde).
'use strict';
const GUARDADOS = [
  '.claude/settings.json',
  'tests/sim/gancho_bash.js', 'tests/sim/gancho_edit.js', 'tests/sim/gancho_stop.js', 'tests/sim/guardas.js',
  'tests/sim/huella.js', 'tests/sim/zona.js', 'tests/sim/prepush.js', 'tests/sim/subir.js', 'tests/sim/ci_aviso.js',
  'tests/sim/candado.js', 'tests/sim/sello_ci.js',
  'docs/REVISION.md', '.github/workflows/build-apk.yml',
];
const SELLOS = /(^|\/)tests\/sim\/builds\/(prepush_sello|zona_sello|subida|ci_aviso)\.json$/;
const norm = (f) => String(f || '').replace(/\\/g, '/');
// ¿Es un archivo guardado? (vale para el repo y cualquier worktree: se compara el final de la ruta)
const esGuardado = (f) => { const n = norm(f); return GUARDADOS.some((g) => n === g || n.endsWith('/' + g)); };
const esSello = (f) => SELLOS.test(norm(f));
const nombres = GUARDADOS.map((g) => g.split('/').pop()).concat(['prepush_sello', 'zona_sello', 'subida.json', 'ci_aviso.json']);
module.exports = { GUARDADOS, esGuardado, esSello, nombres };
