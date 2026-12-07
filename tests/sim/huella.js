// 07-12 (dueño: «muchos errores… y siempre de lo mismo»): la 3245 cayó por un cambio hecho DESPUÉS de la revisión previa y subido sin
// volver a revisar. La huella es el contenido de todo lo que entra a la APK o a las pruebas (todo menos los .md que no son NOVEDADES);
// prepush.js la sella al salir en verde y subir.js se niega a subir si el árbol ya no es el revisado.
'use strict';
const { execSync } = require('child_process');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '../..');
const cuenta = (f) => f && !/^tests\/sim\/builds\//.test(f) && !/^docs\//.test(f) && !(/\.md$/i.test(f) && f !== 'NOVEDADES.md');
function huella() {
  const files = execSync('git ls-files -co --exclude-standard', { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n').filter(cuenta).sort();
  const fs = require('fs');
  const vivos = files.filter((f) => fs.existsSync(path.join(ROOT, f)));
  const hs = vivos.length ? execSync('git hash-object --stdin-paths', { cwd: ROOT, input: vivos.join('\n'), encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n') : [];
  const h = crypto.createHash('sha1');
  vivos.forEach((f, i) => h.update(f + ' ' + hs[i] + '\n'));
  return h.digest('hex');
}
module.exports = { huella, cuenta, SELLO: path.join(__dirname, 'builds', 'prepush_sello.json') };
if (require.main === module) console.log(huella());
