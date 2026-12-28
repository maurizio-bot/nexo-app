// #64 base del simulador (B38, 20-12): arnés de dos teléfonos de la build (jsdom + Radio + relés locales), sacado de presenciae2e.js,
// con RELOJ FALSO común a todo el mundo simulado (node + cada ventana): saltar(ms) = fondo/doze (el reloj de pared avanza, los timers NO
// corren mientras tanto: así llegan los diagnósticos reales de «fondo 5 h»); el tiempo real sigue corriendo igual después.
// Uso: const S = require('./sim_base'); const w = await S.mundo(buildDir); ... await w.fin();
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };

// Reloj falso: un solo desfase para node y cada ventana (los timers usan el reloj monotónico y no se enteran del salto)
function crearReloj() {
  const real = Date.now.bind(Date);
  const R = { desfase: 0, ahora: () => real() + R.desfase, ventanas: [] };
  R.instalar = (D) => { D.now = R.ahora; R.ventanas.push(D); };
  R.saltar = (ms) => { R.desfase += ms; };
  R.instalar(Date);
  return R;
}

class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.resolve(Buffer.from('')); } }
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); } send() { throw new Error('sin red'); } close() {} }

async function mundo(buildDir) {
  const reloj = crearReloj();
  const logs = [], T0 = Date.now();
  const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
  const relays = [new NostrRelay(), new NostrRelay()];
  const RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const TAG = (p) => 'p=' + p.name + '_';

  async function boot(p) {
    p.native.listeners = new Map();
    p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
    const vc = new VirtualConsole();
    ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
    const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
      url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(win) {
        reloj.instalar(win.Date);
        (p.ls || []).forEach(([k, v]) => win.localStorage.setItem(k, v)); // reabrir(): la vista web conserva lo suyo
        win.NEXO_NET_RELAYS = RELAYS.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
        let vis = 'visible'; p.setVis = (v) => { vis = v; try { win.document.dispatchEvent(new win.Event('visibilitychange')); } catch (e) {} };
        Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
        win.Capacitor = { Plugins: { NexoBLE: p.native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
        const Real = win.WebSocket;
        const tagged = (u) => { try { const x = new URL(String(u)); if (x.hostname === '127.0.0.1') { x.searchParams.set('p', p.name + '_'); return x.toString(); } } catch (e) {} return u; };
        const WS = function (u, pr) { if (p.noNet) return new NoNetWS(u); return pr ? new Real(tagged(u), pr) : new Real(tagged(u)); };
        WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3; WS.prototype = Real.prototype;
        win.WebSocket = WS;
      },
    });
    const win = dom.window;
    for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
    await sleep(800);
    p.win = win; p.bi = win.bleInterface; p.net = win.bleInterface.net; p.id = win.bleInterface.localNexoId.toLowerCase();
    return p;
  }
  // Android mató el proceso (cerrar) y al rato se vuelve a abrir la app (boot): el disco y lo de la vista web siguen
  function cerrar(p) { const L = p.win.localStorage; p.ls = Object.keys(L).map((k) => [k, L.getItem(k)]); try { p.net._closeAll(); } catch (e) {} p.win.close(); }
  const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  async function openChatWith(p, name) {
    let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => [].concat(name).indexOf((r.querySelector('.ble-contact-name') || {}).textContent) >= 0); if (!row) await sleep(100); }
    click(p.win, row); await sleep(600); return !!row;
  }
  async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
  function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
  async function addFound(p, name) {
    let add = null;
    const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
    for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
    click(p.win, add); await sleep(2000);
    return !!add;
  }
  async function waitFor(fn, ms) { const t0 = Date.now() - reloj.desfase; while (Date.now() - reloj.desfase - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - reloj.desfase - t0) / 100) / 10; } catch (e) {} await sleep(250); } return null; }
  function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((r) => r.muteTag(TAG(p))); }
  function online(p) { p.noNet = false; relays.forEach((r) => r.wakeTag(TAG(p))); p.native.setNetwork('cell'); }

  // Dos teléfonos emparejados por BT que luego solo se oyen por internet (cada uno ya tiene la llave de presencia del otro)
  async function pareja() {
    const A = { name: 'A', native: new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })) };
    const B = { name: 'B', native: new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' })) };
    [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
    await boot(A); await boot(B);
    A.bi.togglePanel(); const ok = await addFound(A, 'B'); A.bi.togglePanel();
    if (!ok) throw new Error('no empareja');
    radio.block(A.native, B.native);
    await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000); await closeChat(A);
    await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2000); await closeChat(B);
    const llaves = await waitFor(() => !!(A.net.state.peerPres && A.net.state.peerPres[B.id] && B.net.state.peerPres && B.net.state.peerPres[A.id]), 30000);
    return { A, B, llaves };
  }
  async function fin() { await Promise.all(relays.map((x) => x.stop())); }
  return { reloj, logs, relays, radio, sleep, waitFor, offline, online, boot, cerrar, pareja, openChatWith, closeChat, sendText, fin };
}

module.exports = { mundo, crearReloj, sleep };
