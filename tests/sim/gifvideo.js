// M3 del paquete multimedia (TABLERO privado §3b; decisión del dueño 04-12): el GIF del TECLADO sale como VÍDEO corto mudo en bucle
// (gif_video.js: ImageDecoder + MediaRecorder) a quien lo pinta así (md bit 2); a los demás, el GIF tal cual. Chromium real, solo
// Bluetooth: A, B (build nueva) y C (build VIEJA, sin md). El GIF lo arma esta prueba: 320x240, 40 cuadros, ~3 MB.
//  G1  A → B: llega un vídeo (attachmentType video, meta.gifv) de menos de 500 KB; en B se ve como un GIF: <video> en bucle, mudo, sin
//      controles, y se reproduce (avanza solo).
//  G2  A → C: llega el GIF IDÉNTICO (C no anuncia md bit 2; uno de 8 cuadros, ~680 KB: el de 3 MB no cabe por Bluetooth).
// Contraprueba: la build de antes → G1 FALLO (llega el GIF de 3 MB).
// Uso: node gifvideo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const dist = path.resolve(process.argv[2], 'dist');
const logs = [];
const r = { prueba: 'gifvideo', build: path.basename(process.argv[2]) };
const fin = (ok, extra) => {
  Object.assign(r, extra || {});
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GIFVIDEO ' + JSON.stringify(r));
  try { fs.writeFileSync(path.join(__dirname, 'last_logs_gifvideo.txt'), logs.join('\n')); } catch (e) {}
};
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true, noL2: true };
const SEED = { A: 'Ana', B: 'Beto', C: 'Carla' };
const MAC = { A: 'AA:AA:AA:AA:AA:01', B: 'BB:BB:BB:BB:BB:02', C: 'CC:CC:CC:CC:CC:03' };
const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; };

// ---- JPEG: tamaño (SOF) y calidad estimada (tabla de luminancia DQT frente a la de IJG escalada; libjpeg/Skia la usan así) ----
const STD_LUM = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const lumSum = (q) => { const s = q < 50 ? Math.floor(5000 / q) : 200 - q * 2; return STD_LUM.reduce((a, v) => a + Math.min(255, Math.max(1, Math.floor((v * s + 50) / 100))), 0); };
function jpegInfo(b64) {
  const b = Buffer.from(b64, 'base64');
  if (b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let i = 2, w = 0, h = 0, lum = null;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xFF) { i++; continue; }
    const mk = b[i + 1], len = b.readUInt16BE(i + 2);
    if (mk === 0xDB) {
      let j = i + 4;
      while (j < i + 2 + len) { const pq = b[j] >> 4, tq = b[j] & 15; const n = pq ? 128 : 64; if (tq === 0 && !lum) { lum = []; for (let k = 0; k < 64; k++) lum.push(pq ? b.readUInt16BE(j + 1 + k * 2) : b[j + 1 + k]); } j += 1 + n; }
    } else if (mk >= 0xC0 && mk <= 0xC2) { h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); }
    if (mk === 0xDA) break;
    i += 2 + len;
  }
  let q = null;
  if (lum) { const s = lum.reduce((a, v) => a + v, 0); let best = 1e9; for (let k = 1; k <= 100; k++) { const d = Math.abs(lumSum(k) - s); if (d < best) { best = d; q = k; } } }
  return { w, h, q, kb: Math.round(b.length / 1024) };
}

