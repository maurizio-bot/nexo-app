// F-126: ¿un teléfono cargado (reloj irregular, hilo principal ocupado a ratos) pierde voz? Llamada con audio de verdad en Chromium
// (AudioWorklet, WebCodecs Opus, cifrado y radio simulada, como calls_browser.js). En la MISMA llamada: tranquila, A cargado, B cargado.
// La carga ocupa el hilo principal con tramos fijos (nada de azar) de hasta 300 ms. Se cuenta por TRAMAS de 20 ms, no por paquetes.
// Uso: node vozcargada.js <dir_build> [--video]
'use strict';
const fs = require('fs');
const path = require('path');
const { Radio, NativePhone } = require('./native_mock');
const PW = (() => { try { return require('playwright'); } catch (e) { return require('/opt/node22/lib/node_modules/playwright'); } })();

const buildDir = path.resolve(process.argv[2]);
const dist = path.join(buildDir, 'dist');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k)); if (!a) return d; const v = a.split('=')[1]; return v === undefined ? true : Number(v); };
const seconds = arg('seconds', 7), ULAW = !!arg('ulaw', false), VIDEO = !!arg('video', false);
// --b-sin-opus (ronda 2761): solo B sin Opus: A debe mandarle μ-law (antes la oferta decía Opus siempre y la respuesta
// no decía nada: A mandaba Opus y B no oía nada)
const B_ULAW = !!arg('b-sin-opus', false);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: arg('io-delay', 25), supervisionMs: 3000 };
if (VIDEO) opts.wifi = 'casa';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logs = [];
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };

