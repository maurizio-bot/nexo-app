// 07-12 (dueño: «muchos errores… y siempre de lo mismo»): ÚNICA forma de subir a NEXOCHAT algo que genera APK. Se niega si:
//   - hay cambios sin commit;
//   - la revisión previa (prepush.js completo, sin --base) no selló en verde ESTE árbol (cualquier cambio después = repetirla);
//   - lo que trae origin/NEXOCHAT al juntarlo toca algo más que documentos (entonces: repetir la revisión con eso dentro).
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
let sello = null; try { sello = JSON.parse(fs.readFileSync(HU.SELLO, 'utf8')); } catch (e) { /* sin sello */ }
const h = HU.huella();
if (!sello || sello.huella !== h) no('este árbol no pasó la revisión previa completa (node tests/sim/prepush.js, sin --base); ' + (sello ? 'la sellada es de ' + sello.at + ' y desde entonces cambió algo' : 'no hay sello'));
sh('git fetch -q origin NEXOCHAT');
const antes = sh('git rev-parse HEAD');
const trae = sh('git diff --name-only HEAD...origin/NEXOCHAT').split('\n').filter(HU.cuenta);
if (trae.length) no('NEXOCHAT trae cambios de código desde la base común (' + trae.slice(0, 5).join(', ') + '): juntarlos y repetir la revisión');
try { sh('git merge -q --no-edit origin/NEXOCHAT'); } catch (e) { no('el merge con NEXOCHAT choca: ' + e.message); }
if (HU.huella() !== h) { sh('git reset -q --hard ' + antes); no('tras juntar NEXOCHAT el árbol ya no es el revisado'); }
for (let i = 0; i < 4; i++) { try { sh('git push -q origin HEAD:NEXOCHAT'); console.log('✓ subido a NEXOCHAT: ' + sh('git rev-parse --short HEAD')); process.exit(0); } catch (e) { execSync('sleep ' + (2 << i)); } }
no('git push falló 4 veces');
