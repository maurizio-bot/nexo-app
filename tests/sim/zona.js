// PASO 2 de docs/REVISION.md (dueño 08-12: «reglas inquebrantables… bloqueos reales»): las pruebas de la ZONA de lo que cambiaste,
// AL MOMENTO, antes de cada commit con código. Corre prepush.js con base = HEAD (elige por la misma regla fija, pero solo con lo que
// aún no está en un commit) y, en verde, sella la carpeta. El gancho de Bash (gancho_bash.js) NIEGA `git commit` con código si la
// carpeta no tiene este sello o cambió después. PORQUÉ: el 08-12 la sesión de arreglos 3247 tocó ~100 archivos y probó solo al final
// (revisión de 2 h): los fallos salieron de uno en uno, 4 vueltas de 2 h y ninguna APK en toda la noche.
// Uso: node tests/sim/zona.js   (en la carpeta del repo o de un worktree; nada que probar = sella igual)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync, execSync } = require('child_process');
const HU = require('./huella');
const ROOT = path.resolve(__dirname, '../..');

const cambios = execSync('git status --porcelain --untracked-files=all', { cwd: ROOT, encoding: 'utf8' }).split('\n')
  .map((l) => l.slice(3).replace(/^.* -> /, '').trim()).filter(HU.cuenta);
// lo nuevo sin seguimiento también entra en la comparación con HEAD (git add -N solo lo anuncia; no cambia el contenido)
const nuevos = execSync('git ls-files --others --exclude-standard', { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(HU.cuenta);
if (nuevos.length) execSync('git add -N -- ' + nuevos.map((f) => JSON.stringify(f)).join(' '), { cwd: ROOT });
const h0 = HU.huella(ROOT);
let ok = true;
if (cambios.length) {
  console.log('Zona: ' + cambios.length + ' archivo(s) de código sin commit → pruebas de su zona (prepush.js --base HEAD)');
  const r = spawnSync(process.execPath, [path.join(__dirname, 'prepush.js'), '--base', 'HEAD'], { cwd: ROOT, stdio: 'inherit' });
  ok = r.status === 0;
} else console.log('Zona: sin código cambiado desde el último commit.');
if (!ok) { console.log('✗ ZONA EN ROJO: no hay sello; arreglar y volver a correr node tests/sim/zona.js (el commit de código queda negado).'); process.exit(1); }
if (HU.huella(ROOT) !== h0) { console.log('✗ El código cambió mientras corrían las pruebas: sin sello; volver a correr node tests/sim/zona.js.'); process.exit(1); }
fs.mkdirSync(path.dirname(HU.ZONA(ROOT)), { recursive: true });
fs.writeFileSync(HU.ZONA(ROOT), JSON.stringify({ huella: h0, at: new Date().toISOString(), archivos: cambios.length }));
require('./candado').refrescar(ROOT); // B7: el candado sigue vivo mientras la sesión trabaja
console.log('✓ ZONA EN VERDE: sellada (' + h0.slice(0, 10) + '). Ya se puede hacer el commit (sin tocar nada más).');
