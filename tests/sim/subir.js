// 07-12 (dueño: «muchos errores… y siempre de lo mismo»): ÚNICA forma de subir a NEXOCHAT algo que genera APK. Se niega si:
//   - hay cambios sin commit;
//   - la revisión previa (prepush.js completo, sin --base) no selló en verde ESTE árbol (cualquier cambio después = repetirla);
//   - lo que trae origin/NEXOCHAT al juntarlo toca algo más que documentos (entonces: repetir la revisión con eso dentro);
//   - hay archivos sin seguimiento que cuentan, o esta sesión no tiene el candado de código (B7, candado.js).
// Deja la huella en un commit vacío «Sello-revision: …» que el CI comprueba al empezar (B8, sello_ci.js).
// Solo documentos ([skip ci]) no necesita esto. Uso: node tests/sim/subir.js
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const HU = require('./huella');
const ROOT = path.resolve(__dirname, '../..');
const sh = (c) => execSync(c, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const no = (m) => { console.log('✗ NO SE SUBE: ' + m); process.exit(1); };
if (sh('git status --porcelain --untracked-files=no')) no('hay cambios sin commit');
// 08-12 (B8): un archivo sin seguimiento que cuenta entra en la revisión de aquí pero NO llega al CI (pasa aquí y falla allí)
const sueltos = sh('git ls-files -o --exclude-standard').split('\n').filter(HU.cuenta);
if (sueltos.length) no('hay archivos sin seguimiento que entran en las pruebas (' + sueltos.slice(0, 4).join(', ') + '): commit o borrarlos, y repetir la revisión');
// B7: solo la sesión con el candado de código sube
const sinCandado = require('./candado').motivoNo(ROOT);
if (sinCandado) no(sinCandado);
let sello = null; try { sello = JSON.parse(fs.readFileSync(HU.SELLO, 'utf8')); } catch (e) { /* sin sello */ }
const h = HU.huella();
if (!sello || sello.huella !== h) no('este árbol no pasó la revisión previa completa (node tests/sim/prepush.js, sin --base); ' + (sello ? 'la sellada es de ' + sello.at + ' y desde entonces cambió algo' : 'no hay sello'));
sh('git fetch -q origin NEXOCHAT');
const antes = sh('git rev-parse HEAD');
const trae = sh('git diff --name-only HEAD...origin/NEXOCHAT').split('\n').filter(HU.cuenta);
if (trae.length) no('NEXOCHAT trae cambios de código desde la base común (' + trae.slice(0, 5).join(', ') + '): juntarlos y repetir la revisión');
try { sh('git merge -q --no-edit origin/NEXOCHAT'); } catch (e) { no('el merge con NEXOCHAT choca: ' + e.message); }
if (HU.huella() !== h) { sh('git reset -q --hard ' + antes); no('tras juntar NEXOCHAT el árbol ya no es el revisado'); }
// B8: la huella revisada viaja en el commit; el CI (sello_ci.js) la recalcula al empezar y para en 1 min si no coincide
// 08-12 (CI 3249 parado en «sello»): con un solo -m, JSON.stringify dejaba «\\n» LITERAL dentro de las comillas de bash: el «Sello-revision»
// quedaba pegado a la primera línea y sello_ci.js (que lo busca al principio de una línea) no lo encontraba. Dos -m = dos párrafos.
sh('git commit -q --allow-empty -m ' + JSON.stringify('Subida sellada: revisión completa en verde (' + sello.at + ')') + ' -m ' + JSON.stringify('Sello-revision: ' + h));
for (let i = 0; i < 4; i++) {
  try { sh('git push -q origin HEAD:NEXOCHAT'); } catch (e) { execSync('sleep ' + (2 << i)); continue; }
  require('./candado').refrescar(ROOT);
  // 08-12 (B4, docs/REVISION.md paso 6): lo subido queda anotado; el gancho Stop no deja cerrar el turno sin vigilar su CI
  const sha = sh('git rev-parse HEAD');
  fs.writeFileSync(HU.SUBIDA(ROOT), JSON.stringify({ sha, at: new Date().toISOString() }));
  try { fs.unlinkSync(path.join(path.dirname(HU.SUBIDA(ROOT)), 'ci_aviso.json')); } catch (e) { /* no había */ }
  console.log('✓ subido a NEXOCHAT: ' + sha.slice(0, 7) + '\nSIGUIENTE (obligatorio, B4): send_later a ~35 min para revisar el CI y `node tests/sim/ci_aviso.js <trigger_id>`.');
  process.exit(0);
}
no('git push falló 4 veces');
