// F-98: ¿la medición de Ciudad terminó? Código 0 si el registro trae su línea «CIUDAD {json}» completa y sin excepción, sea cual sea el
// veredicto del juez; 1 si no terminó. Uso: node ciudad_termino.js last_ciudad.json
const fs = require('fs');
const linea = fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.startsWith('CIUDAD {')).pop();
let o = null;
try { o = JSON.parse(linea.slice(7)); } catch (e) { /* cortada o no está */ }
if (!o || o.error || !o.estadisticas) { console.log('✗ Ciudad NO terminó: ' + (o && o.error ? o.error : 'falta su línea CIUDAD completa')); process.exit(1); }
console.log('✓ Ciudad terminó. Juez: ' + o.resultado + ' · fallos por causa: ' + JSON.stringify(o.fallos_por_causa || {}));
