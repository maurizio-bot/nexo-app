// F-251 (dueño 28-12, 3996): con internet a la vista, el botón de video decía «hace falta Wi-Fi o internet (por Bluetooth solo voz)». La voz va antes por
// Bluetooth que por relés, y con eso se decidía si HAY por dónde mandar la imagen. Dos teléfonos con Bluetooth e internet, sin Wi-Fi local; Chromium de verdad.
//  V  el botón de video llama, sin aviso, y la imagen llega en los dos sentidos (por la conexión directa, que se abre al contestar)
//  D  en una llamada de voz que ya va por la conexión directa, «Video» la pasa a videollamada
//  S  sin internet con él, solo Bluetooth: no se promete la imagen (con el video por Bluetooth apagado)
// Uso: node tests/sim/zona.js videobtnet.js
'use strict';
const path = require('path'), fs = require('fs');
const { callHarness, click, waitFor, clickRowNamed, calls, sleep } = require('./callharness');
const { NostrRelay } = require('./nostr_relay');
const LOG = path.join(__dirname, 'last_logs_videobtnet.txt');
let H = null; const r = {}, v = r.v = {};
(async () => {
  const rs = [new NostrRelay(), new NostrRelay()], reles = [await rs[0].start(), await rs[1].start()], sinWifi = { wifi: null };
  H = await callHarness({ buildDir: path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), names: ['A', 'B'], shots: '', reles, nativo: { A: sinWifi, B: sinWifi } });
  const { A, B } = H.P, b = H.id.B;
  for (const P of [A, B]) await P.evaluate(() => { window.NEXO_VIDEO_BT = false; window.__avisos = []; const mira = () => document.querySelectorAll('body *').forEach((e) => { if (!e.children.length && /hace falta Wi-Fi o internet/.test(e.textContent)) window.__avisos.push(e.textContent); }); setInterval(mira, 200); });
  await H.pair('A', 'B');
  const hechos = () => A.evaluate((b) => { const bi = window.bleInterface, c = bi.calls; return { bt: !!bi._bleReadyFor(b), net: !!bi._netLlego(b), camino: String(c._link(b) || '').split(':')[0] }; }, b);
  v.listo = await waitFor(async () => { const h = await hechos(); return h.bt && h.net; }, 40000); v.antes = await hechos(); v.porBT = !/^(lan|net|p2p)$/.test(v.antes.camino); // la voz iría por Bluetooth: el caso del dueño
  const contesta = async () => { await waitFor(() => B.evaluate(() => !!(window.bleInterface.calls.call && window.bleInterface.calls.call.state === 'ringing')), 12000); await click(B, '#nexo-call-screen .call-accept'); return waitFor(async () => (await calls(A)).uno === 'active' && (await calls(B)).uno === 'active', 12000); };
  const imagen = () => waitFor(async () => { const n = await Promise.all([A, B].map((P) => P.evaluate(() => { const c = window.bleInterface.calls; return c.call && c.call.video && c.p2p.ready(c.call.nx) ? c.call.media.stats().video.decoded || 0 : 0; }))); v.imagenes = n; return n.every((x) => x >= 10); }, 25000);
  await clickRowNamed(A, '#main-contacts-list .ble-contact-row', 'B'); await sleep(500); await click(A, '#nexo-video-btn'); await sleep(1200);
  v.llama = (await calls(A)).uno; v.aviso = await A.evaluate(() => window.__avisos[0] || '');
  if (v.llama) { v.contesta = await contesta(); v.tarda = await imagen(); } r.V = v.porBT && !v.aviso && v.contesta != null && v.tarda != null;
  await H.hangAll();
  v.voz = await H.call('A', 'B', { voice: true }); v.directa = await waitFor(() => A.evaluate((b) => window.bleInterface.calls.p2p.ready(b), b), 20000);
  v.pasa = await A.evaluate(() => window.bleInterface.calls.toVideo().then((x) => x, (e) => String(e && e.message))); await B.evaluate(() => { const c = window.bleInterface.calls.call; if (c && c.media && c.media.camera) c.media.camera(true); });
  v.llega = await waitFor(() => B.evaluate(() => { const c = window.bleInterface.calls.call; return !!c && c.video && (c.media.stats().video.decoded || 0) >= 10; }), 15000); r.D = v.directa !== null && v.pasa === true && v.llega !== null;
  await H.hangAll(); for (const x of rs) await x.stop(); v.sinNet = await waitFor(async () => { const h = await hechos(); return h.bt && !h.net; }, 60000); r.S = v.sinNet !== null && await A.evaluate((b) => window.bleInterface.calls.canVideo(b) === false && window.bleInterface.calls.canCall(b), b);
  v.fallos = H.logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 3); r.E = !v.fallos.length;
  console.log('VIDEOBTNET ' + JSON.stringify(r)); fs.writeFileSync(LOG, H.logs.join('\n')); await H.close(); process.exit(0);
})().catch((e) => { console.log('VIDEOBTNET ERROR ' + String(e && e.stack || e).slice(0, 600) + ' ' + JSON.stringify(r)); if (H) fs.writeFileSync(LOG, H.logs.join('\n')); process.exit(1); });
