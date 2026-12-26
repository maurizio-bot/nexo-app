// F-193: «el Bluetooth de un contacto deja de responder», cinco avisos en un día. El CONGELADO (2 a 10 min sin llamarlo) se gana con tres «medio muerto»
// en 10 min: su radio acepta y su app no contesta. Aquí, lo que NO prueba eso: otra conexión con él está contestando, un solo silencio visto por dos
// conexiones, o que el dormido fui yo. Máquina de verdad (gemelo link_core.js) y reloj de mentira: nada depende del reloj ni del azar.
'use strict';
const { LinkCore } = require('./link_core.js');
const YO = 'nxaaaaaaaa', B = 'nxbbbbbbbb', M = (i) => 'aabbccddee' + String(10 + i);
const up = (mac) => ({ mac, connected: true, subscribed: true, mtu: 247, coded: false, nx: B }), conn = (mac) => ({ ...up(mac), subscribed: false });

function nueva() {
  const f = new LinkCore(YO, 0, () => 0.5); let now = 1000; const cortes = []; let c = [], s = []; const mudas = new Set();
  const haz = (outs) => { for (const o of outs || []) {
    if (o.t === 'lp' && !mudas.has(o.mac)) { const id = o.id, mac = o.mac; now += 50; haz(f.lpAck(mac, id, 'ok', true, now)); }
    if (o.t === 'cut') { cortes.push(o.why); c = c.filter((x) => x.mac !== o.mac); s = s.filter((x) => x.mac !== o.mac); now += 20; haz(f.sync(c, s, now)); }
  } };
  const pon = (cc, ss) => { c = cc; s = ss; haz(f.sync(c, s, now)); };
  // el reloj normal: cada aviso a su hora
  const pasa = (ms) => { const fin = now + ms; for (let k = 0; k < 5000; k++) { const w = f.nextWake(); if (!(w > 0) || w > fin) break; now = Math.max(now + 1, w); haz(f.tick(now)); } now = Math.max(now, fin); };
  // el teléfono dormido: nada corre en `ms` y al despertar vence todo de golpe
  const duerme = (ms) => { now += ms; haz(f.tick(now)); };
  haz(f.setWants('app', [{ nx: B, prio: 3 }], now, 0));
  return { f, pon, pasa, duerme, mudas, cortes, get c() { return c; }, get s() { return s; }, sinServicio: (mac) => haz(f.services(mac, false, now)), ve: () => haz(f.seen(B, M(0), -60, false, now)), info: () => { const x = f.snap(B, now); return { congelado: x.frozenUntil > 0, fallos: x.fails }; } };
}
const r = {}, fallos = []; const exige = (n, ok, x) => { r[n] = x; if (!ok) fallos.push(n); };

// 1. dos conexiones con él; la nueva no contesta, la otra sí, tres veces: está vivo, no se congela
{ const t = nueva(); t.pon([], [up(M(1))]); t.pasa(3000);
  for (let i = 0; i < 3; i++) { t.mudas.add(M(2 + i)); t.pon([], [up(M(1)), up(M(2 + i))]); t.pasa(8000); }
  exige('otra_contesta', t.cortes.length === 3 && t.s.length === 1 && !t.info().congelado && t.info().fallos === 0, { ...t.info(), cortes: t.cortes }); }
// 2. la que abrí yo se queda a medias mientras él ya entró por la suya
{ const t = nueva(); t.pon([], [up(M(1))]); t.pasa(3000);
  for (let i = 0; i < 3; i++) { t.pon([conn(M(2 + i))], [up(M(1))]); t.pasa(20000); }
  exige('a_medias_con_otra', t.cortes.length === 3 && !t.info().congelado && t.info().fallos === 0, { ...t.info(), cortes: t.cortes }); }
// 3. un solo silencio suyo con dos conexiones es UN fallo, no dos
{ const t = nueva(); t.pon([], [up(M(1)), up(M(2))]); t.pasa(3000); t.mudas.add(M(1)); t.mudas.add(M(2)); t.pasa(40000);
  exige('un_silencio_un_fallo', t.cortes.length === 2 && t.info().fallos === 1, { ...t.info(), cortes: t.cortes }); }
