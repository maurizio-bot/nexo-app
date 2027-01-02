// F-19 (dato del 19-11): videollamada: cuando se cambia de red la imagen se quedaba parada con errores al decodificar. La app real (dist) en dos teléfonos
// en el mismo Wi-Fi y con Bluetooth; cámara falsa numerada (la primera imagen y las que se piden van completas, como call_media.js):
//  I1  el Wi-Fi empeora (la voz pasa a Bluetooth, sin imagen) y vuelve: la primera imagen que le llega a B por el camino nuevo es completa;
//  I2  una imagen que llega tarde, después de las siguientes, no se decodifica: a B siempre en orden;
//  I3  se pierden 20 seguidas: A recibe el pedido de una completa en ≤ 1 s.
// F-232 (diagnóstico del dueño 27-12: videollamada directa de 37 min con 57 y 116 fallos al decodificar y casi nada de voz perdida). Una imagen va en
// varios trozos: con uno que se pierda no llega entera, y con UNA que falte el decodificador de VP8 falla en la siguiente (medido en Chromium):
//  I4  se pierde una suelta, seis veces: a B le llegan todas, en orden y sin parones, y no hace falta ninguna completa;
//  I5  se pierde una y también las veces que se vuelve a mandar: a B no le llega ninguna que se apoye en ella hasta la completa, en ≤ 1 s.
//  I7  (S24 y S23 1-01: la imagen parada 3 s, dos veces) el Wi-Fi deja de pasar sin cerrarse y hay conexión directa lista: la imagen sigue por ella en ≤ 1,9 s,
//      y con el Wi-Fi bien y tropiezos de 800 ms no cambia de camino ni una vez.
//  I6  llega un número de imagen disparatado (o que no es un número): no congela la app ni un momento.
// Uso: node imagencamino.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, supervisionMs: 3000, noTor: true, wifi: 'casa' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const media = { played: [], fotos: [], pedidas: [] };
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.NEXO_NET_RELAYS = []; win.NEXO_SPARE_RELAYS = []; win.NEXO_OWN_RELAYS = []; win.NEXO_CALL_RING_MS = 30000;
      // micrófono falso: un paquete de voz cada 100 ms
      win.NEXO_callMediaFactory = (o) => {
        let t = null, n = 0, v = null, nv = 0, clave = true;
        return {
          opts: o,
          start() { v = setInterval(() => { const x = new Uint8Array(6); x[0] = clave ? 1 : 0; clave = false; x[1] = (nv >> 8) & 255; x[2] = nv & 255; nv++; if (o.onVideoPacket) o.onVideoPacket(x); }, 66); t = setInterval(() => { const f = new Uint8Array(42); f[0] = name.charCodeAt(0); f[1] = (n >> 8) & 255; f[2] = n & 255; f.fill(0x5a, 3); n++; const p = new Uint8Array(4 + f.length); p[0] = 1; p[1] = 1; p[2] = 0; p[3] = f.length; p.set(f, 4); o.onPacket(p); }, 100); return Promise.resolve({ codec: 'opus', video: false }); },
          play(bytes) { if (bytes.length > 6) media.played.push(Date.now()); },
          playVideo(b) { media.fotos.push({ t: Date.now(), n: b[1] * 256 + b[2], k: b[0] === 1 }); }, mute() {}, requestKey() { clave = true; media.pedidas.push(Date.now()); }, remoteLive() { return true; },
          stop() { clearInterval(t); clearInterval(v); t = null; }
        };
      };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  // por qué camino sale cada trama de voz (vf): 'lan', 'net', 'p2p' o 'ble'
  const via = [];
  const bi = win.bleInterface, orig = bi._sendMessageNative.bind(bi);
  const ctl = { tarde: 0, pierde: 0, nunca: 0, esa: null, mudo: false };
  bi._sendMessageNative = function (dev, txt) {
    if (typeof txt === 'string' && txt.indexOf('"type":"vf"') >= 0) {
      const foto = /"k":"v"/.test(txt); if (ctl.mudo && /^lan:/.test(String(dev))) return Promise.resolve({ sent: true }); // I7: el Wi-Fi no pasa nada y nadie lo dice
      if (!foto) { const d = String(dev); via.push({ t: Date.now(), k: /^lan:/.test(d) ? 'lan' : /^net:/.test(d) ? 'net' : /^p2p:/.test(d) ? 'p2p' : 'ble' }); }
      // el camino, no la app: una imagen que tarda 400 ms más que las demás, o que se pierde
      if (foto && ctl.nunca) { const s = /"s":(\d+)/.exec(txt)[1]; if (ctl.esa === null) ctl.esa = s; if (ctl.esa === s) return Promise.resolve({ sent: true }); }
      if (foto && ctl.pierde > 0) { ctl.pierde--; return Promise.resolve({ sent: true }); }
      if (foto && ctl.tarde > 0) { ctl.tarde--; return sleep(400).then(() => orig(dev, txt)); }
    }
    return orig.apply(null, arguments);
  };
  return { name, native, win, media, via, ctl };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 100 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
