// Videollamada por Bluetooth con video chico (dueño 27-12: «o es video o no es video»). Chromium de verdad (voz Opus y cámara de prueba), sin internet.
// Tal como sale la app (VIDEO_BT en voz_bt.js); solo A lo apaga, con window.NEXO_VIDEO_BT.
//  F  el formato: voz y trozos de imagen en una escritura van y vuelven iguales; uno roto o cortado se descarta; si falta un trozo no se pinta hasta la
//     siguiente imagen completa, y se pide
//  A  apagado a propósito: sin Wi-Fi ni internet no hay videollamada por Bluetooth, y no se anuncia
//  B  buena señal: imagen en los dos sentidos, a 8 por segundo o más, en binario; la voz con menos de 0,3 s y sin perderse; ninguna foto suelta
//     y el codificador del Wi-Fi, parado en los dos (gastaba batería para nada en quien contesta)
//  Z  teléfonos con Wi-Fi Aware que no se logran unir: el video chico va igual, y no se dice «Sin video»; pasar de voz a video también lo intenta
//  D  señal floja (~17 escrituras por segundo): o 5 imágenes por segundo o más, o se apaga y se dice; la voz con menos de 0,6 s
//  E  la señal se hunde: se apaga la imagen y se dice en los dos, y la voz sigue; al mejorar, la imagen vuelve sola
//  U  (dueño 28-12) mientras mi imagen no sale, ni mi recuadro ni la cámara encendida; al volver a caber vuelven solos, de una vez; si la persona apagó la
//     cámara, sigue apagada
//  I  solo un sentido va mal: quien sí manda sigue viendo su recuadro, y a cada uno se le dice la verdad de quién ve a quién
//  W  videollamada por Wi-Fi que se queda en Bluetooth y vuelve: sigue la imagen, y al volver el Wi-Fi, la de siempre
//  T  enlace que tarda según los bytes (la radio de verdad, no el simulador): con video, la voz no llega más tarde ni se suelta más que sola; donde no
//     caben las dos cosas, se apaga la imagen y no vuelve a cada rato
//  P  lo mismo en la app entera: escrituras que tardan por su tamaño
//  H  en la segunda llamada también hay imagen; tras una espera, lo primero que se pinta es una completa; si cae una de las dos conexiones Bluetooth, la
//     escritura sigue por la otra
//  C  (dueño 28-12) el marco de la pantalla: azul buena, amarillo no es la mejor, rojo antes de quitarse, sin parpadear; justo en el borde, y fuera sin imagen
//  M  escrituras chicas (MTU 23): solo voz, como hoy
// Uso: node tests/sim/zona.js videobtchico.js (SALIDA_FOTO=<carpeta>: capturas; para medir: SOLO_T=1, solo la tabla de T; CASOS=EP, solo esos; MIDE=15,47,90, tamaño e imágenes por segundo
//      con esos ms por escritura (el simulador suma 10: 40, 17 y 10 por segundo); CAMARA=<.mjpeg>: con una persona)
'use strict';
const path = require('path'), fs = require('fs');
const { importSrc } = require('./srcmod'), { callHarness, waitFor, clickRowNamed, click, calls, sleep } = require('./callharness');
const buildDir = path.resolve(process.argv[2]), SALIDA = path.join(__dirname, 'last_logs_videobtchico.txt');

