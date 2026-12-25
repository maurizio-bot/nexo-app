// En qué parte del CI corre cada prueba (dueño 23-12: «organices el trabajo para ahorrar tiempo»). Antes iba por su posición en ci.js y unas
// partes tardaban 10 min y otras 18: la revisión espera a la más lenta. Ahora va por lo que tarda cada una (ci_partes.json). Una prueba nueva,
// o un reparto que no sea de la cuenta de la tabla, va por la huella de su nombre: la suya no cambia al añadir o quitar otras (reuso_ci.js depende de eso).
'use strict';
const crypto = require('crypto');
let T = { partes: 0, de: {} }; try { T = require('./ci_partes.json'); } catch (e) { /* sin tabla: por huella */ }
function parteDe(nombre, n, tabla) {
  const t = tabla || T, h = crypto.createHash('sha1').update(String(nombre)).digest('hex');
  const p = t.partes === n ? t.de[h.slice(0, 10)] : 0;
  return p >= 1 && p <= n ? p : (parseInt(h.slice(10, 18), 16) % n) + 1;
}
const segundos = (nombre) => (T.largas || {})[crypto.createHash('sha1').update(String(nombre)).digest('hex').slice(0, 10)] || 0;
module.exports = { parteDe, segundos };
