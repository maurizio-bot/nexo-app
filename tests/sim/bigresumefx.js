// F-82 (dueño 23-12, diagnósticos 3695 y 3700): lo grande por internet que SIGUE DONDE IBA, también lo que hasta ahora empezaba de cero al
// cortarse: el vídeo en HD («msg…_hd», y «gm…_…_hd» en grupos) y cada adjunto del respaldo que guarda un contacto (~28 trozos).
// Dos parejas de teléfonos a la vez, solo internet. En cada una se cierra la app a mitad (al 55 %) y se vuelve a abrir:
//  HD-E / FX-E  la del que ENVÍA: al volver salen solo los trozos que faltaban (se cuentan los que llegan de verdad, no la línea del registro);
//  HD-R / FX-R  la del que RECIBE, con relés que no guardan nada: rehace lo recibido desde el teléfono y solo se le manda lo que falta.
// Llega entero (el HD en el chat; el adjunto, con la huella que apuntó su dueño) y al terminar no queda nada guardado a medias.
// Uso: node bigresumefx.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
// Respaldo con ritmo de prueba; reintenta pronto tras un corte. Un solo guardián
const FX = { pingMs: 6e8, lostMs: 6e9, tickMs: 3000, rebuildMs: 3000, segMin: 999, segMaxMs: 6e9, segCopies: 1, segColdMs: 4000 };
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
function instrument(native, pl, who) {
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  if (who !== 'A') return;
  const oS = pl.saveToFile;
  pl.saveToFile = (a) => { const len = String((a && a.content) || '').length; return oS(a); };
}
async function boot(name, native, RELAYS) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_BLOB_ONLINE = false; // 3128: ≤ 5 MB a un contacto en línea va al buzón de archivos; aquí se mide la reanudación del flujo por trozos (sigue para > 5 MB y Tor)
      win.NEXO_NET_RELAYS = RELAYS; win.NEXO_FENIX_TEST = FX; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin(); instrument(native, pl, name);
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
function pickFile(p, name, b) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]'));
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
}
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}

async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
function shutdown(p) {
  try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {}
  p.win.close(); p.native.destroyActivity();
}
const json = (n, f) => { try { return JSON.parse(n.files.get(f)); } catch (e) { return null; } };
const aMedias = (n, dir) => Array.from(n.files.keys()).filter((k) => k.indexOf('nexo_att_bigx' + dir + '_') === 0).length;