// 4. el dormido fui yo: conectó, me dormí un minuto y al despertar el plazo estaba vencido. Se le da otra vez el plazo; si entonces no termina, sí cuenta
{ const t = nueva();
  for (let i = 0; i < 3; i++) { t.pon([conn(M(1 + i))], []); t.duerme(60000); exige('dormido_yo_no_corta_' + i, t.c.length === 1, t.cortes.length); t.pon([up(M(1 + i))], []); t.pasa(2000); t.pon([], []); t.pasa(1000); }
  exige('dormido_yo', !t.cortes.length && !t.info().congelado, { ...t.info(), cortes: t.cortes });
  const u = nueva(); u.pon([conn(M(1))], []); u.duerme(60000); u.pasa(6100); exige('dormido_yo_y_no_termina', u.cortes.length === 1 && u.info().fallos === 1, { ...u.info(), cortes: u.cortes });
  // y si me vuelvo a dormir en el segundo plazo, se corta, pero no es prueba contra él
  const w = nueva(); for (let i = 0; i < 3; i++) { w.pon([conn(M(1 + i))], []); w.duerme(60000); w.duerme(60000); } exige('dormido_yo_dos_veces', w.cortes.length === 3 && !w.info().congelado, { ...w.info(), cortes: w.cortes }); }
// 5. lo de siempre no cambia: su app no contesta de verdad, tres veces → congelado (por los dos caminos)
{ const t = nueva(); for (let i = 0; i < 3; i++) { t.mudas.add(M(1 + i)); t.pon([], [up(M(1 + i))]); t.pasa(30000); } exige('mudo_de_verdad', t.info().congelado, { ...t.info(), cortes: t.cortes });
  const u = nueva(); for (let i = 0; i < 3; i++) { u.pon([conn(M(1 + i))], []); u.pasa(6500); } exige('a_medias_de_verdad', u.info().congelado, { ...u.info(), cortes: u.cortes }); }
// 6. su app muerta de verdad y mi teléfono corriendo a ratos (Doze: todo plazo vence tarde): las gracias se acaban y sigue congelando. Si llega a estar
// listo, vuelven a empezar
{ const t = nueva(); let k = 0; for (; k < 12 && !t.info().congelado; k++) { t.pon([conn(M(k))], []); t.duerme(60000); if (t.c.length) t.duerme(60000); }
  exige('muerto_y_yo_a_ratos', t.info().congelado && k <= 6, { ...t.info(), conexiones: k });
  const u = nueva(); for (let i = 0; i < 8; i++) { u.pon([conn(M(i))], []); u.duerme(60000); u.pon([up(M(i))], []); u.pasa(2000); u.pon([], []); u.pasa(1000); }
  exige('listo_devuelve_las_gracias', !u.cortes.length && !u.info().congelado, { ...u.info(), cortes: u.cortes }); }
// 7. él contesta por la misma dirección con el otro papel (su llamada, lista) y la mía por ella se queda a medias: su app vive
{ const t = nueva(); for (let i = 0; i < 3; i++) { t.pon([], [up(M(i))]); t.pasa(1000); t.pon([conn(M(i))], [up(M(i))]); t.pasa(8000); }
  exige('otro_papel_contesta', !t.info().congelado, { ...t.info(), cortes: t.cortes }); }
// 8. «no tiene el servicio» se sigue apuntando aunque otra conexión esté lista: tiene su propia pausa y no congela
{ const t = nueva(); t.pon([], [up(M(1))]); t.pasa(3000); t.pon([conn(M(2))], [up(M(1))]); t.sinServicio(M(2)); t.pasa(8000);
  exige('sin_servicio_cuenta', t.info().fallos === 1, { ...t.info(), cortes: t.cortes }); }
console.log('CONGELADOFALSO ' + JSON.stringify({ ok: !fallos.length, fallos, r }));
process.exit(fallos.length ? 1 : 0);
