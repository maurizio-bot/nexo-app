// 07-12 (dueño: «muchos errores… y siempre de lo mismo»): la 3245 cayó por un cambio hecho DESPUÉS de la revisión previa y subido sin
// volver a revisar. La huella es el contenido de todo lo que entra a la APK o a las pruebas (todo menos los .md que no son NOVEDADES);
// prepush.js la sella al salir en verde y subir.js se niega a subir si el árbol ya no es el revisado.
'use strict';
const { execSync } = require('child_process');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '../..');
const cuenta = (f) => f && !/^tests\/sim\/builds\//.test(f) && !/^docs\//.test(f) && !(/\.md$/i.test(f) && f !== 'NOVEDADES.md');
function huella(root) {
  root = root || ROOT;
  const files = execSync('git ls-files -co --exclude-standard', { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n').filter(cuenta).sort();
  const fs = require('fs');
  const vivos = files.filter((f) => fs.existsSync(path.join(root, f)));
  const hs = vivos.length ? execSync('git hash-object --stdin-paths', { cwd: root, input: vivos.join('\n'), encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n') : [];
  const h = crypto.createHash('sha1');
  vivos.forEach((f, i) => h.update(f + ' ' + hs[i] + '\n'));
  return h.digest('hex');
}
// 08-12 (docs/REVISION.md): sello de ZONA (zona.js) por carpeta de trabajo: el commit de código exige que lo que hay en la carpeta pasó
// las pruebas de su zona; y lo que subió subir.js (para no cerrar el turno sin vigilar su CI).
const ZONA = (root) => path.join(root || ROOT, 'tests', 'sim', 'builds', 'zona_sello.json');
const SUBIDA = (root) => path.join(root || ROOT, 'tests', 'sim', 'builds', 'subida.json');
module.exports = { huella, cuenta, ROOT, ZONA, SUBIDA, SELLO: path.join(__dirname, 'builds', 'prepush_sello.json') };
if (require.main === module) console.log(huella());
