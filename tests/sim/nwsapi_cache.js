// Lote #3520 (16-12): nwsapi (el motor de selectores de jsdom) guarda los selectores compilados en un LRU de CACHE_LIMIT = 1000.
// jsdom, en cada getComputedStyle, recorre TODAS las reglas de las hojas en el mismo orden; nuestras hojas ya rondan los 1000
// selectores: al pasarlos (3 reglas más de F5 e5) el recorrido cíclico sobre un LRU más chico falla el 100 % y recompila todo
// → el arranque en el simulador tarda 3× más y las pruebas de tiempos se rompen. Solo del simulador (en el teléfono no existe).
// Idempotente: lo llaman el postinstall de tests/sim y preflight.js (node_modules ya instalado sin el postinstall).
'use strict';
const fs = require('fs');
const path = require('path');
const LIMITE = 20000;
function aplicar() {
  const f = path.join(__dirname, 'node_modules', 'nwsapi', 'src', 'nwsapi.js');
  let s; try { s = fs.readFileSync(f, 'utf8'); } catch (e) { return 'sin nwsapi'; }
  if (s.includes('CACHE_LIMIT = ' + LIMITE + ',')) return 'ya';
  const n = s.replace(/CACHE_LIMIT = \d+,/, 'CACHE_LIMIT = ' + LIMITE + ',');
  if (n === s) throw new Error('nwsapi_cache: no encontré CACHE_LIMIT en ' + f + ' (¿cambió la versión de jsdom/nwsapi?)');
  fs.writeFileSync(f, n);
  return 'aplicado';
}
module.exports = { aplicar, LIMITE };
if (require.main === module) console.log('nwsapi_cache: ' + aplicar());
