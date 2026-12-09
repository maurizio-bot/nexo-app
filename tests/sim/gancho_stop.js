// Gancho Stop (.claude/settings.json), docs/REVISION.md bloqueo B4 (dueño 08-12: «reglas inquebrantables… bloqueos reales»).
// NO deja cerrar el turno (sale con 2: Claude sigue trabajando con el motivo) si:
//   1. hay código cambiado sin commit en el repo o en un worktree (se perdería al reciclarse el contenedor);
//   2. hay commits locales que no están en ninguna rama de GitHub (05-12 y 06-12 se perdió trabajo así);
//   3. lo último que subió subir.js tiene el CI en rojo, o en curso sin revisión programada (node tests/sim/ci_aviso.js <trigger_id>).
// Una sola vez por cierre (stop_hook_active): si tras el aviso se vuelve a cerrar, deja pasar (que nunca atrape a la sesión).
// Prueba: node tests/sim/ganchos.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const HU = require('./huella');
const ROOT = path.resolve(__dirname, '../..');
const sh = (c, cwd) => execSync(c, { cwd: cwd || ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }).trim();

function carpetas(root) {
  try { return sh('git worktree list --porcelain', root).split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9)).filter((d) => fs.existsSync(d)); } catch (e) { return [root]; }
}
function problemas(root, estadoCI) {
  root = root || ROOT; const p = [];
  for (const d of carpetas(root)) {
    let cod = [];
    try { cod = sh('git status --porcelain --untracked-files=all', d).split('\n').map((l) => l.slice(3).replace(/^.* -> /, '').trim()).filter(HU.cuenta); } catch (e) { /* no es repo */ }
    if (cod.length) p.push('Código sin commit en ' + d + ' (' + cod.slice(0, 3).join(', ') + (cod.length > 3 ? '…' : '') + '): `node tests/sim/zona.js`, commit y push a tu rama (o descártalo si no sirve).');
  }
  try {
    const sueltos = sh('git log --branches --not --remotes --format=%h%x20%s', root).split('\n').filter(Boolean);
    if (sueltos.length) p.push(sueltos.length + ' commit(s) locales que no están en GitHub (' + sueltos.slice(0, 2).map((s) => s.slice(0, 60)).join(' | ') + '): empújalos a tu rama. Si es una rama vieja sin trabajo tuyo, bórrala (git branch -D).');
  } catch (e) { /* sin git */ }
  let sub = null; try { sub = JSON.parse(fs.readFileSync(HU.SUBIDA(root), 'utf8')); } catch (e) { /* nada subido */ }
  if (sub && !sub.verde) {
    const e = (estadoCI || require('./ci_aviso').estadoCI)(sub.sha, sub.rama);
    if (e.estado === 'verde') { sub.verde = true; try { fs.writeFileSync(HU.SUBIDA(root), JSON.stringify(sub)); } catch (x) { /* */ } }
    else if (e.estado === 'rojo') p.push('El CI de lo subido (' + sub.sha.slice(0, 7) + (e.run ? ', #' + e.run : '') + ') salió ROJO: arréglalo ya (zona → `subir.js revisar` otra vez, o revertir), sin esperar al dueño.');
    else if (e.estado === 'en_curso' || e.estado === 'sin_run') {
      let av = null; try { av = JSON.parse(fs.readFileSync(path.join(path.dirname(HU.SUBIDA(root)), 'ci_aviso.json'), 'utf8')); } catch (x) { /* */ }
      if (!av || av.sha !== sub.sha) p.push('El CI de lo subido (' + sub.sha.slice(0, 7) + ') sigue en curso y no hay revisión programada: send_later a ~35 min y `node tests/sim/ci_aviso.js <trigger_id>`.');
    }
  }
  return p;
}
module.exports = { problemas };
if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (d) => { raw += d; });
  process.stdin.on('end', () => {
    let j = {}; try { j = JSON.parse(raw || '{}'); } catch (e) { /* */ }
    if (j.stop_hook_active) process.exit(0);
    let p = []; try { p = problemas(ROOT); } catch (e) { p = []; }
    if (p.length) { process.stderr.write('✗ No se cierra el turno todavía (B4, docs/REVISION.md):\n- ' + p.join('\n- ') + '\n'); process.exit(2); }
    process.exit(0);
  });
}