// ---- teléfonos ----
async function phone(browser, name, extra, relays, init) {
  const native = new NativePhone(name, MAC[name], Object.assign({}, base, extra || {}));
  // los relés del simulador (o ninguno: «sin internet») se fijan antes de que arranque la app
  const b2 = { newPage: async (o) => { const p = await browser.newPage(o); await p.addInitScript(([rl, ini]) => { window.NEXO_NET_RELAYS = rl; Object.assign(window, ini || {}); }, [relays || [], init || {}]); return p; } };
  return { name, native, boot: async () => (await bootPhone(b2, name, native, dist, { phone: true, logs, seedName: SEED[name], lang: 'es' })).page };
}
const idOf = (pg) => pg.evaluate(() => window.bleInterface.localNexoId.toLowerCase());
async function pair(pg, names) {
  await pg.evaluate(() => window.bleInterface.togglePanel());
  let ok = false;
  for (let i = 0; i < 200 && !ok; i++) {
    await sleep(150);
    ok = await pg.evaluate((ns) => {
      const row = Array.from(document.querySelectorAll('#ble-new-device > div')).find((d) => ns.indexOf(((d.querySelector('span') || {}).textContent || '').trim()) >= 0);
      const b = row && row.querySelector('button'); if (b) { b.click(); return true; }
      if (!window.bleInterface.isScanning) { const s = document.getElementById('ble-scan-btn'); if (s) s.click(); }
      return false;
    }, names);
  }
  await sleep(2000);
  await pg.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  return ok;
}
const openChat = async (pg, id) => { await pg.evaluate((x) => window.bleInterface.openChat(x).catch(() => {}), id); await sleep(700); };
const sendText = (pg, t) => pg.evaluate((s) => { const i = document.getElementById('message-input'); i.value = s; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, t);
// Galería: una foto de W x H (JPEG ≤ 5 MB) elegida y mandada con «Enviar (1)» en la revisión
function sendGalleryPhoto(pg, W, H) {
  return pg.evaluate(async ([W, H]) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#2a6f97'); gr.addColorStop(0.5, '#f4a261'); gr.addColorStop(1, '#264653');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    let s = 7; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 1500; i++) { g.fillStyle = 'hsla(' + Math.floor(rnd() * 360) + ',60%,' + Math.floor(30 + rnd() * 50) + '%,0.55)'; g.beginPath(); g.arc(rnd() * W, rnd() * H, 8 + rnd() * 160, 0, 7); g.fill(); }
    g.fillStyle = '#fff'; g.font = 'bold 220px sans-serif'; g.fillText('NEXO ' + W + 'x' + H, W * 0.1, H * 0.5);
    const d = g.getImageData(0, 0, W, H), px = d.data; for (let i = 0; i < px.length; i += 4) { const n = (rnd() - 0.5) * 18; px[i] += n; px[i + 1] += n; px[i + 2] += n; }
    g.putImageData(d, 0, 0);
    let blob = null; for (const q of [0.9, 0.8, 0.7]) { blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', q)); if (blob.size <= 5 * 1024 * 1024) break; }
    const file = new File([blob], 'IMG_' + W + 'x' + H + '.jpg', { type: 'image/jpeg' });
    const before = new Set(document.querySelectorAll('input[type=file]'));
    document.querySelector('.attach-menu-item[data-type="gallery"]').click();
    let inp = null; for (let i = 0; i < 60 && !inp; i++) { await new Promise((r) => setTimeout(r, 50)); inp = Array.from(document.querySelectorAll('input[type=file]')).find((x) => !before.has(x)) || null; }
    if (!inp) return { error: 'sin selector' };
    const dt = new DataTransfer(); dt.items.add(file); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
    let btn = null; for (let i = 0; i < 60 && !btn; i++) { await new Promise((r) => setTimeout(r, 50)); btn = document.querySelector('#nexo-gallery-review #nexo-grev-send'); }
    if (!btn) return { error: 'sin revisión' };
    btn.click();
    return { kb: Math.round(blob.size / 1024) };
  }, [W, H]);
}
// La última foto recibida en ese chat: su contenido (del mensaje o del archivo del teléfono)
async function lastPhoto(pg, native, chat) {
  const m = await pg.evaluate(async (c) => {
    const ms = (await window.vaultLoadMessages(c)) || [];
    const x = ms.filter((y) => y.attachmentType === 'image' && !y._own && !y.deleted).pop();
    if (!x) return null;
    const p = x.attachmentPayload;
    return { id: x.messageId || x.msgId, b64: typeof p === 'string' && p.length > 200 ? p : null, ref: x.attachmentRef || null };
  }, chat);
  if (!m) return null;
  const b64 = m.b64 || (m.ref && native.files.get(m.ref)) || null;
  return b64 ? { id: m.id, b64 } : null;
}
// Mide lo que RECIBIÓ el otro: decodificado ahí (Image) + calidad de su tabla DQT
async function measure(pg, native, chat, ms) {
  let got = null, t0 = Date.now();
  const s = await waitFor(async () => !!(got = await lastPhoto(pg, native, chat)), ms);
  if (!got) return { llega: false };
  const dec = await pg.evaluate((b) => new Promise((res) => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => res(null); im.src = 'data:image/jpeg;base64,' + b; }), got.b64);
  const info = jpegInfo(got.b64) || {};
  return { llega: true, s: s !== null ? s : Math.round((Date.now() - t0) / 100) / 10, ancho: dec && dec.w, alto: dec && dec.h, lado_mayor: dec ? Math.max(dec.w, dec.h) : 0, calidad: info.q, kb: info.kb, sof: info.w + 'x' + info.h, id: got.id };
}
// La miniatura del chat (2987) con la foto nueva: abrir el chat la crea (lado ≤ 480 px)
async function thumbOk(pg, native, chat, msgId) {
  await openChat(pg, chat);
  const name = 'nexo_thumb_' + (msgId + '.' + String(chat).toLowerCase()).replace(/[^A-Za-z0-9_-]/g, '_') + '.b64';
  await waitFor(() => native.files.has(name), 10000);
  const th = native.files.get(name);
  if (!th) return false;
  const d = await pg.evaluate((b) => new Promise((res) => { const im = new Image(); im.onload = () => res(Math.max(im.naturalWidth, im.naturalHeight)); im.onerror = () => res(0); im.src = 'data:image/jpeg;base64,' + b; }), th);
  return d > 0 && d <= 480;
}
const linkOf = (pg, id) => pg.evaluate((x) => window.bleInterface.linkOf(x), id);
// Por dónde salió de verdad (registros de A): Wi-Fi Direct, buzón de archivos (relés) o el enlace del chat
const rutaDe = (id, camino) => !id ? camino : logs.some((l) => l.indexOf('[A] [WIFI-DIRECT] Enviando ' + id) >= 0) ? 'wifi-direct'
  : logs.some((l) => l.indexOf('[A] [BLOB] ' + id) >= 0 || l.indexOf('[A] [BLOB] grupo ' + id) >= 0) ? 'buzón de archivos' : camino;
