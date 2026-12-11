// B7 (dueño 08-12: «si realmente limitan los errores, aplícalas»): CANDADO DE SESIÓN ÚNICA. Solo la sesión que tiene el candado puede
// hacer commit con código (gancho_bash.js, junto con B1) y subir (subir.js). PORQUÉ: el 07-12 dos sesiones hicieron 2 h el mismo plan y
// chocaron al subir; el 08-12 tres sesiones a la vez se rompían pruebas entre sí. «Una sola sesión toca código» era regla escrita.
// El candado vive en GitHub, rama `candado-codigo`, archivo candado.json { sesion, at, vivo, nota }. Se toma y se refresca con un push
// «con contrato» (--force-with-lease sobre lo leído): si dos sesiones lo toman a la vez, una sola gana.
// Caduca a las CADUCA_H horas sin refrescar (zona.js y subir.js lo refrescan): una sesión que se cerró sin soltarlo no traba a la
// siguiente más que eso; antes de eso, quitárselo a otra sesión pide permiso al dueño (el gancho de Bash pregunta por --forzar).
// Uso: node tests/sim/candado.js [estado|tomar [--forzar] [nota…]|soltar|refrescar]
'use strict';
const { execSync } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
// K7 (dueño 11-12, huecos_flujo_11-12.md: el candado de una sesión muerta trabó 2 h): caduca a los 45 min sin refrescar; lo refrescan
// zona.js, subir.js, cada commit (gancho_bash.js) y cada cierre de turno (gancho_stop.js)
const RAMA = 'candado-codigo', ARCH = 'candado.json', CADUCA_H = 0.75;
const sh = (c, o) => execSync(c, Object.assign({ cwd: ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 30000 }, o || {})).trim();
const yo = () => process.env.CLAUDE_CODE_SESSION_ID || '';

// Lee el candado de GitHub: { sha, datos } (datos null si no hay rama o está suelto)
function leer(root) {
  root = root || ROOT;
  let sha = '';
  try { sha = (sh('git ls-remote origin refs/heads/' + RAMA, { cwd: root }).split(/\s+/)[0] || ''); } catch (e) { throw new Error('no pude leer el candado en GitHub (' + (e.message || '').split('\n')[0] + ')'); }
  if (!sha) return { sha: '', datos: null };
  sh('git fetch -q origin ' + RAMA, { cwd: root });
  let datos = null; try { datos = JSON.parse(sh('git show ' + sha + ':' + ARCH, { cwd: root })); } catch (e) { datos = null; }
  if (datos && !datos.sesion) datos = null;
  return { sha, datos };
}
const caducado = (d, ahora) => !d || !d.vivo || ((ahora || Date.now()) - Date.parse(d.vivo)) > CADUCA_H * 3600000;
// ¿Puede esta sesión tocar código? → null (sí) o el motivo (no)
function motivoNo(root, sesion) {
  sesion = sesion || yo();
  if (!sesion) return 'no sé qué sesión soy (falta CLAUDE_CODE_SESSION_ID)';
  let c; try { c = leer(root); } catch (e) { return e.message; }
  if (c.datos && c.datos.sesion === sesion && !caducado(c.datos)) return null;
  if (c.datos && c.datos.sesion === sesion) return 'tu candado caducó (' + Math.round(CADUCA_H * 60) + ' min sin refrescar): vuelve a tomarlo con `node tests/sim/candado.js tomar`';
  if (!c.datos || caducado(c.datos)) return 'no tienes el candado de código (B7): tómalo con `node tests/sim/candado.js tomar` (está libre)';
  return 'el candado de código (B7) lo tiene otra sesión (' + c.datos.sesion.slice(0, 8) + (c.datos.nota ? ', «' + c.datos.nota + '»' : '') + ', vivo ' + c.datos.vivo +
    '): solo una sesión toca código. Si esa sesión ya cerró, `node tests/sim/candado.js tomar --forzar` (pide permiso al dueño) o espera a que caduque';
}
function escribir(root, prev, datos) {
  root = root || ROOT;
  const blob = sh('git hash-object -w --stdin', { cwd: root, input: JSON.stringify(datos, null, 1) + '\n' });
  const tree = sh('git mktree', { cwd: root, input: '100644 blob ' + blob + '\t' + ARCH + '\n' });
  const msg = 'candado: ' + (datos.sesion ? datos.sesion.slice(0, 8) + (datos.nota ? ' — ' + datos.nota : '') : 'suelto') + ' [skip ci]';
  const commit = sh('git commit-tree ' + tree + (prev ? ' -p ' + prev : '') + ' -m ' + JSON.stringify(msg), { cwd: root });
  sh('git push -q --force-with-lease=refs/heads/' + RAMA + ':' + (prev || '') + ' origin ' + commit + ':refs/heads/' + RAMA, { cwd: root });
}
function tomar(root, opt) {
  opt = opt || {}; const sesion = opt.sesion || yo();
  if (!sesion) throw new Error('falta CLAUDE_CODE_SESSION_ID');
  const c = leer(root), ahora = new Date().toISOString();
  if (c.datos && c.datos.sesion !== sesion && !caducado(c.datos) && !opt.forzar) throw new Error(motivoNo(root, sesion));
  const mio = c.datos && c.datos.sesion === sesion;
  escribir(root, c.sha, { sesion, at: mio ? c.datos.at : ahora, vivo: ahora, nota: opt.nota || (mio ? c.datos.nota : '') || '' });
}
function refrescar(root, sesion) {
  sesion = sesion || yo();
  try { const c = leer(root); if (c.datos && c.datos.sesion === sesion) tomar(root, { sesion }); } catch (e) { /* refrescar no debe tumbar nada */ }
}
function soltar(root, sesion) {
  sesion = sesion || yo();
  const c = leer(root);
  if (!c.datos) return false;
  if (c.datos.sesion !== sesion) throw new Error('el candado no es tuyo (' + c.datos.sesion.slice(0, 8) + ')');
  escribir(root, c.sha, { sesion: '', at: '', vivo: '', nota: '' });
  return true;
}
module.exports = { leer, motivoNo, tomar, refrescar, soltar, caducado, RAMA, CADUCA_H };
if (require.main === module) {
  const [acc = 'estado', ...resto] = process.argv.slice(2);
  try {
    if (acc === 'tomar') { tomar(ROOT, { forzar: resto.includes('--forzar'), nota: resto.filter((x) => x !== '--forzar').join(' ') }); console.log('✓ candado de código tomado por esta sesión (' + yo().slice(0, 8) + '); caduca a los ' + Math.round(CADUCA_H * 60) + ' min sin refrescar.'); }
    else if (acc === 'soltar') console.log(soltar() ? '✓ candado soltado' : 'el candado ya estaba suelto');
    else if (acc === 'refrescar') { refrescar(); console.log('✓ refrescado (si era tuyo)'); }
    else { const c = leer(); console.log(c.datos ? 'Candado: sesión ' + c.datos.sesion + (c.datos.nota ? ' «' + c.datos.nota + '»' : '') + ', desde ' + c.datos.at + ', vivo ' + c.datos.vivo + (caducado(c.datos) ? ' (CADUCADO)' : '') + (c.datos.sesion === yo() ? ' — ES DE ESTA SESIÓN' : '') : 'Candado suelto.'); }
  } catch (e) { console.log('✗ ' + e.message); process.exit(1); }
}
