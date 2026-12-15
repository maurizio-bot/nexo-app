// 08-12 (docs/REVISION.md, bloqueo B5): los archivos que SON los bloqueos. Tocarlos (Edit/Write o un comando que escribe en ellos)
// pide permiso al dueño en pantalla (permissionDecision "ask"): ninguna sesión los puede aflojar por su cuenta. Los sellos no se
// escriben a mano nunca (los escriben prepush.js y zona.js al salir en verde).
'use strict';
const GUARDADOS = [
  '.claude/settings.json',
  'tests/sim/gancho_bash.js', 'tests/sim/gancho_edit.js', 'tests/sim/gancho_stop.js', 'tests/sim/guardas.js',
  'tests/sim/huella.js', 'tests/sim/zona.js', 'tests/sim/prepush.js', 'tests/sim/subir.js', 'tests/sim/ci_aviso.js',
  'tests/sim/candado.js', 'tests/sim/sello_ci.js', 'tests/sim/gancho_sesiones.js', 'tests/sim/novedades_nuevas.js', 'tests/sim/docs_al_dia.js',
  'tests/sim/gancho_silencio.js', 'tests/sim/freno_ctx.js', 'tests/sim/reglas_v3.js', 'tests/sim/inicio_revision.js', 'tests/sim/reanudar.js', 'tests/sim/espera.js',
  'tests/sim/gancho_revisora.js', 'tests/sim/revisora_vuelta.js',
  'docs/REVISION.md', '.github/workflows/build-apk.yml',
];
const SELLOS = /(^|\/)tests\/sim\/builds\/(prepush_sello|zona_sello|subida|ci_aviso)\.json$/;
const norm = (f) => String(f || '').replace(/\\/g, '/');
// ¿Es un archivo guardado? (vale para el repo y cualquier worktree: se compara el final de la ruta)
const esGuardado = (f) => { const n = norm(f); return GUARDADOS.some((g) => n === g || n.endsWith('/' + g)); };
const esSello = (f) => SELLOS.test(norm(f));
const nombres = GUARDADOS.map((g) => g.split('/').pop()).concat(['prepush_sello', 'zona_sello', 'subida.json', 'ci_aviso.json']);
// H0 (09-12): en los modos que aprueban solos («auto», «bypassPermissions», «dontAsk») el «ask» de B5 no llega al dueño: se aprobaba
// sin que él lo viera (el modo automático lo daba por bueno). Ahí se NIEGA y se le pide al dueño pasar la sesión al modo que pregunta
// («Default») para aprobarlo en pantalla. En «default», «plan», «acceptEdits» o sin modo conocido, se sigue preguntando.
const MODOS_SIN_PREGUNTA = ['auto', 'bypassPermissions', 'dontAsk'];
function segunModo(r, modo) {
  if (!r || !r.pedir || MODOS_SIN_PREGUNTA.indexOf(modo) < 0) return r;
  return { no: r.pedir + ' En el modo «' + modo + '» ese permiso se aprobaría solo, sin que el dueño lo vea (H0): pídele que cambie la sesión al modo que pregunta («Default») y repítelo.' };
}
module.exports = { GUARDADOS, esGuardado, esSello, nombres, MODOS_SIN_PREGUNTA, segunModo };
