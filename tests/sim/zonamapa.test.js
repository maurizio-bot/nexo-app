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
// ── v2, zona por BLOQUES (11-12, docs/parches/zona_bloques_11-12.md). Causa medida: deslizar cambió UNA línea dentro de
// `_handleSessionSync` (ble_ack_incoming.js) y la zona eligió 295 pruebas (~2 h) porque las 295 ejecutan esa función, aunque la línea
// solo corre en un caso raro. Mapa sintético con la misma forma: 300 pruebas ejecutan la función; el `if` raro solo lo toman 5.
const SRC = [
  'export const obj = {',                     // 1
  '  sync(msg) {',                            // 2
  '    var l = msg.l || 0;',                  // 3
  '    if (msg.p === 1) {',                   // 4
  '      raro(msg);',                         // 5
  '      otra(l);',                           // 6
  '    }',                                    // 7
  '    return l;',                            // 8
  '  },',                                     // 9
  '};',                                       // 10
].join('\n') + '\n';
const det = (require('./cobertura_mapa').funcionesSrcDet || (() => null))(SRC);
const pruebasM = {}, noejec = {};
// sentencias de sync: 0 cuerpo {…} · 1 var l · 2 if · 3 bloque {…} del if · 4 raro() · 5 otra() · 6 return
for (let i = 0; i < 300; i++) { const t = 'p' + i + '.js'; pruebasM[t] = { 'src/x.js': [0] }; if (i >= 5) noejec[t] = { 'src/x.js': { 0: '3-5' } }; }
const mapaV2 = { version: 2, funciones: { 'src/x.js': 1 }, pruebas: pruebasM, noejec, firmas: { 'src/x.js': det && det.firma } };
const punto = (p) => (typeof ZM.pruebasDePunto === 'function' && det ? ZM.pruebasDePunto(mapaV2, 'src/x.js', det, p) : null);
const v1 = Object.keys(pruebasM).filter((t) => pruebasM[t]['src/x.js'].includes(0)).length;
let r = punto({ l: 5 });
ok(!!r && r.pruebas.length === 5 && v1 === 300, 'v2: línea dentro del if raro → 5 pruebas (por función: ' + v1 + ')');
r = punto({ hueco: 5 });
ok(!!r && r.pruebas.length === 5, 'v2: línea NUEVA dentro del if raro (hueco 5–6) → 5 pruebas, no las 300');
r = punto({ l: 4 });
ok(!!r && r.pruebas.length === 300, 'v2: cambiar la CONDICIÓN del if (cabecera) → las 300 que lo evalúan (como antes)');
r = punto({ hueco: 3 });
ok(!!r && r.pruebas.length === 300, 'v2: línea nueva en el cuerpo, fuera del if → las 300 (como antes)');
r = punto({ l: 8 });
ok(!!r && r.pruebas.length === 300, 'v2: el return que corre siempre → las 300');
r = punto({ l: 2 });
ok(!!r && r.pruebas.length === 300, 'v2: cabecera de la función → toda la función (como v1)');
ok(punto({ l: 10 }) === null, 'v2: nivel superior → null (quien llama toma el archivo entero, como v1)');
// nadie toma el if: ninguna prueba del mapa lo puede notar (quedan nuevas, la prueba cambiada y contrapruebas; el CI corre todas)
const solo0 = JSON.parse(JSON.stringify(mapaV2)); for (const t of Object.keys(solo0.pruebas)) solo0.noejec[t] = { 'src/x.js': { 0: '3-5' } };
r = typeof ZM.pruebasDePunto === 'function' && det ? ZM.pruebasDePunto(solo0, 'src/x.js', det, { l: 5 }) : null;
ok(!!r && r.pruebas.length === 0, 'v2: bloque que ninguna prueba corre → 0 del mapa');
// firma: misma función con una sentencia más ya no coincide (la zona vuelve sola a «por función»)
const det2 = det && require('./cobertura_mapa').funcionesSrcDet(SRC.replace('    return l;', '    l++;\n    return l;'));
ok(!!det2 && det2.firma !== det.firma, 'v2: firma distinta si cambian las sentencias (vuelve a «por función»)');
// rangos compactos del mapa
{ const CM = require('./cobertura_mapa'); ok(typeof CM.aRangos === 'function' && CM.aRangos([9, 3, 4, 5, 7]) === '3-5,7,9' && CM.deRangos('3-5,7,9').join() === '3,4,5,7,9', 'v2: rangos compactos ida y vuelta'); }
// ── caché al momento e inestables (11-12): lo verde se guarda línea a línea; la que pasa al repetirla sola no queda «roja» 7 días
{
  const c = { verdes: {}, rojas: { 'b.js': '2026-12-01T00:00:00Z' }, secs: {} }, pn = new Map([['A', 'a.js'], ['B', 'b.js'], ['C', 'c.js']]);
  const ap = (l) => (typeof ZM.apuntaLinea === 'function' ? ZM.apuntaLinea(c, l, pn, (f) => 'k-' + f, '2026-12-11T12:00:00Z') : null);
  ap('✓ A (12 s)'); ap('✗ B (40 s): resultado=FALLO'); ap('≈ INESTABLE (pasa sola, falló con carga): B (35 s) · antes: x'); ap('✗ C (9 s): resultado=FALLO');
  ok(c.verdes['a.js'] === 'k-a.js', 'caché: la verde queda apuntada al momento con su clave');
  ok(c.rojas['b.js'] === '2026-12-01T00:00:00Z' && !c.verdes['b.js'], 'caché: la que falló con carga y pasó sola no es roja nueva ni verde (se repite)');
  ok(c.rojas['c.js'] === '2026-12-11T12:00:00Z' && !c.verdes['c.js'], 'caché: la roja de verdad queda roja');
}
// ── B27 (11-12, APK 3302 sin nada de la app): qué entra en la APK
{
  let EA = null; try { EA = require('./es_app'); } catch (e) { /* aún no existe */ }
  const p3302 = ['.claude/settings.json', '.gitignore', 'NOVEDADES.md', 'TRASPASO.md', 'docs/AREAS.md', 'tests/sim/gancho_silencio.js', 'tests/sim/gancho_stop.js'];
  ok(!!EA && EA.tocaApp(p3302) === false, 'B27: el paquete de la APK 3302 (herramientas, docs, .gitignore, NOVEDADES) no toca la app');
  ok(!!EA && EA.tocaApp(p3302.concat('src/ui/chat_nav.js')) === true && EA.tocaApp(['plugins/nexo-ble/android/x.kt']) === true && EA.tocaApp(['package.json']) === true, 'B27: src, plugins y package.json sí son la app');
}
console.log((mal ? '✗ ' : '✓ ') + (n - mal) + '/' + n + ' de la elección por mapa');
console.log('ZONAMAPA ' + JSON.stringify({ resultado: mal ? 'FALLO' : 'OK', fallos: mal }));
process.exit(mal ? 1 : 0);