// Una pareja recién emparejada, con el Bluetooth cortado: solo se ven por internet
async function pareja(sa, sb, macs) {
  const relays = [new NostrRelay(), new NostrRelay()], urls = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const nA = new NativePhone(sa, macs + ':01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone(sb, macs + ':02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const P = { relays, nA, nB };
  P.A = await boot(sa, nA, urls); P.B = await boot(sb, nB, urls);
  P.idA = P.A.win.bleInterface.localNexoId.toLowerCase(); P.idB = P.B.win.bleInterface.localNexoId.toLowerCase();
  P.A.win.bleInterface.togglePanel(); P.ok = await addFound(P.A, sb); P.A.win.bleInterface.togglePanel();
  await openChatWith(P.A, sb); sendText(P.A, 'hola'); await sleep(2000);
  await openChatWith(P.B, sa); sendText(P.B, 'hola'); await sleep(2000);
  radio.block(nA, nB); P.A.win.bleInterface.net.tick(); P.B.win.bleInterface.net.tick();
  P.internet = await waitFor(() => P.A.win.bleInterface.linkOf(P.idB) === 'internet' && P.B.win.bleInterface.linkOf(P.idA) === 'internet', 60000);
  // Trozos de archivo que llegan a B, por la entrada real del receptor; `corte` se cumple en cuanto llega el trozo pedido
  P.rx = []; P.corte = null;
  P.cuenta = () => {
    const ak = P.B.win.bleInterface.ackSystem, o = ak._handleIncomingChunk.bind(ak);
    ak._handleIncomingChunk = (dev, msg, type, rxTs) => {
      const id = String((msg && (msg.m || msg.msgId)) || ''); const v = o(dev, msg, type, rxTs);
      if (type !== 'c' && P.busca.test(id)) { P.rx.push(id); const b = ak.incomingBuffers.get(id); if (b) { P.total = b.total; P.van = b.received; if (P.corte && b.received >= Math.ceil(b.total * 0.55)) { const c = P.corte; P.corte = null; c(); } } }
      return v;
    };
  };
  P.reabre = async (q) => {
    const n = q === 'A' ? nA : nB; await sleep(1500); n.load(); P[q] = await boot(q === 'A' ? sa : sb, n, urls); if (q === 'B') P.cuenta();
  };
  // Espera al 55 % y cierra esa app en ese instante; devuelve lo que llevaba recibido y cuántos trozos llegaron hasta que se entregó
  P.corta = async (q, listo) => {
    P.rx = []; P.van = P.total = 0;
    const llego = await Promise.race([new Promise((ok) => { P.corte = () => { if (q === 'A') { P.A.win.bleInterface.net.send = () => Promise.reject(new Error('app cerrada')); ok(true); } else setTimeout(() => ok(true), 300); }; }), sleep(40000).then(() => false)]);
    if (!llego) return { sin_corte: true };
    if (q === 'A') await sleep(300); // lo que ya iba en camino
    const van = P.van, antes = P.rx.length, total = P.total;
    shutdown(P[q]); if (q === 'B') relays.forEach((x) => { x.events.length = 0; });
    await P.reabre(q);
    const s = await waitFor(listo, 120000), despues = P.rx.length - antes;
    return { total, van, despues, s, repetidos_pct: Math.round(100 * Math.max(0, despues - (total - van)) / total) };
  };
  P.cuenta = P.cuenta.bind(P);
  return P;
}

async function hd(r) {
  const P = await pareja('A', 'B', 'AA:AA:AA:AA:AA'); r.HD_internet = P.ok && P.internet !== null; if (!r.HD_internet) return;
  P.busca = /_hd$/; P.cuenta();
  const buf = Buffer.alloc(1700000); for (let i = 0; i < buf.length; i++) buf[i] = (i * 31 + 7) & 255;
  const b64 = buf.toString('base64'), previa = Buffer.from('previa '.repeat(200)).toString('base64');
  // Un vídeo cuya previa ya llegó y cuyo HD está pendiente, tal como lo deja _registerHd; al abrir la app, sale solo
  const pon = async (id) => {
    const ts = Date.now(), m = { msgId: id, messageId: id, id, content: '', timestamp: ts, attachmentType: 'video', attachmentPayload: previa, attachmentMeta: { type: 'video', mime: 'video/webm' }, status: 'sent' };
    const ref = 'nexo_att_' + id + '_hd.b64';
    await P.A.win.vaultSaveFile(ref, b64);
    await P.B.win.vaultSaveMessages(P.idA, (await P.B.win.vaultLoadMessages(P.idA)).concat([Object.assign({}, m, { _own: false, senderNexoId: P.idA })]));
    await P.A.win.vaultSaveMessages(P.idB, (await P.A.win.vaultLoadMessages(P.idB)).concat([Object.assign({}, m, { _own: true, senderNexoId: P.idA, hdRef: ref, hdStatus: 'pending', hdMime: 'video/webm' })]));
    await sleep(1000);
    P.A.win.dispatchEvent(new P.A.win.CustomEvent('nexo:ble:ackStatus', { detail: { msgId: id, status: 'delivered' } })); // la ✓✓ de la previa: el HD sale solo
  };
  const entero = (id) => async () => {
    const m = (await P.B.win.vaultLoadMessages(P.idA)).find((x) => x.msgId === id); if (!m || !(m.attachmentMeta && m.attachmentMeta.hd)) return false;
    const c = m.attachmentRef ? P.nB.files.get(m.attachmentRef) : m.attachmentPayload; return typeof c === 'string' && c.indexOf(b64) >= 0;
  };
  const e1 = P.corta('A', entero('msg1700000000001hda')); await pon('msg1700000000001hda'); r.HD_E = await e1; if (r.HD_E.sin_corte) return;
  const e2 = P.corta('B', entero('msg1700000000002hdb')); await pon('msg1700000000002hdb'); r.HD_R = await e2;
  r.HD_limpio = (await waitFor(() => aMedias(P.nA, 'o') === 0 && aMedias(P.nB, 'i') === 0, 15000)) !== null;
  await Promise.all(P.relays.map((x) => x.stop()));
}

async function fx(r) {
  const P = await pareja('C', 'D', 'CC:CC:CC:CC:CC'); r.FX_internet = P.ok && P.internet !== null; if (!r.FX_internet) return;
  P.busca = /^fxs_/; P.cuenta();
  const segs = () => ((json(P.nA, 'nexo_fenix_msgs.json') || {}).segs || []).filter((g) => g.med);
  // entregado = el dueño lo da por guardado Y el guardián tiene uno con esa misma huella
  const listo = (n) => async () => { const l = segs(), st = ((json(P.nB, 'nexo_fenix_store.json') || {}).segs || {})[P.idA] || {}; return l.length >= n && l.every((g) => ((g.holders || {})[P.idB] || {}).ok && st[g.id] && st[g.id].bh === g.bh); };
  r.FX_pin = await P.A.win.bleInterface.fenix.setPin('24681357'); // con un solo contacto, el respaldo pide PIN
  await openChatWith(P.A, 'D');
  const mk = (k) => { const b = Buffer.alloc(165000); for (let i = 0; i < b.length; i++) b[i] = (i * k + 7) & 255; return b; };
  const e1 = P.corta('A', listo(1)); pickFile(P.A, 'uno.bin', mk(31)); r.FX_E = await e1; if (r.FX_E.sin_corte) return;
  await openChatWith(P.A, 'D');
  const e2 = P.corta('B', listo(2)); pickFile(P.A, 'dos.bin', mk(37)); r.FX_R = await e2;
  r.FX_limpio = (await waitFor(() => aMedias(P.nA, 'o') === 0 && aMedias(P.nB, 'i') === 0, 15000)) !== null;
  await Promise.all(P.relays.map((x) => x.stop()));
}

(async () => {
  const r = { prueba: 'bigresumefx', build: path.basename(buildDir) };
  await Promise.all([hd(r), fx(r)]);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|app cerrada/.test(l)).slice(0, 5);
  // el HD: como bigresume (una ventana de margen); el respaldo: 28 trozos, hasta 6 repetidos (el bloque sin terminar y el de tanteo)
  const bien = (x, tope) => !!x && typeof x.s === 'number' && x.repetidos_pct <= tope;
  r.HD_E_sigue = bien(r.HD_E, 15); r.HD_R_sigue = bien(r.HD_R, 45); r.FX_E_sigue = bien(r.FX_E, 22); r.FX_R_sigue = bien(r.FX_R, 22);
  const ok = r.HD_E_sigue && r.HD_R_sigue && r.FX_E_sigue && r.FX_R_sigue && r.HD_limpio === true && r.FX_limpio === true && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BIGRESUMEFX ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_bigresumefx.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BIGRESUMEFX ' + JSON.stringify({ prueba: 'bigresumefx', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_bigresumefx.txt'), logs.join('\n')); process.exit(1); });
