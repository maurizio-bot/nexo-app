// El nombre de quien te escribe sin estar en tus contactos es el que él puso: un teléfono de en medio no lo puede cambiar (corto y largo).
//  N1 / N2  corto y largo sin tocar: la solicitud lleva su nombre;
//  N3 / N4  corto y largo con el nombre cambiado por el camino: sale su Nexbeat ID, no el nombre falso, y se puede aceptar y leer;
//  N5  con el sello quitado, tampoco sale el nombre falso.
// Imprime NOMBRESELLADO {json}. Uso: node nombresellado.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const { sumaCab } = require('./trozos_salida');
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
const vis = {}, preguntas = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] || 'visible' });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => (vis[name] || 'visible') === 'hidden' });
      win.confirm = (q) => { preguntas.push(String(q)); return true; };
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
async function openChat(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(600); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function typeSend(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
const has = async (p, cid, txt) => (await msgsOf(p, cid)).some((m) => !m.hidden && String(m.content).indexOf(txt) >= 0);
const statusOf = async (p, cid, txt) => { const m = (await msgsOf(p, cid)).find((x) => String(x.content).indexOf(txt) >= 0); return m ? m.status : null; };
const delivered = (st) => st === 'delivered' || st === 'read';
const msgNotifs = (n, chat, n0) => n.notifLog.slice(n0).filter((x) => x.chatId === chat && !x.call && !x.callEnd && !x.update);
const out = (r, code) => { console.log('NOMBRESELLADO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_nombresellado.txt'), logs.join('\n')); process.exit(code); };


const tiene = (p, nx) => p.win.bleInterface.getContacts().some((c) => String(c.nexoId || c.deviceUUID || '').toLowerCase() === nx && c.publicKey);
(async () => {
  const r = { prueba: 'nombresellado', build: path.basename(buildDir) };
  const radio = new Radio(), largo = (t) => t + ' ' + 'abcdefghij '.repeat(400);
  // Uno por caso, todos a la vez: escribe a B, que ya no los tiene (como al volver a una copia de antes)
  const CASOS = { N1: ['corto'], N2: [largo('largo')], N3: ['corto', {}], N4: [largo('largo'), {}], N5: ['corto', { sin: 1 }] };
  const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base)); radio.add(nB); nB.load();
  const NOMBRE = { N1: 'Eva', N2: 'Leo', N3: 'Gil', N4: 'Luz', N5: 'Iris' }, de = {}, tocados = {}; let toca = false;
  // El teléfono de en medio: todo lo que le llega a B pasa por aquí, y solo puede tocar lo que va fuera del cifrado
  const emite = nB.emit.bind(nB);
  nB.emit = (ev, d) => {
    if (toca && ev === 'onPayloadReceived' && d && typeof d.content === 'string') {
      let o = null, si = false; try { o = JSON.parse(d.content); } catch (e) {}
      const k = o && de[String(o.fr || o.from || '').toLowerCase()], f = k && CASOS[k][1]; if (!f) return emite(ev, d);
      if (o && o.type === 'chat' && o.payload && o.payload.senderName) { o.payload.senderName = 'Banco'; si = true; }
      if (o && o.t === 'c' && o.f) { o.f = 'Banco'; si = true; }
      if (si) { if (f.sin) ['nf', 'sl', 's2', 's3'].forEach((x) => delete o[x]); if (o.kc) o.kc = sumaCab(o); /* F-149: la suma no lleva clave, quien cambia algo la rehace: lo que lo descubre es el sello */ tocados[k] = (tocados[k] || 0) + 1; const t = JSON.stringify(o); d = Object.assign({}, d, { content: t, data: t }); }
    }
    return emite(ev, d);
  };
  const B = await boot('B', nB), bi = B.win.bleInterface, idB = bi.localNexoId.toLowerCase();
  B.win.NEXO_REQ_FLOOD = { min: 0, max: 100 };
  const P = {};
  await Promise.all(Object.keys(CASOS).map(async (k, i) => {
    const m = 'AA:AA:AA:AA:AA:0' + (i + 1), n = new NativePhone(NOMBRE[k], m, Object.assign({}, base)); radio.add(n); Object.keys(P).forEach((x) => radio.block(P[x].native, n)); P[k] = { native: n }; n.load();
    const p = P[k] = await boot(NOMBRE[k], n); p.id = p.win.bleInterface.localNexoId.toLowerCase(); de[p.id] = k;
    p.win.bleInterface.togglePanel(); p.ok = await addFound(p, 'B'); p.win.bleInterface.togglePanel();
    p.ok = p.ok && (await waitFor(async () => { if (bi.pendingRequests().some((x) => x.id === p.id)) await bi.acceptRequest(p.id); return tiene(p, idB) && tiene(B, p.id); }, 40000)) !== null; await openChat(p, idB);
  }));
  if (!Object.values(P).every((p) => p.ok)) out(Object.assign(r, { resultado: 'FALLO', error: 'no empareja', p: Object.keys(P).map((k) => [k, P[k].ok]) }), 1);
  // Se vacía hasta que se queda vacía 3 s seguidos: una solicitud de cerca que aún venía por el aire se acepta sola en el simulador y volvía a agregarlo
  toca = true; let desde = 0; const vacia = await waitFor(() => { if (bi.getContacts().length) { B.win.vaultSaveContacts([]); desde = 0; } if (!desde) desde = Date.now(); return Date.now() - desde >= 3000; }, 40000);
  if (vacia === null) out(Object.assign(r, { resultado: 'FALLO', error: 'la lista no se queda vacía' }), 1);
  bi.pendingRequests().forEach((x) => bi.rejectRequest(x.id)); // lo que mandó solo cada teléfono: que la solicitud la abra el mensaje escrito
  await Promise.all(Object.keys(CASOS).map(async (k) => {
    const p = P[k], t = '[' + k + '] ' + CASOS[k][0]; typeSend(p, t);
    const s = await waitFor(() => bi.pendingRequests().some((x) => x.id === p.id && x.msg), 45000), q = bi.pendingRequests().find((x) => x.id === p.id) || {};
    // se acepta y se lee
    if (s !== null) await bi.acceptRequest(p.id);
    r[k] = { s, nombre: q.name, tocados: tocados[k] || 0, lee_s: s === null ? null : await waitFor(() => has(B, p.id, '[' + k + ']'), 30000) };
  }));
  const falso = (k) => r[k].s !== null && r[k].tocados > 0 && r[k].nombre === '';
  r.ok = { N1: r.N1.nombre === 'Eva', N2: r.N2.nombre === 'Leo', N3: falso('N3'), N4: falso('N4'), N5: falso('N5'), leidos: Object.keys(CASOS).every((k) => r[k].lee_s !== null) };
  r.resultado = Object.values(r.ok).every(Boolean) ? 'OK' : 'FALLO';
  out(r, r.resultado === 'OK' ? 0 : 1);
})().catch((e) => out({ resultado: 'FALLO', error: String(e && e.stack || e) }, 1));