// el camino de las últimas tramas de voz (las de los últimos 1,5 s): el que más salió
const camino = (p) => { const now = Date.now(), c = {}; p.via.filter((v) => now - v.t < 1500).forEach((v) => { c[v.k] = (c[v.k] || 0) + 1; }); return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || null; };

(async () => {
  const r = { prueba: 'imagencamino', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, opts)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, opts));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idB = B.win.bleInterface.localNexoId.toLowerCase(), idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const ok = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  await sleep(800);
  await openChatWith(A, 'B'); await sendText(A, 'hola B'); await sleep(2500);
  const keyOf = (p, n) => !!(p.win.vaultLoadContacts().find((c) => c.name === n) || {}).publicKey;
  for (let i = 0; i < 40 && !(keyOf(A, 'B') && keyOf(B, 'A')); i++) await sleep(500);
  await closeChat(A);
  r.empareja = ok;
  r.wifi_s = await waitFor(() => !!(A.win.bleInterface.lan && A.win.bleInterface.lan.canReach(idB) && B.win.bleInterface.lan && B.win.bleInterface.lan.canReach(idA)), 40000);
  await sleep(3000);
  // A llama a B
  await openChatWith(A, 'B');
  click(A.win, A.win.document.getElementById('nexo-video-btn'));
  r.suena_s = await waitFor(() => { const c = B.win.bleInterface.calls.call; return c && c.state === 'ringing'; }, 20000);
  click(B.win, B.win.document.querySelector('#nexo-call-screen .call-accept'));
  r.en_llamada_s = await waitFor(() => { const a = A.win.bleInterface.calls.call, b = B.win.bleInterface.calls.call; return a && b && a.state === 'active' && b.state === 'active'; }, 20000);
  await sleep(4000);
  r.camino_inicio = camino(A);
  r.llega_imagen_s = await waitFor(() => B.media.fotos.length > 10, 20000);
  // I2: tres veces, una imagen con 400 ms de retraso
  const enOrden = (l) => l.every((x, i) => !i || x.n > l[i - 1].n);
  let desde = B.media.fotos.length;
  for (let i = 0; i < 3; i++) { A.ctl.tarde = 1; await sleep(1200); }
  r.I2_en_orden = enOrden(B.media.fotos.slice(desde)) && B.media.fotos.length - desde > 30;
  // I4: seis imágenes sueltas perdidas, una cada segundo
  await sleep(1500); desde = B.media.fotos.length; const p4 = A.media.pedidas.length;
  for (let i = 0; i < 6; i++) { A.ctl.pierde = 1; await sleep(1000); }
  { const l = B.media.fotos.slice(desde - 1); let huecos = 0, paron = 0; l.forEach((x, i) => { if (i) { huecos += x.n - l[i - 1].n - 1; paron = Math.max(paron, x.t - l[i - 1].t); } }); r.I4 = { imagenes: l.length, faltan: huecos, en_orden: enOrden(l), paron_ms: paron, pedidas: A.media.pedidas.length - p4 }; }
  // I5: una que no llega nunca
  await sleep(500); desde = B.media.fotos.length; const p5 = A.media.pedidas.length; A.ctl.esa = null; A.ctl.nunca = 1; const tI5 = Date.now(); await sleep(2500); A.ctl.nunca = 0;
  { const l = B.media.fotos.slice(desde - 1), h = l.findIndex((x, i) => i && x.n !== l[i - 1].n + 1); r.I5 = h < 0 ? null : { completa: l[h].k, en_ms: l[h].t - tI5, pedidas: A.media.pedidas.length - p5 }; }
  // I3: 20 perdidas seguidas
  await sleep(1500); const p0 = A.media.pedidas.length; A.ctl.pierde = 20;
  await waitFor(() => A.ctl.pierde === 0, 5000); const tI3 = Date.now();
  await waitFor(() => A.media.pedidas.length > p0, 3000); r.I3_ms = A.media.pedidas.length > p0 ? A.media.pedidas[p0] - tI3 : null;
  // I1: el Wi-Fi va mal y vuelve
  nA.opts.lanRtt = 2500; nB.opts.lanRtt = 2500;
  r.I1_a_ble_s = await waitFor(() => camino(A) === 'ble', 60000); await sleep(3000);
  desde = B.media.fotos.length; r.I1_sin_imagen_por_bt = Date.now() - B.media.fotos[desde - 1].t > 1500;
  nA.opts.lanRtt = 5; nB.opts.lanRtt = 5;
  r.I1_vuelve_s = await waitFor(() => B.media.fotos.length > desde + 5, 90000);
  const nuevas = B.media.fotos.slice(desde); const iK = nuevas.findIndex((x) => x.k);
  r.I1_primera_completa_ms = iK < 0 ? null : nuevas[iK].t - nuevas[0].t;
  // I7: conexión directa de mentira entre los dos, lista
  await waitFor(() => camino(A) === 'lan' && camino(B) === 'lan', 30000); await sleep(3000);
  const une = (p, o, id) => { const c = p.win.bleInterface.calls; c.p2p = { ready: () => true, trying: () => false, bin: () => false, send: (nx, x) => { p.via.push({ t: Date.now(), k: 'p2p' }); const t = String(x); setTimeout(() => o.win.bleInterface.calls.onFrame(JSON.parse(t), 'p2p:' + id), 20); return true; }, onSignal() {}, close() {}, end() {}, start() {}, stats() { return Promise.resolve(null); } }; };
  une(A, B, idA); une(B, A, idB);
  const cambios = () => [A, B].map((p) => p.win.bleInterface.calls.call.cambiosCamino || 0).join();
  const paron = (l) => l.reduce((m, x, i) => (i ? Math.max(m, x.t - l[i - 1].t) : 0), 0), c0 = cambios();
  for (let i = 0; i < 3; i++) { A.ctl.mudo = B.ctl.mudo = true; await sleep(800); A.ctl.mudo = B.ctl.mudo = false; await sleep(2500); }
  r.I7_tropiezos_sin_cambio = cambios() === c0;
  desde = B.media.fotos.length; const dA = A.media.fotos.length; A.ctl.mudo = B.ctl.mudo = true; await sleep(6000); A.ctl.mudo = B.ctl.mudo = false;
  r.I7_paron_ms = [paron(B.media.fotos.slice(desde - 1)), paron(A.media.fotos.slice(dA - 1))]; r.I7_sigue = B.media.fotos.length - desde > 20;
  // I6, al final: deja a B esperando imágenes de muy adelante, y lo que venga después ya no le entra
  { const o = B.win.bleInterface.calls.call.vOrden, t6 = Date.now(); [3e7].forEach((s) => o.llega(s, new Uint8Array([0]))); r.I6_ms = Date.now() - t6; r.I6_malos = [NaN, -1, 1.5].every((s) => o.llega(s, new Uint8Array([0])) === false); }
  try { A.win.bleInterface.calls.hangup(); } catch (e) {}
  await sleep(1500);
  r.errores = logs.filter((l) => /Error procesando|No se pudo descifrar|ilegible|\[RUTA-ERR\]/.test(l)).slice(0, 3);
  const fails = [];
  if (!r.empareja || typeof r.en_llamada_s !== 'number') fails.push('montaje');
  if (typeof r.llega_imagen_s !== 'number') fails.push('imagen');
  if (!(typeof r.I1_a_ble_s === 'number' && r.I1_sin_imagen_por_bt && typeof r.I1_vuelve_s === 'number' && r.I1_primera_completa_ms !== null && r.I1_primera_completa_ms <= 300)) fails.push('I1');
  if (!r.I2_en_orden) fails.push('I2');
  if (!(r.I4.imagenes > 70 && r.I4.faltan === 0 && r.I4.en_orden && r.I4.paron_ms < 450 && r.I4.pedidas === 0)) fails.push('I4');
  if (!(r.I5 && r.I5.completa && r.I5.en_ms <= 1000 && r.I5.pedidas === 1)) fails.push('I5');
  if (!(r.I3_ms !== null && r.I3_ms <= 1000)) fails.push('I3');
  if (!(r.I6_ms < 100 && r.I6_malos)) fails.push('I6');
  if (!(r.I7_tropiezos_sin_cambio && r.I7_sigue && r.I7_paron_ms.every((x) => x <= 1900))) fails.push('I7');
  if (r.errores.length) fails.push('errores');
  r.resultado = fails.length ? 'FALLO' : 'OK';
  if (fails.length) r.fallan = fails;
  console.log('IMAGENCAMINO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_imagencamino.txt'), logs.join('\n'));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_imagencamino.txt'), logs.join('\n')); process.exit(1); });
