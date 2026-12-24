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


(async () => {
  const r = { prueba: 'nombresellado', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  // El teléfono de en medio: todo lo que le llega a B pasa por aquí, y solo puede tocar lo que va fuera del cifrado
  let toca = null; const emite = nB.emit.bind(nB);
  nB.emit = (ev, d) => {
    if (toca && ev === 'onPayloadReceived' && d && typeof d.content === 'string') {
      let o = null; try { o = JSON.parse(d.content); } catch (e) {}
      if (o && toca(o)) { const t = JSON.stringify(o); d = Object.assign({}, d, { content: t, data: t }); }
    }
    return emite(ev, d);
  };
  const A = await boot('A', nA), B = await boot('B', nB), bi = B.win.bleInterface;
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = bi.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) out(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }), 1);
  await openChat(A, idB); typeSend(A, 'hola B');
  await waitFor(async () => (await has(B, idA, 'hola B')), 30000);
  const largo = (t) => t + ' ' + 'abcdefghij '.repeat(400);
  let tocados = 0;
  // B pierde su libreta (como al volver a una copia de antes) y A le escribe
  const caso = async (texto, f) => {
    B.win.vaultSaveContacts([]); bi._reqSave('nexo_req_in', []); bi._held = []; await sleep(300);
    tocados = 0; toca = f && ((o) => { const s = f(o); if (s) tocados++; return s; });
    typeSend(A, texto);
    const s = await waitFor(() => bi.pendingRequests().some((x) => x.id === idA && x.msg), 40000);
    const q = bi.pendingRequests().find((x) => x.id === idA) || {}; toca = null;
    // se acepta y se lee (y su ✓✓ deja libre lo siguiente)
    if (s !== null) await bi.acceptRequest(idA);
    const lee_s = s === null ? null : await waitFor(() => has(B, idA, texto.substring(0, 4)), 30000);
    await waitFor(async () => delivered(await statusOf(A, idB, texto.substring(0, 4))), 30000);
    return { s, nombre: q.name, tocados, es: q.id === idA, lee_s };
  };
  const falso = (sin) => (o) => {
    let si = false;
    if (o.type === 'chat' && o.payload && o.payload.senderName) { o.payload.senderName = 'Banco'; si = true; }
    if (o.t === 'c' && o.f) { o.f = 'Banco'; si = true; }
    if (si && sin) ['sf', 'sl', 's2', 's3'].forEach((k) => delete o[k]);
    return si;
  };
  r.N1 = await caso('[N1] corto'); r.N2 = await caso(largo('[N2]'));
  r.N3 = await caso('[N3] corto', falso()); r.N4 = await caso(largo('[N4]'), falso());
  r.N5 = await caso('[N5] corto', falso(true));
  const nom = A.win.bleInterface.localDeviceName;
  r.ok = { N1: r.N1.nombre === nom, N2: r.N2.nombre === nom.substring(0, 12), N3: r.N3.es && r.N3.tocados > 0 && r.N3.nombre === '', N4: r.N4.es && r.N4.tocados > 0 && r.N4.nombre === '', leidos: ['N1', 'N2', 'N3', 'N4', 'N5'].every((k) => r[k].lee_s !== null), N5: r.N5.es && r.N5.tocados > 0 && r.N5.nombre === '' };
  r.resultado = Object.values(r.ok).every(Boolean) ? 'OK' : 'FALLO';
  out(r, r.resultado === 'OK' ? 0 : 1);
})().catch((e) => out({ resultado: 'FALLO', error: String(e && e.stack || e) }, 1));
