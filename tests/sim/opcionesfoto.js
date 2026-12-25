// Las opciones de una foto o un archivo (una vez, comentario, tipo, medidas) llegan como las eligió quien lo manda. Dos teléfonos con la app entera por Bluetooth:
//  C1 una foto normal llega normal, con sus medidas; C2 una «ver una vez» llega así; C3 y C4 valen las opciones que van dentro del cifrado, también si la cabecera llega
//  incompleta; C5 y C6 un contacto con una versión anterior, o una foto que ya estaba en camino al actualizar, como siempre: normal y con su contenido; C7 un documento nunca
//  pasa a «una vez»; C8 un comentario muy largo no estropea las opciones; C9 el tipo, las medidas y el vídeo al que pertenece un archivo, los de dentro; C10 y si no
//  se pueden leer, vale lo más prudente; C11 un reloj que estuvo adelantado no lo cambia.
// Uso: node opcionesfoto.js <dir_build>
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
  const fin = (error) => { const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error'); console.log('OPCIONESFOTO ' + JSON.stringify({ prueba: 'opcionesfoto', mal, info, ok, error, resultado: mal.length ? 'FALLO' : 'OK' })); try { fs.writeFileSync(path.join(__dirname, 'last_logs_opcionesfoto.txt'), logs.join('\n')); } catch (e) {} process.exit(mal.length ? 1 : 0); };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts); [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA, { NEXO_AUTODIAG_SCAN_MS: 3600000 }), boot('B', nB, { NEXO_AUTODIAG_SCAN_MS: 3600000 })]);
  const biA = A.win.bleInterface, idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase(), deA = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && !m.hidden);
  biA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) return fin('no empareja'); click(A.win, add); await sleep(1500); if (A.win.document.getElementById('ble-panel').classList.contains('active')) biA.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B'); ok.C0_enlace = (await waitFor(async () => (await deA()).some((m) => m.content === 'hola B'), 30000)) !== null; if (!ok.C0_enlace) return fin();
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A'), 30000);

  // «cambia» toca el paquete tal como llega a B, antes de que la app lo lea
  const emite = nB.emit.bind(nB); let cambia = null, tocados = 0;
  nB.emit = (n, d) => { if (cambia && n === 'onPayloadReceived') for (const c of ['data', 'content', 'payload']) { let o = null; try { o = JSON.parse(d[c]); } catch (e) {} if (o && o.t === 'f' && o.i === 0 && cambia(o) !== false) { delete o.k; if (o.kc) o.kc = require('./trozos_salida').sumaCab(o); d = Object.assign({}, d, { [c]: JSON.stringify(o) }); tocados++; } } return emite(n, d); };
  const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(3000, 9)]).toString('base64'), PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(3000, 9)]).toString('base64');
  let n = 0; const nuevoId = (t) => 'msg' + (t || Date.now()) + 'abcd' + (n++);
  const manda = async (id, meta, f, b64) => {
    tocados = 0; cambia = f; biA.sendFile(idB, id, b64 || PNG, Object.assign({ type: 'image', name: 'buena.png', mime: 'image/png', format: 'png', width: 120, height: 90 }, meta)).catch(() => {});
    let m = null; await waitFor(async () => { m = (await deA()).find((x) => String(x.messageId || x.msgId || x.id) === id); return !!m; }, 40000); cambia = null;
    const a = (m && m.attachmentMeta) || {}, r = { llego: !!m, once: a.once === true, tipo: m && m.attachmentType, w: a.width, cp: a.caption, hdFor: a.hdFor || null, t: tocados }; info[id.slice(-5)] = Object.assign({}, r, { cp: r.cp && r.cp.length }); return r;
  };
  const sinSello = (o) => { delete o.xs; }, ficha = (f) => { const l = B.win.vaultLoadContacts(), c = l.find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === idA); if (f) { f(c); B.win.vaultSaveContacts(l); } return c; };
  let r = await manda(nuevoId(), {}, null); ok.C1_normal = r.llego && !r.once && r.w === 120 && r.tipo === 'image';
  r = await manda(nuevoId(), { once: true, caption: 'hola' }, null); ok.C2_una_vez = r.llego && r.once && r.cp === 'hola';
  r = await manda(nuevoId(), { once: true }, sinSello); ok.C3_sigue_una_vez = r.llego && r.t > 0 && r.once;
  r = await manda(nuevoId(), { once: true }, (o) => { delete o.xs; o.tp = 'file'; o.cp = 'de fuera'; }); ok.C4_tambien = r.llego && r.t > 0 && r.once && r.tipo === 'image' && !r.cp;
  r = await manda(nuevoId(1700000000000), {}, sinSello); ok.C6_en_camino = r.llego && r.t > 0 && !r.once;
  r = await manda(nuevoId(), { type: 'file', name: 'doc.pdf', mime: 'application/pdf', format: 'pdf' }, sinSello, PDF); ok.C7_documento = r.llego && r.t > 0 && !r.once && r.tipo === 'file';
  const largo = '好'.repeat(1000); r = await manda(nuevoId(), { once: true, caption: largo }, null); ok.C8_largo = r.llego && r.once && r.cp === largo;
  const v = nuevoId(); await manda(v, {}, null);
  r = await manda(nuevoId(), {}, (o) => { o.hf = v; o.w = 7; o.tp = 'video'; }); ok.C9_lo_de_dentro = r.llego && r.t > 0 && r.w === 120 && r.tipo === 'image' && !r.hdFor;
  r = await manda(nuevoId(), {}, (o) => { o.hf = v; o.xs = String(o.xs || 'E2:x').slice(0, -6) + 'AAAAAA'; }); ok.C10_sello_roto = r.llego && r.t > 0 && r.once && !r.hdFor;
  const an = Date.now() + 3e10; ficha((c) => { c.xa = { d: an, t: an, p: c.publicKey }; }); await manda(nuevoId(), {}, null); r = await manda(nuevoId(), { once: true }, sinSello); ok.C11_reloj = r.llego && r.t > 0 && r.once;
  ficha((c) => { delete c.xa; }); r = await manda(nuevoId(), {}, sinSello); ok.C5_version_anterior = r.llego && r.t > 0 && !r.once;
  fin();
})().catch((e) => { console.log('OPCIONESFOTO ' + JSON.stringify({ prueba: 'opcionesfoto', resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
