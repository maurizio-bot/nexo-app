// ZONA POR EL GRAFO DE IMPORTS (coordinador 13-12, CI 3349 del tren 3): grandes_reles.js empezó a importar blob_mailbox.js (→ @noble) y
// syncocupado.mjs (importa ble_sync.js de src/ → ble_ack_shared.js → grandes_reles.js) dejó de arrancar en el CI; la zona local no la
// corrió porque leía de ci.js solo las pruebas «.js» y elegía por nombre/función, no por imports.
//  Z1 la lista de escenarios que usa la zona trae las .mjs (syncocupado.mjs).
//  Z2 con el cambio de src/core/ruta/grandes_reles.js, la elección por grafo trae syncocupado.mjs (import transitivo de 3 saltos).
//  Z3 un archivo que nadie importa no elige nada por el grafo (contraprueba: no se vuelve «todo»).
//  Z4 prepush.js (lo que corre zona.js) usa esta elección (regla E) y la lista de escenarios de aquí.
// Uso: node tests/sim/zonagrafo.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const SIM = __dirname;
const r = { prueba: 'zonagrafo' };
let GI = null; try { GI = require('./grafo_imports'); } catch (e) { r.error = 'sin grafo_imports.js: ' + e.message; }
const ciSrc = fs.readFileSync(path.join(SIM, 'ci.js'), 'utf8');
const scen = GI ? GI.escenarios(ciSrc) : [];
const files = [...new Set(scen.map((s) => s.file))];
r.Z1_mjs_en_la_zona = files.includes('syncocupado.mjs');
const el = GI ? GI.elige(['src/core/ruta/grandes_reles.js'], files) : new Map();
r.Z2_grandes_reles_elige_syncocupado = el.has('syncocupado.mjs');
r.Z2_motivo = el.get('syncocupado.mjs') || null;
const nadie = 'src/zz_nadie_lo_importa_' + process.pid + '.js';
r.Z3_sin_importadores_no_elige = GI ? GI.elige([nadie], files).size === 0 : false;
const pp = fs.readFileSync(path.join(SIM, 'prepush.js'), 'utf8');
r.Z4_prepush_usa_el_grafo = /require\('\.\/grafo_imports'\)/.test(pp) && /GI\.elige\(changed, files\)/.test(pp) && /GI\.escenarios\(ciSrc\)/.test(pp);
r.resultado = ['Z1_mjs_en_la_zona', 'Z2_grandes_reles_elige_syncocupado', 'Z3_sin_importadores_no_elige', 'Z4_prepush_usa_el_grafo'].every((k) => r[k] === true) ? 'OK' : 'FALLA';
console.log('ZONAGRAFO ' + JSON.stringify(r));
process.exit(r.resultado === 'OK' ? 0 : 1);
