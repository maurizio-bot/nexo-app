// M2 del paquete multimedia (TABLERO privado §3b; decisión del dueño 04-12): FOTOS EN AVIF codificadas en Kotlin (PluginAvif.kt) y solo
// a quien las sabe mostrar (md:1 en su saludo, tras probar su WebView). Chromium real (lienzo y AVIF de verdad), tres teléfonos solo por
// Bluetooth: A (con el comando nativo encodeAvif del simulador, que devuelve una foto AVIF real de 1280x960), B (build nueva) y C
// (build VIEJA: no anuncia md, NEXO_SIN_MD).
//  V1  A → B: la foto llega en AVIF (meta.format avif), B la DECODIFICA (1280x960) y su burbuja la pinta como image/avif; A pidió la
//      calidad 63 (la del JPEG 75 % que toca por Bluetooth).
//  V2  A → C: llega JPEG (C no anunció md) y A no llamó al codificador.
//  V3  grupo {A, B, C}: llega JPEG a los dos (C no entiende AVIF).
//  V4  A reenvía a C la foto AVIF que mandó a B: a C le llega JPEG (convertido en A con el lienzo).
//  V5  el codificador falla (opts.avif 'falla'): A → B sale JPEG igual, sin quedarse atascada.
// Pesos medidos aparte (06-12, 5 fotos, igual SSIM): AVIF = 66 % del JPEG 75 % y 76 % del JPEG 82 % (docs/MULTIMEDIA en el TABLERO).
// Contraprueba: la build de antes → V1 FALLO (llega JPEG).
// Uso: node avif.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const dist = path.resolve(process.argv[2], 'dist');
const logs = [];
const r = { prueba: 'avif', build: path.basename(process.argv[2]) };
const fin = (ok, extra) => {
  Object.assign(r, extra || {});
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('AVIF ' + JSON.stringify(r));
  try { fs.writeFileSync(path.join(__dirname, 'last_logs_avif.txt'), logs.join('\n')); } catch (e) {}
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

async function lastImg(pg, native, chat) {
  const m = await pg.evaluate(async (c) => {
    const ms = (await window.vaultLoadMessages(c)) || [];
    const x = ms.filter((y) => y.attachmentType === 'image' && !y._own && !y.deleted).pop();
    if (!x) return null;
    const p = x.attachmentPayload;
    return { id: x.messageId || x.msgId, b64: typeof p === 'string' && p.length > 200 ? p : null, ref: x.attachmentRef || null, fmt: (x.attachmentMeta || {}).format || 'jpeg' };
  }, chat);
  if (!m) return null;
  const b64 = m.b64 || (m.ref && native.files.get(m.ref)) || null;
  return b64 ? Object.assign(m, { b64 }) : null;
}
async function recv(pg, native, chat, ms, skipId) {
  let got = null;
  await waitFor(async () => { got = await lastImg(pg, native, chat); return !!got && got.id !== skipId; }, ms);
  if (!got || got.id === skipId) return { llega: false };
  const isAvif = Buffer.from(got.b64.slice(0, 64), 'base64').slice(4, 12).toString('latin1') === 'ftypavif';
  const dec = await pg.evaluate(([b, f]) => new Promise((res) => { const im = new Image(); im.onload = () => res(im.naturalWidth + 'x' + im.naturalHeight); im.onerror = () => res(null); im.src = 'data:image/' + f + ';base64,' + b; }), [got.b64, got.fmt]);
  await openChat(pg, chat); await sleep(800);
  const pinta = await pg.evaluate(() => { const im = Array.from(document.querySelectorAll('img[data-fullscreen-type="image"]')).pop(); return im ? String(im.src).slice(0, 16) : null; });
  return { llega: true, id: got.id, formato: got.fmt, avif_real: isAvif, jpeg: !!jpegInfo(got.b64), decodifica: dec, kb: Math.round(got.b64.length * 3 / 4096), burbuja: pinta };
}
async function tres(browser, avifA) {
  const radio = new Radio();
  const a = await phone(browser, 'A', { avif: avifA }), b = await phone(browser, 'B'), c = await phone(browser, 'C', {}, [], { NEXO_SIN_MD: true });
  [a, b, c].forEach((x) => radio.add(x.native)); [a, b, c].forEach((x) => x.native.load());
  const A = await a.boot(), B = await b.boot(), C = await c.boot();
  const idA = await idOf(A), idB = await idOf(B), idC = await idOf(C);
  const pB = await pair(A, ['B', SEED.B]), pC = await pair(A, ['C', SEED.C]), pBC = await pair(B, ['C', SEED.C]);
  if (!pB || !pC || !pBC) throw new Error('no empareja ' + [pB, pC, pBC]);
  for (const [p, id] of [[A, idB], [A, idC], [B, idA], [C, idA], [B, idC], [C, idB]]) { await openChat(p, id); await sendText(p, 'hola'); await sleep(1500); }
  return { a, b, c, A, B, C, idA, idB, idC };
}
(async () => {
  const browser = await PW.chromium.launch();
  try {
    const t = await tres(browser, true);
    const { a, b, c, A, B, C, idA, idB, idC } = t;
    r.md_conocido = await A.evaluate(([x, y]) => { const cs = window.bleInterface.getBLEContacts(); const f = (n) => (cs.find((k) => String(k.nexoId).toLowerCase() === n) || {}).md; return { B: f(x), C: f(y) }; }, [idB, idC]);
    await openChat(A, idB); await sendGalleryPhoto(A, 4000, 3000);
    r.V1 = await recv(B, b.native, idA, 120000);
    r.V1.calidad_pedida = a.native.avifQ;
    const enc1 = a.native.stats.avifEnc || 0;
    await openChat(A, idC); await sendGalleryPhoto(A, 4000, 3000);
    r.V2 = await recv(C, c.native, idA, 120000);
    r.V2.codificador_llamado = (a.native.stats.avifEnc || 0) - enc1;
    const g = await A.evaluate(([x, y]) => window.bleInterface.groups.create('Familia', [x, y]).id, [idB, idC]);
    await A.evaluate((gid) => window.NEXO_openGroupChat(gid), g); await sleep(600);
    await sendText(A, 'hola familia');
    await waitFor(async () => (await B.evaluate((gid) => !!window.bleInterface.groups.get(gid), g)) && (await C.evaluate((gid) => !!window.bleInterface.groups.get(gid), g)), 60000);
    await sendGalleryPhoto(A, 4000, 3000);
    r.V3 = { B: await recv(B, b.native, g, 150000), C: await recv(C, c.native, g, 150000) };
    // V4: la foto AVIF que A mandó a B, reenviada a C
    const prev = (await lastImg(C, c.native, idA) || {}).id;
    const fw = await A.evaluate(async ([x, y]) => { const ms = await window.vaultLoadMessages(x); const m = ms.filter((k) => k._own && k.attachmentType === 'image').shift(); if (!m) return 'sin foto'; await window.__nexoForwardMany([y], m); return (m.attachmentMeta || {}).format; }, [idB, idC]);
    r.V4 = Object.assign({ reenviada: fw }, await recv(C, c.native, idA, 120000, prev));
    await closePages(A, B, C);
    // V5: el codificador falla → JPEG
    const t2 = await tres(browser, 'falla');
    await openChat(t2.A, t2.idB); await sendGalleryPhoto(t2.A, 4000, 3000);
    r.V5 = await recv(t2.B, t2.b.native, t2.idA, 120000);
    r.V5.intentos = t2.a.native.stats.avifEnc || 0;
    await closePages(t2.A, t2.B, t2.C);
  } catch (e) { r.error = (e && e.stack || String(e)).substring(0, 400); }
  await browser.close().catch(() => {});
  const v1 = r.V1 || {}, v2 = r.V2 || {}, v3 = r.V3 || {}, v4 = r.V4 || {}, v5 = r.V5 || {};
  r.ok = {
    V1_B_avif: v1.llega && v1.formato === 'avif' && v1.avif_real && v1.decodifica === '1280x960' && /^data:image\/avif/.test(v1.burbuja || '') && v1.calidad_pedida === 63,
    V2_C_jpeg: v2.llega && v2.formato === 'jpeg' && v2.jpeg && v2.codificador_llamado === 0,
    V3_grupo_jpeg: !!(v3.B && v3.C) && v3.B.llega && v3.C.llega && v3.B.jpeg && v3.C.jpeg,
    V4_reenvio_jpeg: v4.reenviada === 'avif' && v4.llega && v4.jpeg && v4.formato === 'jpeg' && !!v4.decodifica,
    V5_falla_jpeg: v5.llega && v5.jpeg && v5.intentos >= 1,
  };
  r.errores = logs.filter((l) => /PAGEERROR|Uncaught/.test(l)).slice(0, 5);
  const ok = !r.error && Object.values(r.ok).every(Boolean) && !r.errores.length;
  fin(ok);
  process.exit(ok ? 0 : 1);
})().catch((e) => { fin(false, { error: e && e.stack }); process.exit(1); });