const mide = (page) => page.evaluate(() => {
  const bi = window.bleInterface, m = window.__m = { pip: [], avisos: [], tx: {}, rx: {}, fotos: 0, ha: false, vistas: [], notas: [], aro: [] };
  const b0 = bi._sendBinaryNative.bind(bi); bi._sendBinaryNative = function (l, h, d, a) { const p = JSON.parse(h); if (p.type === 'vf') m.tx[p.k + p.s] = Date.now(); return b0(l, h, d, a); };
  const s0 = bi._sendMessageNative.bind(bi); bi._sendMessageNative = function (l, tx, x) { if (typeof tx === 'string' && tx.indexOf('{"type":"vf"') === 0) { const p = JSON.parse(tx); m.tx[(p.k || 'a') + p.s] = Date.now(); if (p.k === 's') m.fotos++; } return s0(l, tx, x); };
  const f0 = bi.calls.onFrame.bind(bi.calls); bi.calls.onFrame = function (p, v, b) { const k = (p.k || 'a') + p.s; if (!m.rx[k]) m.rx[k] = Date.now(); return f0(p, v, b); };
  window.addEventListener('nexo:callAviso', (e) => m.avisos.push(String((e.detail || {}).texto)));
  let g = 0; setInterval(() => { const c = bi.calls, n = c.stats.gotV || 0; for (; g < n; g++) m.vistas.push(Date.now()); if (n < g) g = n; if (c.call && c.call.btNo) m.ha = true; const lv = document.querySelector('#nexo-call-screen .call-local-video.nc-pip, #nexo-call-screen .call-local-video.nc-full'), ve = !!lv && getComputedStyle(lv).visibility === 'visible', ar = document.querySelector('#nexo-call-screen .nc-btaro'), co = ar && ar.offsetWidth ? ar.dataset.color : ''; if (co !== m.co) { m.co = co; m.aro.push([Date.now(), co]); if (co) { const p = ar.getBoundingClientRect(), q = document.querySelector('#nexo-call-screen').getBoundingClientRect(); m.cuadra = Math.abs(p.left - q.left) < 3 && Math.abs(p.top - q.top) < 3 && Math.abs(p.height - q.height) < 3; } } if (lv && m.pip[m.pip.length - 1] !== ve) m.pip.push(ve);
    const t = Array.from(document.querySelectorAll('#nexo-call-screen *')).filter((e) => !e.children.length && e.offsetParent && /solo voz|Señal débil/.test(e.textContent)).map((e) => e.textContent).join('|'); if (t !== m.nota) { m.nota = t; m.notas.push([Date.now(), t]); } }, 20);
});
const lee = (page) => page.evaluate(() => { const c = window.bleInterface.calls, k = c.call; return Object.assign({ camara: k && k.media ? ((k.media.stats().video || {}).track) : '', no: !!(k && k.btNo), lado: k && k.vbt ? k.vbt.lado() : 0, texto: k && k.vbt ? k.vbt.texto() : '', soltadas: ((k && k.vozBt && k.vozBt.soltadas) || 0) + ((k && k.vbt && k.vbt.soltadas) || 0), estado: k && k.state }, JSON.parse(JSON.stringify(window.__m))); });
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };
// lo que mandó `de` y le llegó a `a` entre dos horas: la voz va en los 'm' y en los 'a'
function sentido(de, a, t0, t9) {
  const ks = Object.keys(de.tx).filter((k) => (k[0] === 'm' || k[0] === 'a') && de.tx[k] >= t0 && de.tx[k] < t9 - 1500), lat = ks.filter((k) => a.rx[k]).map((k) => a.rx[k] - de.tx[k]);
  return { escrituras: ks.length, binario: ks.filter((k) => k[0] === 'm').length, perdidas: ks.length - lat.length, p95: pct(lat, 0.95), max: pct(lat, 1), img_s: +(a.vistas.filter((t) => t >= t0 && t < t9).length * 1000 / (t9 - t0)).toFixed(1), lado: de.lado };
}
async function caso(nombre, o, fn) {
  if (process.env.CASOS && nombre[0] !== 'X' && !process.env.CASOS.includes(nombre[0])) return { caso: nombre, error: 'sin correr', errores: [] };
  const n = { pace: [o.ms, o.ms], archivoDetras: true, wifi: o.wifi || null, paceKB: o.kb || 0 }; if (o.aware) Object.assign(n, { aware: true, awFail: true, retain: ['onPayloadReceived', 'onCaminoReceived'] }); if (o.mtu) n.mtu = o.mtu;
  const H = await callHarness({ buildDir, names: ['A', 'B'], shots: '', nativo: { A: n, B: n }, sinReles: true }), out = { caso: nombre };
  const X = { H, ms: (v) => { ['A', 'B'].forEach((x) => { H.nat[x].opts.pace = [v, v]; }); }, ve: async (t0, t9) => { const A = await lee(H.P.A), B = await lee(H.P.B); return { AB: sentido(A, B, t0, t9), BA: sentido(B, A, t0, t9), A, B }; } };
  try {
    if (o.on === false) for (const x of ['A', 'B']) await H.P[x].evaluate(() => { window.NEXO_VIDEO_BT = false; });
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

const foto = async (X, n, q) => { if (process.env.SALIDA_FOTO) await X.H.P[q || 'A'].screenshot({ path: path.join(process.env.SALIDA_FOTO, n + '.png') }); };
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
  const v2 = []; let p2 = 0, espera = false; const j2 = M.juntaVideoBt((q) => { if (espera) return false; v2.push(q[0]); }, () => { p2++; }), una = (n, key) => { const x = im(n, key, 30); j2([t(x, 0, 30)]); };
  una(1, 1); una(2, 0); espera = true; una(3, 0); espera = false; una(4, 0); una(5, 1); una(6, 0); if (v2.join() !== '1,0,1,0' || !p2) mal.push('tras una espera pinta sobre una vieja: ' + v2);
  return mal;
}
async function aros() { // reloj de mentira, por la pieza de verdad
  const M = await importSrc('ui/video_bt.js'), mal = []; if (!M.mideAro) return ['sin aros'];
  const pasa = (plan) => { const a = M.mideAro(), v = []; let now = 1e6, foto = 0; plan.forEach(([seg, fps, lado, justa]) => { for (const z = now + seg * 1000; now < z; now += 20) { if (fps && now - foto >= 1000 / fps) { foto = now; a.llega(now, lado, !!justa); } if (now % 1000 === 0) { const c = a.color(now); if (v[v.length - 1] !== c) v.push(c); } } }); return v.join(); };
  const igual = (n, plan, q) => { const v = pasa(plan); if (v !== q) mal.push(n + ': ' + v + ' en vez de ' + q); };
  igual('muy buena', [[20, 12, 144]], 'azul'); igual('buena en mediana', [[20, 10, 112]], 'azul'); igual('no es la mejor', [[20, 8, 80]], 'amarillo'); igual('baja, rojo y vuelve', [[8, 12, 144], [6, 8, 80], [4, 8, 80, true], [8, 8, 80], [8, 12, 144]], 'azul,amarillo,rojo,amarillo,azul');
  igual('un tropiezo de medio segundo no cambia nada', [[8, 12, 144], [0.5, 0, 0], [8, 12, 144]], 'azul'); igual('se corta', [[8, 12, 144], [2.5, 0, 0]], 'azul,rojo'); igual('una imagen suelta tras el corte no es azul', [[8, 12, 144], [4, 0, 0], [0.04, 25, 144], [2.9, 0, 0]], 'azul,rojo'); igual('vuelve de verdad', [[8, 12, 144], [4, 0, 0], [8, 12, 144]], 'azul,rojo,azul'); igual('va y viene cada 0,6 s', Array.from({ length: 20 }, (_, i) => [0.6, 10, i % 2 ? 144 : 80]), 'amarillo');
  return mal;
}
// [ms fijos por escritura, ms por KB]: 512 bytes tardan 25, 55, 85, 115 y 155 ms; la voz sola pide ~4 a 5,5 KB/s
const RADIOS = [[5, 40], [5, 100], [5, 160], [5, 220], [5, 300], [25, 0], [60, 0], [110, 0]];
async function radios() { // reloj de mentira: dos minutos de llamada, con y sin video, por la pieza de verdad
  const V = await importSrc('ui/voz_bt.js'), M = await importSrc('ui/video_bt.js'), reloj = Date.now, log = console.log, T0 = 1e6, tabla = [];
  const una = async (fijo, porKB, cam, corte) => { // corte: la cámara, apagada del segundo 40 al 60
    let now = T0, con = cam, libre = 0, i = 0, foto = 0, imgs = 0, completa = true; const q = [], lat = [], cambios = []; Date.now = () => now; console.log = () => {};
    const v = M.crearVideoBt({ cap: () => 400, camara: () => null, cambia: (a) => cambios.push([Math.round((now - T0) / 1000), a]), envia: (b) => {
      while (q.length && q[0].fin <= now) q.shift();
      const fin = Math.max(libre, now) + ((corte === 'mejora' && now < T0 + 30000) || (corte === 'vaiven' && Math.floor((now - T0) / 25000) % 2) ? 160 : fijo) + (b.length + 90) * porKB / 1024, m = V.mezclaLee(b); libre = fin; q.push({ t: now, fin });
      if (m.voz.length) { const p = V.leeVoz(m.voz, 0); p.tramas.forEach((_, k) => lat.push([now, fin - (T0 + (p.ini + k) * 20)])); }
      if (now > T0 + 30000) imgs += m.trozos.filter((x) => x.o + x.b.length === x.total).length;
      return Promise.resolve({ atraso: now - q[0].t });
    } });
    try {
      for (; now < T0 + 120000; now += 5) {
        con = cam && !(corte === true && now > T0 + 40000 && now < T0 + 60000);
        if (now % 40 === 0) { const k = [2, 3, 1, 2, 2][(now / 40) % 5]; v.voz(V.armaVoz(3, i, Array.from({ length: k }, () => new Uint8Array(42))), now); i += k; }
        if (now % 20 === 0) { v.toca(now); v.mira(now, con); const nv = M.NIVELES.find((x) => x.lado === v.lado()); if (con && !v.apagado() && now - foto >= 1000 / nv.fps && v.hueco()) { foto = now; v.imagen(new Uint8Array(completa ? 2200 : Math.round(v.kbps() * 125 / nv.fps))); completa = false; } if (!con || v.apagado() || (corte === 'pide' && (now === T0 + 1500 || now === T0 + 3000))) completa = true; }
        await null; await null; if (process.env.TRAZA === fijo + '+' + porKB && con && now % 1000 === 0 && now < T0 + 45000) fs.appendFileSync(SALIDA, `traza ${Math.round((now - T0) / 1000)}${v.texto()}\n`);
      }
    } finally { Date.now = reloj; console.log = log; }
    const l = lat.filter((x) => x[0] > T0 + 30000).map((x) => Math.round(x[1]));
    return { p95: pct(l, 0.95), max: pct(l, 1), soltadas: v.soltadas, img_s: +(imgs / 90).toFixed(1), lado: v.lado(), no: v.apagado(), cambios: cambios.length, cuando: cambios.map((x) => x[0] + (x[1] ? ' no' : ' sí')).join(', ') };
  };
  for (const [f, k] of RADIOS) { const sola = await una(f, k, false), con = await una(f, k, true); tabla.push({ radio: f + '+' + k, sola, con, bien: con.p95 <= sola.p95 + 100 && con.soltadas <= sola.soltadas + 25 && con.cambios <= 5 && (con.no || con.img_s >= 5) }); }
  const arr = await una(57, 0, true, 'pide'); tabla.push({ radio: '57+0, floja: arranca y no se apaga', sola: arr, con: arr, bien: arr.cambios === 0 && arr.img_s >= 5 }); // la primera imagen, completa (~2,2 KB), y otras dos que pide el otro al empezar
  for (const f of [57, 25]) { // la señal baja y sube cada 25 s (mala del 25 al 50 y del 75 al 100): cuánto tarda en volver cada vez, sin encender y apagar de más
    const w = await una(f, 0, true, 'vaiven'), si = w.cuando.split(', ').filter((x) => / sí/.test(x)).map((x) => parseInt(x, 10)), tarda = [50, 100].map((m) => (si.find((x) => x >= m) || 999) - m); tabla.push({ radio: 'sube y baja, ' + f + '+0: tarda en volver ' + tarda + ' s', sola: w, con: w, bien: w.cambios === 4 && tarda.every((x) => x <= 12) });
  }
  const me = await una(57, 0, true, 'mejora'); tabla.push({ radio: '160 y luego 57+0: la imagen vuelve', sola: me, con: me, bien: !me.no && me.cambios === 2 && me.img_s >= 4 });
  const c = await una(60, 0, true, true); tabla.push({ radio: '60+0, cámara apagada un rato', sola: c, con: c, bien: c.cambios === 0 });
  return tabla;
}
(async () => {
  fs.writeFileSync(SALIDA, ''); const r = { formato: await formato(), aros: await aros() }; r.F = !r.formato.length; if (process.env.SOLO_C) { console.log('VIDEOBTCHICO aros ' + JSON.stringify([r.formato, r.aros])); process.exit(r.aros.length ? 1 : 0); }
  r.radios = (await radios()).map((x) => [x.radio, x.bien ? 'bien' : 'MAL', 'sola ' + [x.sola.p95, x.sola.max, x.sola.soltadas], 'con ' + [x.con.p95, x.con.max, x.con.soltadas], x.con.img_s + '/s ' + (x.con.no ? 'apagado' : x.con.lado), 'cambios ' + x.con.cambios + ' ' + x.con.cuando].join(' · ')); r.T = r.radios.every((x) => / · bien · /.test(x));
  if (process.env.SOLO_T) { console.log('VIDEOBTCHICO radios\n' + r.radios.join('\n')); process.exit(r.T ? 0 : 1); }
  if (process.env.MIDE) {
    const l = await Promise.all(process.env.MIDE.split(',').map((ms) => caso('X' + ms, { ms: Number(ms) }, async (X, out) => { await llama(X, out); await sleep(14000); await foto(X, 'radio_' + ms); const t0 = Date.now(); await sleep(15000); out.v = await X.ve(t0, Date.now()); })));
    console.log('VIDEOBTCHICO medida [imágenes/s, lado, voz p95, voz máx, perdidas, binario]\n' + l.map((x) => x.caso + ' ' + (x.error || JSON.stringify(corto(x.v)) + ' voz soltada ' + [x.v.A.soltadas, x.v.B.soltadas] + ' ' + x.v.A.texto)).join('\n')); process.exit(0);
  }
  const [a, b, d] = await Promise.all([
    caso('A', { ms: 25, on: false }, async (X, out) => {
      out.anuncia = await X.H.P.A.evaluate(async () => { const c = window.bleInterface.calls; return c._btVideoOk ? c._btVideoOk(Array.from(window.bleInterface.getBLEContacts())[0].nexoId) : false; });
      await clickRowNamed(X.H.P.A, '#main-contacts-list .ble-contact-row', 'B'); await sleep(500); await click(X.H.P.A, '#nexo-video-btn'); await sleep(2500); out.uno = [(await calls(X.H.P.A)).uno, (await calls(X.H.P.B)).uno];
    }),
    caso('B', { ms: 25 }, async (X, out) => { await llama(X, out); await sleep(8000); const cod = () => Promise.all(['A', 'B'].map((x) => X.H.P[x].evaluate(() => window.bleInterface.calls.call.media.stats().video.sent))); const c0 = await cod(), t0 = Date.now(); await sleep(10000); out.cod = (await cod()).map((x, i) => x - c0[i]); out.v = await X.ve(t0, Date.now()); await foto(X, 'con_imagen'); out.tramas = await Promise.all(['A', 'B'].map((x) => X.H.P[x].evaluate(() => { const t = window.bleInterface.calls.stats.tx || {}; return [t.n || 0, t.faltan || 0]; }))); // el diagnóstico cuenta la voz que va junto a la imagen (S24 1-01: «faltan 170» y no faltaba ninguna)
      for (const x of ['A', 'B']) await X.H.P[x].evaluate(() => { window.__vbt = window.bleInterface.calls.call.vbt; }); await X.H.P.A.evaluate(() => window.bleInterface.calls.hangup()); await sleep(1500); out.tras_colgar = await Promise.all(['A', 'B'].map((x) => X.H.P[x].evaluate(() => [!!window.bleInterface.calls.call, window.__vbt.activo()]))); }), // F-279: el reloj del video seguía horas después de colgar
    caso('D', { ms: 60 }, async (X, out) => { await llama(X, out); await sleep(15000); const t0 = Date.now(); await sleep(10000); out.v = await X.ve(t0, Date.now()); }),
  ]);
  const [e, w, m] = await Promise.all([
    caso('E', { ms: 25 }, async (X, out) => {
      await llama(X, out); await sleep(8000); if (process.env.SALIDA_FOTO) await X.H.P.A.evaluate(() => document.querySelector('#nexo-call-screen').classList.remove('nc-hide')); await foto(X, 'aro_antes'); X.ms(160); const rojo = waitFor(() => X.H.P.A.evaluate(() => window.__m.co === 'rojo'), 30000).then(async (v) => { if (v !== null) await foto(X, 'aro_rojo'); });
      out.apaga_s = await waitFor(async () => { const v = await X.ve(0, 1); return v.A.no && v.B.no && /solo voz/.test(v.A.nota) && /solo voz/.test(v.B.nota); }, 30000);
      await rojo; await sleep(1500); /* la última imagen, aún en la cola */ const t0 = Date.now(); await sleep(8000); out.solo_voz = await X.ve(t0, Date.now()); await foto(X, 'solo_voz'); out.nota = [out.solo_voz.A.nota, out.solo_voz.B.nota]; X.ms(25); const t1 = Date.now();
      out.vuelve_s = await waitFor(async () => { const v = await X.ve(Date.now() - 3000, Date.now()); return Date.now() - t1 > 3000 && v.AB.img_s >= 5 && v.BA.img_s >= 5 && !v.A.nota && !v.B.nota; }, 60000); await foto(X, 'vuelven_los_dos');
    }),
    caso('W', { ms: 25, wifi: 'casa' }, async (X, out) => {
      await llama(X, out); await sleep(6000); X.H.nat.A.setWifi(null); X.H.nat.B.setWifi(null); await sleep(9000); const t0 = Date.now(); await sleep(8000); out.bt = await X.ve(t0, Date.now());
      X.H.nat.A.setWifi('casa'); X.H.nat.B.setWifi('casa'); const t1 = Date.now(), v = (P) => P.evaluate((t) => { const x = window.__m.rx; return Object.keys(x).filter((k) => k[0] === 'v' && x[k] > t).length > 15; }, t1);
      out.vuelve_wifi_s = await waitFor(async () => (await v(X.H.P.A)) && (await v(X.H.P.B)), 60000);
    }),
    caso('M', { ms: 25, mtu: 23 }, async (X, out) => { await clickRowNamed(X.H.P.A, '#main-contacts-list .ble-contact-row', 'B'); await sleep(500); await click(X.H.P.A, '#nexo-video-btn'); await sleep(2500); out.uno = [(await calls(X.H.P.A)).uno, (await calls(X.H.P.B)).uno]; }),
  ]), [p, p0] = await Promise.all([ // de a pocas llamadas a la vez: con seis, en la máquina del CI no da el procesador y las imágenes salían a 1 por segundo
    caso('P', { ms: 1, kb: 220 }, async (X, out) => { await llama(X, out); out.va = []; for (let i = 0; i < 12; i++) { const A = await lee(X.H.P.A); out.va.push([A.soltadas, A.texto.replace(/^, video por Bluetooth: /, '').slice(0, 95)]); await sleep(1000); } const t0 = Date.now(); await sleep(12000); out.v = await X.ve(t0, Date.now()); }),
    caso('P0', { ms: 1, kb: 220 }, async (X, out) => { out.conecta_s = await X.H.call('A', 'B', { voice: true }); await sleep(12000); const t0 = Date.now(); await sleep(12000); out.v = await X.ve(t0, Date.now()); }), // la misma radio, llamada de voz: la vara
  ]);
  const recuadro = (v) => v.pip[v.pip.length - 1];
  const [h, u, i1] = await Promise.all([
    caso('H', { ms: 25 }, async (X, out) => {
      await X.H.P.A.evaluate(() => { window.bleInterface.calls.lane = 2; }); await llama(X, out); await waitFor(async () => { const n = Date.now(), v = await X.ve(n - 3000, n); return v.AB.img_s >= 5 && v.BA.img_s >= 5; }, 60000); let t0 = Date.now(); await sleep(5000); out.v = await X.ve(t0, Date.now());
      await X.H.P.A.evaluate(() => { const c = window.bleInterface.calls, m = c.call.media, p = m.playVideo.bind(m); window.__pinta = []; c.hold(true); setTimeout(() => { m.playVideo = (b) => { window.__pinta.push(b[0]); return p(b); }; c.hold(false); }, 4000); });
      out.vuelve = await waitFor(() => X.H.P.A.evaluate(() => window.__pinta.length > 8), 15000); out.primera = await X.H.P.A.evaluate(() => window.__pinta[0]);
      out.otra = await X.H.P.A.evaluate(async () => { const bi = window.bleInterface, m = 'DE:AD:00:00:00:01', nx = bi.calls.call.nx; bi._remapDevice(m, nx, 'prueba'); bi._macToNexoId.set(m.toLowerCase(), nx); bi._macToNexoId.set(m, nx); try { const r = await bi._sendBinaryNative(m, '{"v":2,"type":"vf","c":"x","s":1,"k":"m"}', 'AAAA', true); return !!r.sent; } catch (e) { return e.code || e.message; } });
    }),
    caso('U', { ms: 25 }, async (X, out) => {
      await llama(X, out); await sleep(6000); X.ms(160); const los = async () => [await lee(X.H.P.A), await lee(X.H.P.B)];
      out.fuera = await waitFor(async () => (await los()).every((v) => v.no && !recuadro(v) && v.camara === 'no'), 30000); await sleep(3000); await foto(X, 'recuadro_fuera'); out.ella = (await los()).map((v) => [v.no, recuadro(v), v.camara]);
      await X.H.P.B.evaluate(() => window.bleInterface.calls.camera(false)); X.ms(25); const tm = Date.now(); out.sigue = []; (async () => { while (!out.vuelve) { const l = await los().catch(() => null); if (!l) break; out.sigue.push([Math.round((Date.now() - tm) / 100) / 10, l.map((v) => (v.no ? 'no ' : 'sí ') + v.texto.replace(/^.*sitio/, 'sitio').replace(/ tramas de voz por escritura, imagen hasta el/, 't'))].join(' ')); await sleep(1000); } })();
      out.vuelve = await waitFor(async () => { const [v, w1] = await los(); return !v.no && !w1.no && recuadro(v) && v.camara === 'viva'; }, 90000); await sleep(3000); const t0 = Date.now(); await sleep(4000); out.v = await X.ve(t0, Date.now()); await foto(X, 'recuadro_vuelve'); await foto(X, 'recuadro_vuelve_otro', 'B');
      const [a1, b1] = await los(); out.fin = [a1.pip, a1.camara, b1.no, recuadro(b1), b1.camara];
    }),
    caso('I', { ms: 25 }, async (X, out) => {
      await llama(X, out); await sleep(6000); X.H.nat.B.opts.pace = [160, 160]; out.fuera = await waitFor(async () => (await lee(X.H.P.B)).no, 30000); await sleep(4000); const t0 = Date.now(); await sleep(4000); out.v = await X.ve(t0, Date.now());
      await foto(X, 'un_sentido_quien_manda'); await foto(X, 'un_sentido_quien_no', 'B'); out.fin = [recuadro(out.v.A), out.v.A.camara, recuadro(out.v.B), out.v.B.camara]; out.dice = [out.v.A.nota, await X.H.P.B.evaluate(() => Array.from(document.querySelectorAll('#nexo-call-screen .nc-warnbar, #nexo-call-screen .call-note')).map((e) => e.textContent).join('|'))];
    }),
  ]);
  const z = await caso('Z', { ms: 25, aware: true }, async (X, out) => { // solo, cuando acaban los demás
    const nx = X.H.id.B;
    await llama(X, out); await sleep(12000); const t0 = Date.now(); await sleep(6000); out.v = await X.ve(t0, Date.now()); out.sale = Object.keys(await X.H.P.A.evaluate(() => window.bleInterface.caminos.enlace.failUntil)).length; // lo intentó y no pudo
    await X.H.hangAll(); await sleep(2500); await X.H.P.A.evaluate(() => { const e = window.bleInterface.caminos.enlace, p = e.paraVideo.bind(e); window.__pv = 0; e.paraVideo = (n) => { window.__pv++; return p(n); }; });
    out.conecta2 = await X.H.call('A', 'B', { voice: true }); await sleep(1000); await waitFor(() => X.H.P.A.evaluate((n) => window.bleInterface.calls.videoAbriendo(n), nx), 20000); await X.H.P.A.evaluate(() => window.bleInterface.calls.toVideo()); await sleep(500); out.intenta = await X.H.P.A.evaluate(() => window.__pv);
  });
  const nada = (x) => !x.error && !(x.uno || ['x']).some(Boolean);
  r.A = nada(a) && a.anuncia === false; r.M = nada(m);
  r.B = b.tramas && b.tramas.every((t) => t[0] > 500 && t[1] <= 10) && dos(b.v, (x) => x.img_s >= 8 && x.p95 < 300 && x.perdidas <= 2 && x.binario > 50) && b.v.A.fotos + b.v.B.fotos === 0 && b.cod.every((x) => x === 0) && String(b.tras_colgar) === 'false,false,false,false';
  r.D = dos(d.v, (x) => x.p95 < 600 && x.perdidas <= 2) && [['AB', 'A'], ['BA', 'B']].every(([k, q]) => d.v[k].img_s >= 5 || d.v[q].ha);
  r.E = !e.error && e.apaga_s !== null && e.vuelve_s !== null && dos(e.solo_voz, (x) => x.img_s === 0 && x.escrituras > 10 && x.perdidas <= 5) && e.solo_voz.A.fotos + e.solo_voz.B.fotos === 0;
  r.nota = e.nota; r.E = r.E && (e.nota || []).every((x) => x.split('|').every((y) => y.split('solo voz').length === 2)); // una vez en cada letrero (hay dos: el que se ve sin imagen y el de encima del video)
  const col = (x, q) => (((x.v || x.solo_voz || {})[q] || {}).aro || []).map((y) => y[1]); // los colores que se vieron, en orden
  r.colores = { B: ['A', 'B'].map((q) => col(b, q)), D: ['A', 'B'].map((q) => col(d, q)), E: ['A', 'B'].map((q) => col(e, q)), cuadra: b.v && [b.v.A.cuadra, b.v.B.cuadra] };
  r.C = !r.aros.length && ['A', 'B'].every((q) => b.v && b.v[q].cuadra === true && col(b, q).length <= 6 && col(b, q).some((x) => x === 'azul' || x === 'amarillo') && /rojo,$/.test(col(e, q).join()));
  r.W = !w.error && dos(w.bt, (x) => x.img_s >= 5 && x.perdidas <= 5) && w.vuelve_wifi_s !== null;
  r.U = u.fuera !== null && u.vuelve !== null && u.vuelve < 25 && !!u.v && u.v.AB.img_s >= 5 && JSON.stringify(u.fin) === '[[true,false,true],"viva",false,false,"no"]';
  r.I = i1.fuera !== null && /no ves a B, pero B sí te ve/.test((i1.dice || [])[0]) && !/solo voz/.test((i1.dice || []).join()) && /A no te ve por ahora/.test((i1.dice || [])[1]) && !!i1.v && i1.v.AB.img_s >= 5 && i1.v.BA.img_s === 0 && JSON.stringify(i1.fin) === '[true,"viva",false,"no"]';
  r.Z = z.sale > 0 && z.intenta > 0 && dos(z.v, (x) => x.img_s >= 5) && !z.v.A.avisos.length && !z.v.B.avisos.length;
  r.P = dos(p.v, (x) => x.perdidas <= 2) && dos(p0.v, () => true) && ['AB', 'BA'].every((k) => p.v[k].p95 <= p0.v[k].p95 + 150) && p.v.A.soltadas + p.v.B.soltadas <= p0.v.A.soltadas + p0.v.B.soltadas + 120; // la voz sola suelta de 60 a 184 según la corrida (enlace al límite); lo fino lo mira T, sin azar
  r.H = dos(h.v, (x) => x.img_s >= 5) && h.vuelve !== null && h.primera === 1 && h.otra === true;
  r.medidas = { tramas: b.tramas, U: [u.fuera, u.ella, u.vuelve, u.fin], I: [i1.fuera, i1.fin, i1.dice, corto(i1.v)], cod: b.cod, Z: [z.sale, z.intenta, z.v && z.v.A.avisos, corto(z.v)], H: [corto(h.v), h.vuelve, h.primera, h.otra], P: [corto(p.v), p.v && [p.v.A.soltadas, p.v.B.soltadas], 'sola', corto(p0.v), p0.v && [p0.v.A.soltadas, p0.v.B.soltadas]], B: corto(b.v), D: corto(d.v), D_no: d.v && [d.v.A.no, d.v.B.no], E: [e.apaga_s, e.vuelve_s, corto(e.solo_voz)], W: [corto(w.bt), w.vuelve_wifi_s], A: a.uno, M: m.uno };
  r.errores = [a, b, d, e, w, m, p, h, z, u, i1].flatMap((x) => [x.error].concat(x.errores)).filter(Boolean).slice(0, 4);
  r.resultado = ['F', 'C', 'A', 'B', 'D', 'E', 'W', 'M', 'T', 'P', 'H', 'Z', 'U', 'I'].every((k) => r[k] === true) && !r.errores.length ? 'OK' : 'FALLO';
  console.log('VIDEOBTCHICO ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})();