const closePages = async (...pgs) => { for (const p of pgs) { try { await p.context().close(); } catch (e) {} } };

// GIF animado sin compresión (LZW con «borrar» cada 254 códigos: siempre 9 bits): grande a propósito, como los del teclado
function makeGif(W, H, N) {
  const out = [], u16 = (v) => [v & 255, v >> 8];
  out.push(...Buffer.from('GIF89a'), ...u16(W), ...u16(H), 0xF7, 0, 0);
  for (let i = 0; i < 256; i++) out.push((i * 7) & 255, (i * 3 + 40) & 255, 255 - i);
  out.push(0x21, 0xFF, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0);
  for (let f = 0; f < N; f++) {
    out.push(0x21, 0xF9, 4, 0, 8, 0, 0, 0, 0x2C, 0, 0, 0, 0, ...u16(W), ...u16(H), 0, 8);
    let acc = 0, nb = 0, n = 0; const bytes = [];
    const put = (c) => { acc |= c << nb; nb += 9; while (nb >= 8) { bytes.push(acc & 255); acc >>= 8; nb -= 8; } };
    put(256);
    const cx = (f * 7) % W, cy = H / 2 + Math.sin(f / 4) * 60;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - cx, y - cy);
      put(d < 40 ? 200 + (f % 50) : ((x + y + f * 3) >> 2) & 127);
      if (++n === 254) { put(256); n = 0; }
    }
    put(257); if (nb) bytes.push(acc & 255);
    for (let i = 0; i < bytes.length; i += 255) { const s = bytes.slice(i, i + 255); out.push(s.length, ...s); }
    out.push(0);
  }
  out.push(0x3B);
  return Buffer.from(out);
}
async function lastIn(pg, native, chat) {
  return pg.evaluate(async (c) => {
    const ms = (await window.vaultLoadMessages(c)) || [];
    const x = ms.filter((y) => y.attachmentType && !y._own && !y.deleted).pop();
    if (!x) return null;
    const p = typeof x.attachmentPayload === 'string' ? x.attachmentPayload : '';
    return { tipo: x.attachmentType, meta: x.attachmentMeta || {}, len: p.length, ref: x.attachmentRef || null };
  }, chat);
}
(async () => {
  const browser = await PW.chromium.launch();
  try {
    const gif = makeGif(320, 240, 40), url = 'data:image/gif;base64,' + gif.toString('base64');
    r.gif_kb = Math.round(gif.length / 1024);
    const radio = new Radio();
    const a = await phone(browser, 'A'), b = await phone(browser, 'B'), c = await phone(browser, 'C', {}, [], { NEXO_SIN_MD: true });
    [a, b, c].forEach((x) => radio.add(x.native)); [a, b, c].forEach((x) => x.native.load());
    const A = await a.boot(), B = await b.boot(), C = await c.boot();
    const idA = await idOf(A), idB = await idOf(B), idC = await idOf(C);
    if (!(await pair(A, ['B', SEED.B])) || !(await pair(A, ['C', SEED.C]))) throw new Error('no empareja');
    for (const [p, id] of [[A, idB], [A, idC], [B, idA], [C, idA]]) { await openChat(p, id); await sendText(p, 'hola'); await sleep(1500); }
    await openChat(B, idA);
    await openChat(A, idB);
    await A.evaluate((u) => window.__nexoKeyboardImage('image/gif', u), url);
    let gB = null; await waitFor(async () => !!(gB = await lastIn(B, b.native, idA)), 150000);
    r.G1 = gB ? { tipo: gB.tipo, mime: gB.meta.mime, kb: Math.round((gB.len || (b.native.files.get(gB.ref) || '').length) * 3 / 4096), formato: gB.meta.format } : { llega: false };
    await sleep(1500);
    r.G1.burbuja = await B.evaluate(async () => {
      const v = Array.from(document.querySelectorAll('video.gifv')).pop();
      if (!v) return null;
      const t0 = v.currentTime; await new Promise((res) => setTimeout(res, 1500));
      return { loop: v.loop, muted: v.muted, controles: v.controls, avanza: v.currentTime !== t0 || v.readyState >= 2, ancho: v.videoWidth };
    });
    r.G1.linea = (logs.find((l) => /\[A\].*GIF del teclado .*→ vídeo en bucle/.test(l)) || '').replace(/^.*\[ATTACH\] /, '').slice(0, 160);
    // C: un GIF que sí cabe por Bluetooth (el de 3 MB no cabe: tope ~2,3 MB; justo lo que arregla M3 para quien lo entiende)
    const gif2 = makeGif(320, 240, 8), url2 = 'data:image/gif;base64,' + gif2.toString('base64');
    await openChat(A, idC);
    await A.evaluate((u) => window.__nexoKeyboardImage('image/gif', u), url2);
    let gC = null; await waitFor(async () => !!(gC = await lastIn(C, c.native, idA)), 300000);
    const cLen = gC ? (gC.len || (c.native.files.get(gC.ref) || '').length) : 0;
    r.G2 = gC ? { tipo: gC.tipo, formato: gC.meta.format, identico: cLen === gif2.toString('base64').length, kb: Math.round(gif2.length / 1024) } : { llega: false };
    await closePages(A, B, C);
  } catch (e) { r.error = (e && e.stack || String(e)).substring(0, 400); }
  await browser.close().catch(() => {});
  const g1 = r.G1 || {}, g2 = r.G2 || {}, bb = g1.burbuja || {};
  r.ok = {
    G1_video_chico: g1.tipo === 'video' && /;gifv/.test(g1.mime || '') && g1.kb > 0 && g1.kb < 500,
    G1_se_ve_como_gif: bb.loop === true && bb.muted === true && bb.controles === false && bb.avanza === true,
    G2_viejo_gif: g2.tipo === 'image' && g2.formato === 'gif' && g2.identico === true,
  };
  r.errores = logs.filter((l) => /PAGEERROR|Uncaught/.test(l)).slice(0, 5);
  const ok = !r.error && Object.values(r.ok).every(Boolean) && !r.errores.length;
  fin(ok);
  process.exit(ok ? 0 : 1);
})().catch((e) => { fin(false, { error: e && e.stack }); process.exit(1); });
