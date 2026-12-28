// Videollamada por Bluetooth con video chico (dueño 27-12: «o es video o no es video»). Chromium de verdad (voz Opus y cámara de prueba), sin internet.
// APAGADO en la app (VIDEO_BT en voz_bt.js): aquí se enciende con window.NEXO_VIDEO_BT, menos en A.
//  F  el formato: voz y trozos de imagen en una escritura van y vuelven iguales; uno roto o cortado se descarta; si falta un trozo no se pinta hasta la
//     siguiente imagen completa, y se pide
//  A  apagado (como sale hoy): sin Wi-Fi ni internet no hay videollamada por Bluetooth, y no se anuncia
//  B  buena señal: imagen en los dos sentidos, a 8 por segundo o más, en binario; la voz con menos de 0,3 s y sin perderse; ninguna foto suelta
//  D  señal floja (~17 escrituras por segundo): o 5 imágenes por segundo o más, o se apaga y se dice; la voz con menos de 0,6 s
//  E  la señal se hunde: se apaga la imagen y se dice en los dos, y la voz sigue; al mejorar, la imagen vuelve sola
//  W  videollamada por Wi-Fi que se queda en Bluetooth y vuelve: sigue la imagen, y al volver el Wi-Fi, la de siempre
//  M  escrituras chicas (MTU 23): solo voz, como hoy
// Uso: node tests/sim/zona.js videobtchico.js (SALIDA_FOTO=<carpeta>: capturas)
'use strict';
const path = require('path'), fs = require('fs');
const { importSrc } = require('./srcmod'), { callHarness, waitFor, clickRowNamed, click, calls, sleep } = require('./callharness');
const buildDir = path.resolve(process.argv[2]), SALIDA = path.join(__dirname, 'last_logs_videobtchico.txt');

const mide = (page) => page.evaluate(() => {
  const bi = window.bleInterface, m = window.__m = { tx: {}, rx: {}, fotos: 0, vistas: [], notas: [] };
  const b0 = bi._sendBinaryNative.bind(bi); bi._sendBinaryNative = function (l, h, d, a) { const p = JSON.parse(h); if (p.type === 'vf') m.tx[p.k + p.s] = Date.now(); return b0(l, h, d, a); };
  const s0 = bi._sendMessageNative.bind(bi); bi._sendMessageNative = function (l, tx, x) { if (typeof tx === 'string' && tx.indexOf('{"type":"vf"') === 0) { const p = JSON.parse(tx); m.tx[(p.k || 'a') + p.s] = Date.now(); if (p.k === 's') m.fotos++; } return s0(l, tx, x); };
  const f0 = bi.calls.onFrame.bind(bi.calls); bi.calls.onFrame = function (p, v, b) { const k = (p.k || 'a') + p.s; if (!m.rx[k]) m.rx[k] = Date.now(); return f0(p, v, b); };
  let g = 0; setInterval(() => { const c = bi.calls, n = c.stats.gotV || 0; for (; g < n; g++) m.vistas.push(Date.now()); if (n < g) g = n;
    const t = Array.from(document.querySelectorAll('#nexo-call-screen *')).filter((e) => !e.children.length && e.offsetParent && /solo voz/.test(e.textContent)).map((e) => e.textContent).join('|'); if (t !== m.nota) { m.nota = t; m.notas.push([Date.now(), t]); } }, 20);
});
const lee = (page) => page.evaluate(() => { const c = window.bleInterface.calls, k = c.call; return Object.assign({ no: !!(k && k.btNo), lado: k && k.vbt ? k.vbt.lado() : 0, texto: k && k.vbt ? k.vbt.texto() : '', estado: k && k.state }, JSON.parse(JSON.stringify(window.__m))); });
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };
// lo que mandó `de` y le llegó a `a` entre dos horas: la voz va en los 'm' y en los 'a'
function sentido(de, a, t0, t9) {
  const ks = Object.keys(de.tx).filter((k) => (k[0] === 'm' || k[0] === 'a') && de.tx[k] >= t0 && de.tx[k] < t9 - 1500), lat = ks.filter((k) => a.rx[k]).map((k) => a.rx[k] - de.tx[k]);
  return { escrituras: ks.length, binario: ks.filter((k) => k[0] === 'm').length, perdidas: ks.length - lat.length, p95: pct(lat, 0.95), max: pct(lat, 1), img_s: +(a.vistas.filter((t) => t >= t0 && t < t9).length * 1000 / (t9 - t0)).toFixed(1), lado: de.lado };
}
async function caso(nombre, o, fn) {
  const n = { pace: [o.ms, o.ms], archivoDetras: true, wifi: o.wifi || null }; if (o.mtu) n.mtu = o.mtu;
  const H = await callHarness({ buildDir, names: ['A', 'B'], shots: '', nativo: { A: n, B: n }, sinReles: true }), out = { caso: nombre };
  const X = { H, ms: (v) => { ['A', 'B'].forEach((x) => { H.nat[x].opts.pace = [v, v]; }); }, ve: async (t0, t9) => { const A = await lee(H.P.A), B = await lee(H.P.B); return { AB: sentido(A, B, t0, t9), BA: sentido(B, A, t0, t9), A, B }; } };
  try {
    if (o.on !== false) for (const x of ['A', 'B']) await H.P[x].evaluate(() => { window.NEXO_VIDEO_BT = true; });
    out.par = await H.pair('A', 'B'); for (const x of ['A', 'B']) await mide(H.P[x]);
    if (o.wifi) out.wifi = await H.wifiAll();
    else out.lista = await waitFor(() => H.P.A.evaluate((nx) => window.bleInterface.calls.canCall(nx), H.id.B), 30000);
    await fn(X, out);
  } catch (e) { out.error = String(e && e.stack).slice(0, 500); }
  out.errores = H.logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 3);
  fs.appendFileSync(SALIDA, JSON.stringify(out) + '\n' + H.logs.join('\n') + '\n'); await H.close(); return out;
}
const dos = (v, f) => !!v && f(v.AB) && f(v.BA), corto = (v) => v && [v.AB, v.BA].map((x) => [x.img_s, x.lado, x.p95, x.max, x.perdidas, x.binario]);
async function llama(X, out) { out.conecta_s = await X.H.call('A', 'B', { voice: false }); if (out.conecta_s === null) throw new Error('no conecta'); }

