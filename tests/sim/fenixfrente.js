// F-170 (resto de Fénix, 25-12): un adjunto del respaldo que CEDE porque la persona volvió a la app no es un fallo del contacto. Antes se le
// saltaba 300 s (segColdMs) y, al dejar la app, el respaldo esperaba sin motivo. Dos teléfonos, solo internet: el respaldo va a mitad, la app de
// quien lo envía vuelve al frente (por el evento real) y cede; al dejarla, sigue y llega entero mucho antes de acabar el castigo.
// Contraprueba: si el envío falla de verdad (contacto no disponible), se le sigue saltando.
// Uso: node fenixfrente.js <dir_build>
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
const FX = { pingMs: 6e8, lostMs: 6e9, tickMs: 3000, rebuildMs: 3000, segMin: 999, segMaxMs: 6e9, segCopies: 1, segColdMs: 90000 };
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
      if (type !== 'c' && P.busca.test(id)) { P.rx.push(id); const b = ak.incomingBuffers.get(id); if (b) { P.total = b.total; P.van = b.received; if (P.corte && b.received >= Math.ceil(b.total * 0.4)) { const c = P.corte; P.corte = null; c(); } } }
      return v;
    };
  };
  P.cuenta = P.cuenta.bind(P);
  return P;
}


// La app de la persona al frente o detrás, como lo dice el sistema
function alFrente(p, si) {
  Object.defineProperty(p.win.document, 'visibilityState', { configurable: true, get: () => (si ? 'visible' : 'hidden') });
  Object.defineProperty(p.win.document, 'hidden', { configurable: true, get: () => !si });
  p.win.document.dispatchEvent(new p.win.Event('visibilitychange'));
}

(async () => {
  const r = { prueba: 'fenixfrente', build: path.basename(buildDir) };
  const P = await pareja('C', 'D', 'CC:CC:CC:CC:CC'); r.internet = P.ok && P.internet !== null;
  if (r.internet) {
    P.busca = /^fxs_/; P.cuenta();
    const segs = () => ((json(P.nA, 'nexo_fenix_msgs.json') || {}).segs || []).filter((g) => g.med);
    const listo = () => { const l = segs(), st = ((json(P.nB, 'nexo_fenix_store.json') || {}).segs || {})[P.idA] || {}; return l.length >= 1 && l.every((g) => ((g.holders || {})[P.idB] || {}).ok && st[g.id] && st[g.id].bh === g.bh); };
    const mk = (k) => { const b = Buffer.alloc(165000); for (let i = 0; i < b.length; i++) b[i] = (i * k + 7) & 255; return b; };
    r.pin = await P.A.win.bleInterface.fenix.setPin('24681357');
    await openChatWith(P.A, 'D');
    const mitad = new Promise((ok) => { P.corte = () => { alFrente(P.A, true); ok(true); }; });
    pickFile(P.A, 'uno.bin', mk(31));
    r.a_mitad = await Promise.race([mitad, sleep(45000).then(() => false)]);
    if (r.a_mitad) {
      r.cedio = (await waitFor(() => logs.some((l) => /Respaldo Fénix cede/.test(l)) && !P.A.win.bleInterface.fenix.inflight.has(P.idB), 15000)) !== null;
      const n = P.rx.length; await sleep(5000); r.quieto_al_frente = P.rx.length - n <= 2 && !listo();
      alFrente(P.A, false); r.tardo_s = await waitFor(listo, 60000); r.sigue_al_dejarla = r.tardo_s !== null;
      const cold = P.A.win.bleInterface.fenix._segCold; r.sin_castigo = !cold[P.idB];
      const ack = P.A.win.bleInterface.ackSystem, sf = ack.sendFile;
      // Abrir y cerrar la app cada poco: a la tercera vez seguida que cede, descansa (si no, repetía el mismo envío en cada vuelta)
      { const fx = P.A.win.bleInterface.fenix, g = segs()[0], cede = Object.assign(new Error('cede'), { cede: 'frente' }); ack.sendFile = () => Promise.reject(cede);
        const van = []; for (let i = 0; i < 3; i++) { await waitFor(() => !fx.inflight.has(P.idB), 20000); await fx._putSeg(P.idB, 'net:' + P.idB, { id: g.id, ts: g.ts, bh: g.bh, blob: 'x', holders: {} }); van.push(cold[P.idB] > Date.now()); }
        r.cede_van = van; r.cede_descansa = van.join() === 'false,false,true'; delete cold[P.idB];
        const D0 = P.A.win.Date.now; let mas = 0; P.A.win.Date.now = () => D0.call(P.A.win.Date) + mas; // repartidas en el día no son seguidas
        for (let i = 0; i < 3; i++) { mas += 11 * 60000; await fx._putSeg(P.idB, 'net:' + P.idB, { id: g.id, ts: g.ts, bh: g.bh, blob: 'x', holders: {} }); } r.cede_sueltas = !cold[P.idB]; P.A.win.Date.now = D0; ack.sendFile = sf; }
      // Contraprueba: el que falla es el contacto
      ack.sendFile = (d, id, x, m) => (m && m.type === 'fenix' ? Promise.reject(Object.assign(new Error('Contacto no disponible: queda pendiente'), { code: 'PEER_ABSENT' })) : sf.call(ack, d, id, x, m));
      await openChatWith(P.A, 'D'); pickFile(P.A, 'dos.bin', mk(37));
      r.fallo_si_castiga = (await waitFor(() => cold[P.idB] > Date.now(), 25000)) !== null;
    }
  }
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = !r.errores.length && ['internet', 'a_mitad', 'cedio', 'quieto_al_frente', 'sigue_al_dejarla', 'sin_castigo', 'cede_descansa', 'cede_sueltas', 'fallo_si_castiga'].every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('FENIXFRENTE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_fenixfrente.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FENIXFRENTE ' + JSON.stringify({ prueba: 'fenixfrente', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); fs.writeFileSync(path.join(__dirname, 'last_logs_fenixfrente.txt'), logs.join('\n')); process.exit(1); });