async function boot(browser, name, native) {
  // CALL_SHOTS=<carpeta>: tamaño de teléfono y capturas de la pantalla de llamada (llamando, entrante, en llamada)
  const page = await browser.newPage(process.env.CALL_SHOTS ? { viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {});
  page.on('console', (m) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${m.text()}`.substring(0, 400)));
  page.on('pageerror', (e) => logs.push(`[${name}] PAGEERROR ${e.message}`));
  await page.route('https://' + name.toLowerCase() + '.nexo.test/**', (route) => {
    const f = path.join(dist, decodeURIComponent(new URL(route.request().url()).pathname));
    if (fs.existsSync(f) && fs.statSync(f).isFile()) route.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
    else route.fulfill({ status: 404, body: '' });
  });
  const methods = Object.keys(native.plugin()).filter((k) => k !== 'addListener');
  const forwarded = new Set();
  await page.exposeFunction('__nexoCall', async (method, args) => {
    try { return { ok: await native.plugin()[method](args || {}) }; } catch (e) { return { err: e.message, code: e.code }; }
  });
  await page.exposeFunction('__nexoAddListener', (event) => {
    if (forwarded.has(event)) return;
    forwarded.add(event);
    native.plugin().addListener(event, (data) => { page.evaluate(([e, d]) => window.__nexoEmit(e, d), [event, data]).catch(() => {}); });
  });
  await page.addInitScript(require('./capas_guard').NAVIDAD_VISTA); // el saludo de Navidad, ya visto
  await page.addInitScript((methods) => {
    window.CapacitorCustomPlatform = { name: 'android' };
    const listeners = {};
    window.__nexoEmit = (e, d) => (listeners[e] || []).slice().forEach((cb) => { try { cb(d); } catch (x) { console.error('listener ' + e + ': ' + x.message); } });
    const plugin = {
      addListener(event, cb) {
        (listeners[event] = listeners[event] || []).push(cb);
        window.__nexoAddListener(event);
        const h = { remove: async () => { const l = listeners[event] || []; const i = l.indexOf(cb); if (i >= 0) l.splice(i, 1); } };
        const p = Promise.resolve(h); p.remove = h.remove; return p;
      },
    };
    methods.forEach((m) => { plugin[m] = async (args) => { const r = await window.__nexoCall(m, args); if (r.err) { const e = new Error(r.err); e.code = r.code; throw e; } return r.ok; }; });
    window.Capacitor = { Plugins: { NexoBLE: plugin } };
    // Contar reproductores de vídeo que quedan vivos (en Android cada uno ocupa un decodificador)
    window.__videos = [];
    const ce = document.createElement.bind(document);
    document.createElement = function (tag, o) { const el = ce(tag, o); if (String(tag).toLowerCase() === 'video') window.__videos.push(el); return el; };
  }, methods);
  await page.goto('https://' + name.toLowerCase() + '.nexo.test/index.html');
  await page.waitForFunction(() => window.NEXO && window.NEXO.initialized, null, { timeout: 20000 });
  await sleep(800);
  return page;
}
const click = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true })); return !!el; }, sel);
async function sendText(page, t) {
  await page.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').dispatchEvent(new MouseEvent('click', { bubbles: true })); }, t);
}

// Micrófono de prueba: 10 s de tono con armónicos y sílabas, nunca en silencio (el pitido de Chromium es casi todo silencio, y
// tirar silencio no es perder voz)
function vozWav() {
  const n = 48000 * 10, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  let f = 0; for (let i = 0; i < n; i++) { const t = i / 48000; f += (150 + 40 * Math.sin(2 * Math.PI * 0.7 * t)) / 48000; let v = 0; for (let k = 1; k < 9; k++) v += Math.sin(2 * Math.PI * k * f) / k; b.writeInt16LE(Math.round(v * (0.65 + 0.35 * Math.sin(2 * Math.PI * 4 * t)) * 9000), 44 + i * 2); }
  const d = fs.mkdtempSync(path.join(require('os').tmpdir(), 'vozcargada-')), w = path.join(d, 'voz.wav'); fs.writeFileSync(w, b); return w;
}
(async () => {
  const browser = await PW.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + vozWav()] });
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot(browser, 'A', nA), boot(browser, 'B', nB)]);
  if (ULAW) for (const p of [A, B]) await p.evaluate(() => { window.AudioEncoder = undefined; window.AudioDecoder = undefined; });
  if (B_ULAW) await B.evaluate(() => { window.AudioEncoder = undefined; window.AudioDecoder = undefined; });
  await A.evaluate(() => window.bleInterface.togglePanel());
  for (let i = 0; i < 100; i++) { await sleep(150); const ok = await click(A, '#ble-new-device button'); if (ok) break; const scanning = await A.evaluate(() => window.bleInterface.isScanning); if (!scanning) await click(A, '#ble-scan-btn'); }
  await sleep(1500);
  await A.evaluate(() => window.bleInterface.togglePanel());
  await click(A, '#main-contacts-list .ble-contact-row'); await sleep(400);
  await sendText(A, 'hola'); await sleep(2500);
  await click(B, '#main-contacts-list .ble-contact-row'); await sleep(600);
  const r = { build: path.basename(buildDir), sin_opus: ULAW ? 'los dos' : B_ULAW ? 'B' : 'ninguno', video: VIDEO };
  if (VIDEO) for (let i = 0; i < 200 && !(await A.evaluate(() => window.bleInterface.calls.canVideo(Array.from(window.bleInterface.lan.links.keys())[0] || ''))); i++) await sleep(200);
  const air0 = nA.stats.airBytes || 0, airB0 = nB.stats.airBytes || 0;
  await click(A, VIDEO ? '#nexo-video-btn' : '#nexo-call-btn');
  for (let i = 0; i < 100 && !(await B.evaluate(() => !!document.querySelector('#nexo-call-screen .call-accept'))); i++) await sleep(200);
  const SHOTS = process.env.CALL_SHOTS, tag = VIDEO ? 'video' : 'voz';
  if (SHOTS) { await sleep(900); await A.screenshot({ path: path.join(SHOTS, tag + '_1_llamando.png') }); await B.screenshot({ path: path.join(SHOTS, tag + '_2_entrante.png') }); }
  await click(B, '#nexo-call-screen .call-accept');
  const OCUPADO = [60, 180, 30, 250, 90, 120, 40, 300], LIBRE = [20, 50, 10, 30];
  const carga = (p, si) => p.evaluate(([si, oc, li]) => {
    window.__carga = si; if (!si) return;
    let i = 0; (function v() { if (!window.__carga) return; const f = performance.now() + oc[i % oc.length]; while (performance.now() < f); i++; setTimeout(v, li[i % li.length]); })();
  }, [si, OCUPADO, LIBRE]);
  const foto = (p) => p.evaluate(() => { const q = window.bleInterface.calls, m = q.call && q.call.media, s = m ? m.stats() : {}, tx = q.stats.tx || {}, rx = q.stats.rx || {};
    return { t: performance.now(), tx: tx.n, txf: tx.faltan, rx: rx.n, rxf: rx.faltan, paq: q.stats.sent, recortes: s.recortes, vozTirada: s.vozTirada, plc: s.plc, tarde: s.tarde, colchon: s.colchonMs, codec: s.codec, img: (window.NEXO_callVideoStats || {}).decoded }; });
  const resta = (x, y) => { const o = {}; for (const k in y) o[k] = typeof y[k] === 'number' && k !== 'colchon' ? Math.round(y[k] - (x[k] || 0)) : y[k]; o.txPorS = Math.round(o.tx / o.t * 10000) / 10; o.paqPorS = Math.round(o.paq / o.t * 10000) / 10; return o; };
  await sleep(3000);
  for (const [fase, quien] of [['tranquila', null], ['A cargado', A], ['B cargado', B]]) {
    if (quien) await carga(quien, true); await sleep(1500);
    const x = await Promise.all([foto(A), foto(B)]); await sleep(seconds * 1000); const y = await Promise.all([foto(A), foto(B)]);
    r[fase] = { A: resta(x[0], y[0]), B: resta(x[1], y[1]) };
    console.log(fase + '\n  A ' + JSON.stringify(r[fase].A) + '\n  B ' + JSON.stringify(r[fase].B));
    if (quien) await carga(quien, false); await sleep(1500);
  }
  // ni una trama sin mandar o sin llegar, y ninguna con voz se tira por ir demasiado atrasada (los «recortes» de casi silencio sí: así se recupera el retraso)
  const fallos = [];
  for (const [fase, o] of [['tranquila', r.tranquila], ['A cargado', r['A cargado']], ['B cargado', r['B cargado']]]) for (const k of ['A', 'B']) {
    const x = o[k];
    if (x.codec !== 'opus' || x.txPorS < 47) fallos.push(fase + ': ' + k + ' manda ' + x.txPorS + ' tramas por segundo (' + x.codec + ')');
    if (x.rxf || x.rx < seconds * 47) fallos.push(fase + ': a ' + k + ' le llegan ' + x.rx + ', faltan ' + x.rxf);
    if (x.vozTirada > 2) fallos.push(fase + ': ' + k + ' tira ' + x.vozTirada + ' de ' + x.rx + ' tramas de voz sin sonar');
  }
  console.log('VOZCARGADA ' + JSON.stringify({ resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
  fs.writeFileSync(path.join(__dirname, 'last_logs_vozcargada.txt'), logs.join('\n'));
  await browser.close(); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
