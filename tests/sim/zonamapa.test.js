// Pruebas de la elección por mapa (zona_mapa.js), 11-12: qué cambio fuera de funciones NO toma el archivo entero.
// Causa medida: puente-espera eligió 426 de 515 pruebas (422 por una constante nueva en la línea 2 de net_publish.js); con esto, 115.
// Uso: node tests/sim/zonamapa.test.js
'use strict';
const path = require('path');
const ZM = require('./zona_mapa');
const { funcionesSrc } = require('./cobertura_mapa');
const SIM = __dirname;
const acorn = (() => { for (const p of [path.join(SIM, '.deps/node_modules/acorn'), path.join(SIM, 'node_modules/acorn'), 'acorn']) { try { return require(p); } catch (e) { /* */ } } throw new Error('sin acorn'); })();
let n = 0, mal = 0;
const ok = (c, d) => { n++; if (c) console.log('✓ ' + d); else { mal++; console.log('✗ ' + d); } };
const BASE = "import { a } from './a.js';\nvar VIEJO = 1;\nexport const obj = {\n  uno() { return a + VIEJO; },\n};\n";
// h: trozo como lo da trozos(): b/nb en base, a/na en el nuevo, líneas quitadas y añadidas
function caso(nuevo, h) {
  if (typeof ZM.inocuo !== 'function') return false;
  const ast = acorn.parse(nuevo, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  return ZM.inocuo(h, funcionesSrc(nuevo), ast, BASE);
}
// 1. constante nueva con valor fijo (como SIN_OK_SEGUIDOS de (b)9)
let N = BASE.replace("var VIEJO = 1;\n", "var VIEJO = 1;\nvar NUEVA = 3, OTRA = 60000; // comentario\n");
ok(caso(N, { b: 2, nb: 0, a: 3, na: 1, menos: [], mas: ['var NUEVA = 3, OTRA = 60000; // comentario'] }) === true, 'constante nueva con valor fijo: no toma el archivo entero');
// 2. método nuevo entero, con su comentario (como _sinOk / _contesta)
N = BASE.replace("  uno() { return a + VIEJO; },\n", "  uno() { return a + VIEJO; },\n  // nuevo\n  dos(x) {\n    return x + 1;\n  },\n");
ok(caso(N, { b: 4, nb: 0, a: 5, na: 4, menos: [], mas: ['  // nuevo', '  dos(x) {', '    return x + 1;', '  },'] }) === true, 'método nuevo entero: no toma el archivo entero');
// 3. solo comentarios
N = BASE.replace("var VIEJO = 1;\n", "// nota\nvar VIEJO = 1;\n");
ok(caso(N, { b: 1, nb: 0, a: 2, na: 1, menos: [], mas: ['// nota'] }) === true, 'solo un comentario: no toma el archivo entero');
// 4. valor cambiado de una constante que ya existía → SÍ (lo usan funciones que no cambiaron)
N = BASE.replace('var VIEJO = 1;', 'var VIEJO = 2;');
ok(caso(N, { b: 2, nb: 1, a: 2, na: 1, menos: ['var VIEJO = 1;'], mas: ['var VIEJO = 2;'] }) === false, 'constante existente con otro valor: archivo entero (como antes)');
// 5. import nuevo → SÍ (corre al cargar)
N = BASE.replace("var VIEJO = 1;\n", "import { b } from './b.js';\nvar VIEJO = 1;\n");
ok(caso(N, { b: 1, nb: 0, a: 2, na: 1, menos: [], mas: ["import { b } from './b.js';"] }) === false, 'import nuevo: archivo entero (como antes)');
// 6. código que corre al cargar → SÍ
N = BASE + 'obj.uno();\n';
ok(caso(N, { b: 5, nb: 0, a: 6, na: 1, menos: [], mas: ['obj.uno();'] }) === false, 'código que corre al cargar: archivo entero (como antes)');
// 7. constante nueva cuyo valor llama a algo → SÍ
N = BASE.replace("var VIEJO = 1;\n", "var VIEJO = 1;\nvar CALC = a();\n");
ok(caso(N, { b: 2, nb: 0, a: 3, na: 1, menos: [], mas: ['var CALC = a();'] }) === false, 'constante nueva con valor calculado: archivo entero (como antes)');
console.log((mal ? '✗ ' : '✓ ') + (n - mal) + '/' + n + ' de la elección por mapa');
console.log('ZONAMAPA ' + JSON.stringify({ resultado: mal ? 'FALLO' : 'OK', fallos: mal }));
process.exit(mal ? 1 : 0);
