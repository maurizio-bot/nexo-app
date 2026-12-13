// Vaivén BT c283↔c95d (diag. 3323 del dueño, privado diagnosticos.json: «medio_muerto corta el enlace cuando solo calla la APP del otro
// (nativo vivo, -54/-60 dBm) → al rehacer, MTU 517 y a los 2-3 s MTU_MINIMA 23 en el MISMO par (casi seguro del 2.º enlace)» → SIN_AVANCE →
// re-ruteo a internet 20→60→180 s). Sobre el gemelo de LinkFsm.kt (tests/sim/link_fsm.js, mismos vectores que LinkFsmTest.kt).
// Raíz que se prueba: la regla S8 (dupOf) da por «repetido» a CUALQUIER otra dirección del mismo contacto que esté montada, aunque NO
// haya probado nada (sin `lp` contestado) y tenga MTU 23. Con eso el enlace BUENO (verificado, MTU 517, callado porque su app duerme)
// pasa a preguntarse a los 3 s y UNA respuesta tardía (la radio está montando el 2.º enlace) lo corta como «medio muerto».
//  V1 el enlace verificado de 517 NO se corta por una respuesta tardía mientras el 2.º (sin verificar, MTU 23) se monta
//  V2 con la respuesta al fin, sigue LISTO por el de 517 (no por el de 23)
//  V0 control: sin 2.º enlace, la misma respuesta tardía (6,5 s) no corta (LP_FAILS 2: una tardía se tolera y se pregunta otra vez)
//  V3 contraprueba de S8: si el 2.º SÍ verificó (contestó su `lp`) y no es peor (517), el viejo callado se sigue cortando con una pregunta sin respuesta
//  V4 hermano: el 2.º verificó pero con MTU 23 (peor) → el de 517 callado NO se corta por S8 (se juzga con LP_FAILS como si no hubiera repetido)
// Uso: node vaivenbt.js
'use strict';
const { LinkFsm } = require('./link_fsm');
const NX = 'nxc283c283', ME = 'nxc95dc95d', A = 'AA:AA:AA:AA:C2:83', B = 'BB:BB:BB:BB:C2:84';
const r = { prueba: 'vaivenbt' }, fallos = [];
const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 300) : '')); };
const lps = (acts) => acts.filter((a) => a.t === 'lp');
const cuts = (acts) => acts.filter((a) => a.t === 'cut');

function montar(f, mac, mtu, t) {
  let acts = [];
  acts = acts.concat(f.seen(NX, mac, -55, false, t), f.dial(mac, NX, false, t + 10), f.connected('c', mac, t + 20), f.services(mac, true, t + 30),
    f.mtu('c', mac, mtu, t + 40), f.subscribed('c', mac, true, t + 50));
  return acts;
}
// el enlace bueno: montado y verificado (contesta su lp)
function bueno(f) {
  const a = montar(f, A, 517, 1000); const q = lps(a)[0];
  f.lpAck(A, q.id, 'ok', false, 1300); // su app duerme (aw 0): solo contesta el nativo
  return f;
}
function escenario(verificaElSegundo, sinSegundo, mtu2, aCalla) {
  const f = bueno(new LinkFsm(ME, 7));
  let t = 20000, all = [];
  if (!sinSegundo) {
  // a los 20 s aparece una 2.ª dirección del mismo contacto (otra dirección/papel) con MTU 23
  const a2 = montar(f, B, mtu2 || 23, t); all = all.concat(a2);
  if (verificaElSegundo) { const q2 = lps(a2)[0]; if (q2) all = all.concat(f.lpAck(B, q2.id, 'ok', false, t + 400)); }
  }
  // el reloj corre; la 1.ª pregunta al enlace bueno se contesta TARDE (6,5 s: la radio monta el 2.º) y las demás a tiempo; en V3 (aCalla) no se contestan
  const pend = new Map(); let nTarde = 0;
  for (t = 20100; t <= 50000; t += 100) {
    const acts = f.tick(t); all = all.concat(acts);
    lps(acts).filter((q) => q.mac.replace(/[^0-9a-f]/g, '') === A.toLowerCase().replace(/[^0-9a-f]/g, '')).forEach((q) => pend.set(q.id, t));
    // solo la PRIMERA pregunta llega tarde (mientras se monta el 2.º); las siguientes, en 0,5 s
    if (!aCalla) for (const [id, t0] of pend) if (t - t0 >= (nTarde ? 500 : 6500)) { all = all.concat(f.lpAck(A, id, 'ok', false, t)); pend.delete(id); nTarde++; }
    // el 2.º enlace contesta lo suyo a tiempo (si verificó)
    if (verificaElSegundo) lps(acts).filter((q) => q.mac.indexOf('c284') >= 0).forEach((q) => { all = all.concat(f.lpAck(B, q.id, 'ok', false, t + 50)); });
  }
  return { f, all };
}
const s0 = escenario(false, true);
ok('V0_control_sin_segundo_no_corta', cuts(s0.all).length === 0, JSON.stringify(cuts(s0.all)));
const s1 = escenario(false);
const cA = cuts(s1.all).filter((c) => c.mac.indexOf('c283') >= 0);
ok('V1_no_corta_el_bueno_por_un_repetido_sin_verificar', cA.length === 0, JSON.stringify(cA));
const sn = s1.f.snap(NX, 50000);
ok('V2_sigue_listo_por_el_de_517', !!sn && sn.ready === true && String(sn.link || '').indexOf('c283') >= 0, JSON.stringify(sn));
const s3 = escenario(true, false, 517, true);
const cA3 = cuts(s3.all).filter((c) => c.mac.indexOf('c283') >= 0);
ok('V3_S8_sigue_si_el_segundo_verifico', cA3.length >= 1, JSON.stringify(cuts(s3.all)));
const s4 = escenario(true, false, 23);
const cA4 = cuts(s4.all).filter((c) => c.mac.indexOf('c283') >= 0);
ok('V4_no_corta_el_de_517_por_uno_verificado_pero_peor', cA4.length === 0, JSON.stringify(cuts(s4.all)));
r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
console.log('VAIVENBT ' + JSON.stringify(r));
process.exit(fallos.length ? 1 : 0);
