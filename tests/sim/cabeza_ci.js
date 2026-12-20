// D6 (20-12, rev/5a34f3a sin CI): build-apk.yml salta los push que solo tocan docs (paths-ignore). En una rama rev/* NUEVA GitHub
// evalúa ese filtro con el diff de la CABEZA (contra su primer padre): si la cabeza es un merge de NEXOCHAT que solo trajo docs, o un
// commit vacío, el push entero se salta y la revisión no existe. Y si el sha ya está en otra rama de origin (rev/cd4b543, 20-12: la rama
// claude/ ya empujada con ese sha), el push de rev/* no trae commits nuevos y GitHub tampoco lanza nada. subir.js niega esa cabeza. Prueba: ci_docs.js D6.
'use strict';
const fs = require('fs');
const path = require('path');
function patrones() {
  const yml = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows/build-apk.yml'), 'utf8');
  const bloque = (yml.match(/\n {2}push:\n((?: {4}.*\n)+)/) || [])[1] || '';
  const m = bloque.match(/^ {4}paths-ignore:\s*\[([^\]]*)\]/m);
  return m ? m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')) : [];
}
const casa = (f, p) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.*') + '$').test(f);
// ¿El CI se saltaría un push cuya cabeza cambia estos archivos? (0 archivos = se salta: todos «casan»)
function saltaCI(archivos, ramasConSha, pats) {
  if ((ramasConSha || []).length) return true;
  pats = pats || patrones(); return pats.length > 0 && archivos.every((f) => pats.some((p) => casa(f, p)));
}
module.exports = { saltaCI, patrones };
