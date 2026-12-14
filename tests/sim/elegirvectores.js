// Grande 14 E5a: el decisor único de caminos (src/core/ruta/elegir.js) da exactamente lo que dicen los vectores compartidos con Kotlin
// (tests/vectores/elegir.json, generado por elegir.gen.cjs; RutaElegirTest.kt prueba RutaElegir.kt con el MISMO archivo).
// Uso: node elegirvectores.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const V = require('../vectores/elegir.json');
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plano = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
(async () => {
  const E = await importSrc('core/ruta/elegir.js');
  const fallos = [], chk = (fn, args, want, got) => { if (!eq(want, plano(got))) fallos.push({ fn, args, want, got }); };
  V.casos.forEach((c) => chk('elegir', c.nombre, c.esperado, E.elegir(plano(c.h), c.tipo)));
  V.costoDeRed.forEach(([st, w]) => chk('costoDeRed', st, w, E.costoDeRed(st)));
  V.wdPlan.forEach(([b, n, s, w]) => chk('wdPlan', [b, n, s], w, E.wdPlan(b, n, s)));
  V.wdContraBt.forEach(([t, w]) => chk('wdContraBt', t, w, E.wdContraBt(t)));
  V.errorDecide.forEach(([e, d, n, w]) => chk('errorDecide', [e, d, n], w, E.errorDecide(e, d === null ? undefined : d, n === null ? undefined : n)));
  V.tiempoCamino.forEach(([c, b, h, w]) => { const t = E.tiempoCamino(c, b, h); chk('tiempoCamino', [c, b, h], w, t === Infinity ? 'Infinity' : t); });
  const n = V.casos.length + ['costoDeRed', 'wdPlan', 'wdContraBt', 'errorDecide', 'tiempoCamino'].reduce((a, k) => a + V[k].length, 0);
  const r = { prueba: 'elegirvectores', vectores: n, casos: V.casos.length, fallos, resultado: fallos.length || V.casos.length < 40 ? 'FALLO' : 'OK' };
  console.log('ELEGIRVECTORES ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('ELEGIRVECTORES ' + JSON.stringify({ prueba: 'elegirvectores', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
