// Fase 1 del contrato de los caminos (A.7.2 [RIESGO] «la copia Kotlin de lo mecánico puede separarse de JS: los vectores compartidos son
// obligatorios»): el calendario por mensaje, el cupo por relé y los toques degradados (src/core/ruta/calendario.js, reles_puntos.js,
// contacto_ruta.js) dan lo que dicen tests/vectores/calendario.json; RutaCalendarioTest.kt prueba RutaCalendario.kt con el MISMO archivo.
// Uso: node calvectores.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const V = require('../vectores/calendario.json');
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
(async () => {
  const C = await importSrc('core/ruta/calendario.js'), R = await importSrc('core/ruta/contacto_ruta.js'), PU = await importSrc('core/ruta/reles_puntos.js');
  const fallos = [], chk = (fn, args, want, got) => { if (!eq(want, got)) fallos.push({ fn, args, want, got }); };
  V.espera.forEach(([b, n, r, w]) => chk('espera', [b, n, r], w, C.espera(b, n, r)));
  V.siguienteTrasFallo.forEach((c) => chk('siguienteTrasFallo', [c.tipo, c.n, c.usados, c.r], c.out, C.siguienteTrasFallo(c.tipo, c.n, c.usados, c.now, c.r)));
  (V.esperaNet || []).forEach(([t, a, r, w]) => chk('esperaNet', [t, a, r], w, C.esperaNet(t, a, r)));
  (V.esperaBle || []).forEach(([t, r, w]) => chk('esperaBle', [t, r], w, C.esperaBle(t, r)));
  // 14 E7a: el vector llega hasta el tope (bandeja n ≤ 9, escalón e ≤ 4) y JS y JVM leen el mismo archivo
  if (!(V.esperaOutbox && V.esperaOutbox.length >= 30 && V.esperaGrande && V.esperaGrande.length >= 18)) chk('E7a vectores', [], 'presentes', 'faltan');
  (V.esperaOutbox || []).forEach(([n, r, w]) => chk('esperaOutbox', [n, r], w, C.esperaOutbox(n, r)));
  (V.esperaGrande || []).forEach(([e, r, w]) => chk('esperaGrande', [e, r], w, C.esperaGrande(e, r)));
  // 14 E7b: pedido de clave, paquete del protocolo 2 y vuelta sin confirmar, del calendario común
  if (!(V.esperaKx && V.esperaKx.length >= 30 && V.esperaE1 && V.esperaE1.length >= 18 && V.esperaReenvio && V.esperaReenvio.length >= 24)) chk('E7b vectores', [], 'presentes', 'faltan');
  ['esperaKx', 'esperaE1', 'esperaReenvio'].forEach((f) => (V[f] || []).forEach(([n, r, w]) => chk(f, [n, r], w, typeof C[f] === 'function' ? C[f](n, r) : 'falta')));
  V.toqueAt.forEach(([g, i, w]) => { const t = C.toqueAt(g, i); chk('toqueAt', [g, i], w, t === Infinity ? -1 : t); });
  V.sinAckMs.forEach(([p, w]) => chk('sinAckMs', [p], w, C.sinAckMs(p)));
  (V.respaldoApunta || []).forEach(([o, l, e, w]) => chk('respaldoApunta', [o, l, e], w, C.respaldoApunta(o, l, e)));
  // F-17 S2: [n, now, r, usados, at] (suelo que se dobla + tope por hora); el vector debe traer casos con y sin tope
  if (!(V.respaldoReintentoAt && V.respaldoReintentoAt.length >= 8 && V.respaldoReintentoAt.every((c) => c.length === 5))) chk('F-17 S2 vectores', [], 'presentes', 'faltan');
  (V.respaldoReintentoAt || []).forEach(([n, now, rr, u, w]) => chk('respaldoReintentoAt', [n, now, rr, u], w, C.respaldoReintentoAt(n, now, rr, u)));
  V.cabeSobre.forEach((c) => chk('cabeSobre', [c.salidas], c.out, C.cabeSobre(c.salidas, c.now)));
  V.juntar.forEach((c) => chk('juntar', [c.lista.length], c.out, C.juntar(c.lista)));
  V.cupoPorMin.forEach(([l, n, w]) => chk('cupoPorMin', [l, n], w, PU.cupoPorMin(l, n)));
  V.toqueDegradado.forEach(([p, o, w]) => chk('toqueDegradado', [p, o], w, R.toqueDegradado(p, o)));
  V.tocar.forEach((c) => { const cr = R.nuevo('B'); cr.fcm = { tiene: c.tiene, degradado: c.degradado }; cr.despierto = c.despierto; chk('tocar', [c], c.out, R.tocar(cr, c.tipo, c.primero)); });
  const n = Object.keys(V).filter((k) => k !== '_').reduce((a, k) => a + V[k].length, 0);
  const r = { prueba: 'calvectores', vectores: n, fallos, resultado: fallos.length ? 'FALLO' : 'OK' };
  console.log('CALVECTORES ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('CALVECTORES ' + JSON.stringify({ prueba: 'calvectores', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
