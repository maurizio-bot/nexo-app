// Los adjuntos de un mensaje cifrado van dentro del cifrado (src/ui/ble_receive.js). Dos teléfonos con la app entera por Bluetooth:
//  A1 un mensaje normal llega tal cual; A2 si el sobre de un mensaje cifrado trae un adjunto fuera, no se usa: se ve el texto que se escribió, y nada más;
//  A3 una foto de verdad sigue llegando con su nombre y su miniatura; A4 y A5 el id y el tipo son los del mensaje, no los que vengan sueltos; A6 la miniatura y el nombre
//  de una foto, solo los que van cifrados; A7 y A8 las referencias internas de un archivo ni salen en su cabecera ni se aceptan de fuera; A9 lo que Bluetooth no confirma va al buzón tal como se guardó.
// Uso: node adjuntodentro.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native, knobs) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; Object.assign(win, knobs || {}); },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(400); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }

(async () => {
  const ok = {}, info = {}, radio = new Radio();
  const fin = (error) => { const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error'); console.log('ADJUNTODENTRO ' + JSON.stringify({ prueba: 'adjuntodentro', mal, info, ok, error, resultado: mal.length ? 'FALLO' : 'OK' })); try { fs.writeFileSync(path.join(__dirname, 'last_logs_adjuntodentro.txt'), logs.join('\n')); } catch (e) {} process.exit(mal.length ? 1 : 0); };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts); [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA, { NEXO_AUTODIAG_SCAN_MS: 3600000 }), boot('B', nB, { NEXO_AUTODIAG_SCAN_MS: 3600000 })]);
  const biA = A.win.bleInterface, idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase(), deA = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && !m.hidden);
  biA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) return fin('no empareja'); click(A.win, add); await sleep(1500); if (A.win.document.getElementById('ble-panel').classList.contains('active')) biA.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B'); ok.A1_normal = (await waitFor(async () => (await deA()).some((m) => m.content === 'hola B'), 30000)) !== null; if (!ok.A1_normal) return fin();
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A'), 30000);

  // «cambia» toca el paquete tal como llega a B, antes de que la app lo lea
  const FUERA = { type: 'attachment', attachmentType: 'image/png', payload: Buffer.alloc(80, 7).toString('base64'), meta: { name: 'fuera.png' } }, emite = nB.emit.bind(nB), vistos = []; let cambia = null, tocados = 0;
  B.win.addEventListener('nexo:ble:messageReceived', (e) => vistos.push(String(e.detail.content)));
  nB.emit = (n, d) => { if (cambia && n === 'onPayloadReceived') for (const c of ['data', 'content', 'payload']) { let o = null; try { o = JSON.parse(d[c]); } catch (e) {} if (o && cambia(o)) { if (o.kc) o.kc = require('./trozos_salida').sumaCab(o); d = Object.assign({}, d, { [c]: JSON.stringify(o) }); tocados++; } } return emite(n, d); };
  const esChat = (o) => o.type === 'chat' && o.payload && !!o.payload.text, manda = async (txt, f) => { tocados = 0; cambia = f; const antes = (await deA()).length; sendText(A, txt); await waitFor(async () => (await deA()).length > antes, 12000); await sleep(300); cambia = null; const t = tocados, l = (await deA()).slice(antes); info[txt] = [t, l.map((m) => [String(m.content).slice(0, 40), m.attachmentType || null, String(m.messageId || m.msgId).slice(0, 8)])]; return t > 0 ? l : []; };
  let l = await manda('nos vemos a las 5', (o) => esChat(o) && !!(o.payload.attachment = FUERA));
  ok.A2_solo_lo_de_dentro = l.length === 1 && l[0].content === 'nos vemos a las 5' && !l[0].attachmentType && vistos.every((x) => x.indexOf('fuera.png') < 0) && /nos vemos a las 5/.test(B.win.document.body.textContent);
  l = await manda('mejor a las 6', (o) => esChat(o) && !!(o.messageId = 'msg1700000000000fuera')); const mio = (await A.win.vaultLoadMessages(idB)).find((m) => m.content === 'mejor a las 6') || {};
  ok.A4_su_id = l.length === 1 && l[0].content === 'mejor a las 6' && String(l[0].messageId || l[0].msgId) === String(mio.messageId || mio.msgId);
  l = await manda('o a las 7', (o) => esChat(o) && !!(o.t = 'c')); ok.A5_su_tipo = l.length === 1 && l[0].content === 'o a las 7';

  // una foto por el camino de siempre: entera y con lo suyo (A3); con la miniatura y el nombre cambiados por el camino, no se usan (A6)
  const foto = async (id, f) => { tocados = 0; cambia = f; biA.sendFile(idB, id, Buffer.alloc(3000, 9).toString('base64'), { type: 'image', name: 'buena.png', mime: 'image/png', thumb: Buffer.alloc(120, 5).toString('base64') }).catch(() => {}); let m = null; await waitFor(async () => { m = (await deA()).find((x) => String(x.messageId || x.msgId || x.id) === id); return !!m; }, 40000); cambia = null; const x = m ? JSON.stringify(m) : ''; info[id.slice(0, 8)] = [tocados, x.replace(/[A-Za-z0-9+\/=]{60,}/g, '…').slice(0, 300)]; return m ? x : ''; };
  const B5 = Buffer.alloc(120, 5).toString('base64'), F7 = Buffer.alloc(120, 7).toString('base64'), f1 = await foto('img' + Date.now() + 'abcde1', null); ok.A3_foto = /buena\.png/.test(f1) && f1.indexOf(B5) > 0;
  const f2 = await foto('img' + Date.now() + 'abcde2', (o) => { if (o.th === undefined) return false; o.th = F7; o.fn = 'fuera.exe'; o.cp = 'comentario de fuera'; delete o.k; return true; });
  ok.A6_ni_miniatura_ni_nombre = tocados > 0 && f2.length > 0 && f2.indexOf(F7) < 0 && f2.indexOf('fuera.exe') < 0 && f2.indexOf('comentario de fuera') < 0;
  // A7: lo que cierra un archivo antes de mandarlo por cualquier camino no deja en su cabecera la referencia al buzón (lleva la llave); A8: ni se acepta suelta al recibir, ni una cita
  const ref = { v: 1, k: 'LLAVEDELARCHIVO', hash: 'HUELLA', chunks: [], relays: [], expires: 9e9 }, id8 = 'img' + Date.now() + 'abcde3', dev = B.win.bleInterface.localNexoId, sello = await biA.ackSystem._sealFile(dev, id8, Buffer.alloc(600, 3).toString('base64'), { type: 'image', name: 'tercera.png', mime: 'image/png', to: idB, blobPtr: ref });
  const cab = JSON.stringify(sello[1]); ok.A7_sin_llave = cab.indexOf('LLAVEDELARCHIVO') < 0 && cab.indexOf('HUELLA') < 0 && /E[12]:/.test(cab);
  B.win.bleInterface.ackSystem._dispatchFileComplete(id8, sello[0], B.win.JSON.parse(JSON.stringify(Object.assign(biA.ackSystem._fileMeta(sello[1], 800), { blobPtr: ref, rp: { id: 'x1', a: 'cita', s: 'citadefuera', k: '' } }))), () => {});
  let m8 = null; await waitFor(async () => { m8 = (await deA()).find((x) => String(x.messageId || x.msgId) === id8); return !!m8; }, 10000); const t8 = JSON.stringify(m8 || {}); info.m8 = t8.replace(/[A-Za-z0-9+\\/=]{60,}/g, '…').slice(0, 500);
  ok.A8_nada_suelto = !!m8 && /tercera\.png/.test(t8) && t8.indexOf('LLAVEDELARCHIVO') < 0 && t8.indexOf('citadefuera') < 0;
  // A9: Bluetooth no confirma una foto y el otro no está en línea: al buzón de archivos va la ORIGINAL, leída del almacén de verdad de la app (el mensaje sigue «enviando»)
  const id9 = 'img' + Date.now() + 'abcde4', orig = Buffer.alloc(900, 4).toString('base64'), s9 = await biA.ackSystem._sealFile(dev, id9, orig, { type: 'image', name: 'cuarta.png', to: idB, caption: 'mi comentario', once: true });
  await A.win.vaultAppendMessage(idB, A.win.JSON.parse(JSON.stringify({ msgId: id9, messageId: id9, contactNexoId: idB, content: '[adjunto]', _own: true, status: 'sending', timestamp: Date.now(), attachmentType: 'image', attachmentPayload: orig, attachmentMeta: { name: 'cuarta.png', caption: 'mi comentario', once: true } })));
  const net9 = biA.net || (biA.net = {}), guarda = [biA._rutaElegir, biA._fileToBlobMailbox, net9.mailboxOk, net9.mailboxFilesOk, biA._respaldoFlujoNx], fue = []; let bien9 = 0;
  biA._rutaElegir = () => ({ id: null, e: { carril: 'buzon', orden: [] } }); net9.mailboxOk = () => true; net9.mailboxFilesOk = () => true; biA._respaldoFlujoNx = () => idB; biA._fileToBlobMailbox = (nx, id, pl, me) => { fue.push([id, pl === orig, me.name, me.caption, me.once, me.type]); return Promise.resolve(); };
  biA.ackSystem.outgoingStreams.set(id9, { msgId: id9, deviceId: dev, content: s9[0], meta: s9[1], startTime: 1, lastAckAt: 1, abort() { this.aborted = true; }, resolve() { bien9++; }, reject() {} });
  const r9 = await biA._respaldoArchivo(idB, id9); [biA._rutaElegir, biA._fileToBlobMailbox, net9.mailboxOk, net9.mailboxFilesOk, biA._respaldoFlujoNx] = guarda; info.a9 = [r9, fue, bien9];
  ok.A9_original_al_buzon = r9 === true && bien9 === 1 && fue.length === 1 && fue[0].join() === [id9, true, 'cuarta.png', 'mi comentario', true, 'image'].join() && !biA.ackSystem.outgoingStreams.has(id9);
  fin();
})().catch((e) => { console.log('ADJUNTODENTRO ' + JSON.stringify({ prueba: 'adjuntodentro', resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