const foto = async (X, n) => { if (process.env.SALIDA_FOTO) await X.H.P.A.screenshot({ path: path.join(process.env.SALIDA_FOTO, n + '.png') }); };
async function formato() {
  let V, M; try { V = await importSrc('ui/voz_bt.js'); M = await importSrc('ui/video_bt.js'); } catch (e) { return ['sin la pieza']; }
  if (!V.mezclaArma) return ['sin la pieza'];
  const mal = [], u = (n, k) => Uint8Array.from({ length: n }, (_, i) => (i * k + 1) & 255), eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const voz = u(90, 3), tz = [{ n: 65535, o: 0, total: 300, b: u(200, 5) }, { n: 65535, o: 200, total: 300, b: u(100, 7) }], b = V.mezclaArma(voz, tz), r = V.mezclaLee(b);
  if (!r || !eq(r.voz, voz) || r.trozos.length !== 2 || !r.trozos.every((p, i) => p.n === tz[i].n && p.o === tz[i].o && p.total === 300 && eq(p.b, tz[i].b))) mal.push('ida y vuelta');
  const sv = V.mezclaLee(V.mezclaArma(voz, [])); if (!sv || !eq(sv.voz, voz) || sv.trozos.length) mal.push('solo voz');
  for (const x of [null, new Uint8Array(0), u(2, 1), Uint8Array.from([2, 0, 0]), Uint8Array.from([1, 255, 255, 1]), b.slice(0, 97), Uint8Array.from([1, 0, 0, 0, 1, 0, 9, 0, 4, 1, 2])]) { let y = 'x'; try { y = V.mezclaLee(x); } catch (e) { y = 'error'; } if (y !== null) mal.push('no descarta ' + (x && x.length)); }
  const vistas = []; let pide = 0; const j = M.juntaVideoBt((q) => vistas.push(q[0] + ':' + q.length), () => { pide++; }), im = (n, key, l) => { const q = u(l, 9); q[0] = key; return { n, q }; }, t = (x, a, z) => ({ n: x.n, o: a, total: x.q.length, b: x.q.subarray(a, z) });
  const i1 = im(65535, 1, 50), i2 = im(0, 0, 40), i3 = im(1, 0, 40), i4 = im(2, 0, 30), i5 = im(3, 1, 60);
  j([t(i2, 0, 40)]); if (vistas.length || !pide) mal.push('pinta sin completa');
  j([t(i1, 0, 20)]); j([t(i1, 20, 50), t(im(0, 0, 40), 0, 40)]); if (vistas.join() !== '1:50,0:40') mal.push('en orden: ' + vistas);
  const p0 = pide; j([t(i3, 0, 10)]); j([t(i3, 20, 40)]); j([t(i4, 0, 30)]); if (vistas.length !== 2 || pide === p0) mal.push('falta un trozo y pinta');
  j([t(i5, 0, 60)]); if (vistas.length !== 3) mal.push('no vuelve con la completa');
  return mal;
}
(async () => {
  fs.writeFileSync(SALIDA, ''); const r = { formato: await formato() }; r.F = !r.formato.length;
  const [a, b, d] = await Promise.all([
    caso('A', { ms: 25, on: false }, async (X, out) => {
      out.anuncia = await X.H.P.A.evaluate(async () => { const c = window.bleInterface.calls; return c._btVideoOk ? c._btVideoOk(Array.from(window.bleInterface.getBLEContacts())[0].nexoId) : false; });
      await clickRowNamed(X.H.P.A, '#main-contacts-list .ble-contact-row', 'B'); await sleep(500); await click(X.H.P.A, '#nexo-video-btn'); await sleep(2500); out.uno = [(await calls(X.H.P.A)).uno, (await calls(X.H.P.B)).uno];
    }),
    caso('B', { ms: 25 }, async (X, out) => { await llama(X, out); await sleep(8000); const t0 = Date.now(); await sleep(10000); out.v = await X.ve(t0, Date.now()); await foto(X, 'con_imagen'); }),
    caso('D', { ms: 60 }, async (X, out) => { await llama(X, out); await sleep(15000); const t0 = Date.now(); await sleep(10000); out.v = await X.ve(t0, Date.now()); }),
  ]);
  const [e, w, m] = await Promise.all([
    caso('E', { ms: 25 }, async (X, out) => {
      await llama(X, out); await sleep(6000); X.ms(160);
      out.apaga_s = await waitFor(async () => { const v = await X.ve(0, 1); return v.A.no && v.B.no && /solo voz/.test(v.A.nota) && /solo voz/.test(v.B.nota); }, 30000);
      const t0 = Date.now(); await sleep(8000); out.solo_voz = await X.ve(t0, Date.now()); await foto(X, 'solo_voz'); out.nota = [out.solo_voz.A.nota, out.solo_voz.B.nota]; X.ms(25); const t1 = Date.now();
      out.vuelve_s = await waitFor(async () => { const v = await X.ve(Date.now() - 3000, Date.now()); return Date.now() - t1 > 3000 && v.AB.img_s >= 5 && v.BA.img_s >= 5 && !v.A.nota && !v.B.nota; }, 60000);
    }),
    caso('W', { ms: 25, wifi: 'casa' }, async (X, out) => {
      await llama(X, out); await sleep(6000); X.H.nat.A.setWifi(null); X.H.nat.B.setWifi(null); await sleep(9000); const t0 = Date.now(); await sleep(8000); out.bt = await X.ve(t0, Date.now());
      X.H.nat.A.setWifi('casa'); X.H.nat.B.setWifi('casa'); const t1 = Date.now(), v = (P) => P.evaluate((t) => { const x = window.__m.rx; return Object.keys(x).filter((k) => k[0] === 'v' && x[k] > t).length > 15; }, t1);
      out.vuelve_wifi_s = await waitFor(async () => (await v(X.H.P.A)) && (await v(X.H.P.B)), 60000);
    }),
    caso('M', { ms: 25, mtu: 23 }, async (X, out) => { await clickRowNamed(X.H.P.A, '#main-contacts-list .ble-contact-row', 'B'); await sleep(500); await click(X.H.P.A, '#nexo-video-btn'); await sleep(2500); out.uno = [(await calls(X.H.P.A)).uno, (await calls(X.H.P.B)).uno]; }),
  ]);
  const nada = (x) => !x.error && !(x.uno || ['x']).some(Boolean);
  r.A = nada(a) && a.anuncia === false; r.M = nada(m);
  r.B = dos(b.v, (x) => x.img_s >= 8 && x.p95 < 300 && x.perdidas <= 2 && x.binario > 50) && b.v.A.fotos + b.v.B.fotos === 0;
  r.D = dos(d.v, (x) => x.p95 < 600 && x.perdidas <= 2) && [['AB', 'A'], ['BA', 'B']].every(([k, q]) => d.v[k].img_s >= 5 || (d.v[q].no && d.v[k].img_s === 0));
  r.E = !e.error && e.apaga_s !== null && e.vuelve_s !== null && dos(e.solo_voz, (x) => x.img_s === 0 && x.escrituras > 10 && x.perdidas <= 5) && e.solo_voz.A.fotos + e.solo_voz.B.fotos === 0;
  r.nota = e.nota; r.E = r.E && (e.nota || []).every((x) => x.split('|').every((y) => y.split('solo voz').length === 2)); // una vez en cada letrero (hay dos: el que se ve sin imagen y el de encima del video)
  r.W = !w.error && dos(w.bt, (x) => x.img_s >= 5 && x.perdidas <= 5) && w.vuelve_wifi_s !== null;
  r.medidas = { B: corto(b.v), D: corto(d.v), D_no: d.v && [d.v.A.no, d.v.B.no], E: [e.apaga_s, e.vuelve_s, corto(e.solo_voz)], W: [corto(w.bt), w.vuelve_wifi_s], A: a.uno, M: m.uno };
  r.errores = [a, b, d, e, w, m].flatMap((x) => [x.error].concat(x.errores)).filter(Boolean).slice(0, 4);
  r.resultado = ['F', 'A', 'B', 'D', 'E', 'W', 'M'].every((k) => r[k] === true) && !r.errores.length ? 'OK' : 'FALLO';
  console.log('VIDEOBTCHICO ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})();
