// F-217 (dos teléfonos reales, 26-12): un mensaje corto y callado a quien tiene la app detrás se repetía sin fin por el Wi-Fi local (y el
// Bluetooth): ese enlace sigue «listo» porque lo sostiene su teléfono, y nadie lo confirmaba aunque también había internet con él. Por qué no
// lo confirmó su parte nativa no quedó en el registro: aquí se simula tal cual (noBgNotify: la nativa no hace nada con lo que llega).
//  D1  con la nativa que sí confirma: corto, largo, callado y de grupo tienen su ✓✓ en ≤ 3 s, con el enlace de antes y tras abrir la app;
//  D2  el Wi-Fi que vuelve sin comprobar no se usa si hay otro camino (se tiraban las ✓✓): sin ningún reintento;
//  D3  nativa muda y sin internet: ≤ 12 envíos en 100 s (el envío y dos pruebas) y luego se espera;
//  D4  al despertar su app llega a los ≤ 5 s, una vez, con su ✓✓;
//  --net: nativa muda y con internet: a los ≤ 8 s está en su buzón, ≤ 5 envíos; el siguiente, igual; al despertar, cada uno una vez.
//  --puente: uno que salió por un puente y sigue sin ✓✓, con la app del otro dormida: cada vez que su Bluetooth volvía a quedar listo salía otra
//        vez directo (5 reintentos cada una). P1 con 4 enlaces rehechos, ninguna antes de su plazo (1, 2, 4… min desde la anterior), dure lo que dure la prueba; P2 al despertar, ya (≤ 5 s) y una.
//  --media: la app de B contesta la pregunta del nativo («corro») y no confirma nada: M1 su nativo guarda y confirma al volver a llegar (≤ 8 s),
//        también lo callado y por Bluetooth; M2 nunca una ✓✓ sin tenerlo en disco; M3 al despertar, UNA copia en el chat
// Uso: node dormidovueltas.js <dir_build> [--net | --puente | --media]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('-')) || path.join(__dirname, 'builds/wip'));
const SIN_PONG = false;
const base = { noNativePong: SIN_PONG, readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const CON_NET = process.argv.includes('--net');
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [], sale = {};
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
function instrument(native, pl, who) {
  if (who === 'A') ['lanSend', 'sendMessage'].forEach((k) => { const f = pl[k]; pl[k] = (a) => { const c = String((a && (a.content || a.message)) || ''); const m = /"msgId":"([^"]+)"/.exec(c); if (m && c.indexOf('"chat"') >= 0) sale[m[1]] = (sale[m[1]] || 0) + 1; return f(a); }; });
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  if (who !== 'A') return;
  const oS = pl.saveToFile;
  pl.saveToFile = (a) => { const len = String((a && a.content) || '').length; return oS(a); };
}
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 400))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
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
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}



const sleep2 = sleep;
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep2(250); } return null; }
(async () => {
  const r = { prueba: 'dormidovueltas', con_internet: CON_NET };
  const relay = new NostrRelay(); if (CON_NET) RELAYS = [await relay.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: null })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: null }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); const B = await boot('B', nB);
  const idB = B.win.bleInterface.localNexoId.toLowerCase(), idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) throw new Error('no empareja');
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(3000);
  nA.setWifi('casa'); nB.setWifi('casa');
  r.wifi = await waitFor(async () => logs.some((l) => /\[A\] log: \[WIFI\] Conectado con .* por Wi-Fi \(comprobado\)/.test(l)), 60000);
  const duerme = async () => { nB.setAppActive(false); nB.setFrozen(true); const bi = B.win.bleInterface; B.win.clearInterval(bi._supervisorTimer); bi._supervisorTimer = null; await sleep(1500); };
  const despierta = () => { nB.setFrozen(false); nB.setAppActive(true); const bi = B.win.bleInterface; bi._supervisorTimer = B.win.setInterval(() => bi._runSupervisorCycle(), bi._supervisorIntervalMs); };
  const manda = (k, t, q) => { const w = A.win, bi = w.bleInterface, id = (k === 'grupo' ? 'gm' : 'msg') + Date.now() + k + (k === 'grupo' ? '_' + idB.slice(2) : 'zzzz');
    if (q) { bi._quietOut = bi._quietOut || new w.Set(); bi._quietOut.add(id); }
    if (k === 'grupo') { bi._groupOut = bi._groupOut || new w.Map(); bi._groupOut.set(id, 'grabcd1234'); }
    w.vaultAppendMessage(idB, { msgId: id, messageId: id, contactNexoId: idB, content: t, _own: true, status: 'sending', timestamp: Date.now(), seq: bi.getNextSeq(), hidden: !!q });
    const x = { id, t0: Date.now(), t };
    bi.sendChatMessage(idB, t, id).then(() => { x.ok = Date.now() - x.t0; w.vaultUpdateMessageStatus && w.vaultUpdateMessageStatus(idB, id, 'sent'); }, () => { w.vaultUpdateMessageStatus && w.vaultUpdateMessageStatus(idB, id, 'pending'); });
    return x; };
  const est = async (x) => { const m = (await A.win.vaultLoadMessages(idB)).find((y) => (y.msgId || y.id) === x.id); return m ? m.status : null; };
  const visto = (x, ms) => waitFor(async () => /delivered|read/.test(String(await est(x))), ms);
  const enB = async (x) => (await B.win.vaultLoadMessages(idA)).filter((m) => (m.msgId || m.id) === x.id).length;
  const ACT = (n) => JSON.stringify({ type: 'nexo_act', act: 'nada', x: 'y'.repeat(n) });
  let ok = r.wifi !== null;
  if (process.argv.includes('--media')) {
    nB.setAppActive(false); nB.jsContesta = true; nB.setFrozen(true);
    const disco = (x) => (nB.bgInbox || []).some((y) => y.c.indexOf(x.id) >= 0), una = async (k, t, q) => { const x = manda(k, t, q); let sin = false; x.s = await waitFor(async () => { const d = A.win.bleInterface.ackSystem.isDone(x.id); if (d && !disco(x)) sin = true; return d; }, 9000); x.sin = sin; return x; };
    const l = await Promise.all([una('medio', 'hola a medias'), una('callado', ACT(5), true)]);
    nA.setWifi(null); nB.setWifi(null); await sleep(6000); l.push(await una('porbt', 'hola por bluetooth'));
    r.M1_visto_s = l.map((x) => x.s); r.M2_sin_disco = l.filter((x) => x.sin).length;
    nB.jsContesta = false; despierta(); await waitFor(async () => (await enB(l[0])) && (await enB(l[2])), 15000); await sleep(3000);
    r.M3_copias = [await enB(l[0]), await enB(l[2])];
    ok = ok && r.M1_visto_s.every((s) => s !== null && s <= 8) && !r.M2_sin_disco && r.M3_copias.every((n) => n === 1);
    r.resultado = ok ? 'OK' : 'FALLO'; console.log('DORMIDOVUELTAS ' + JSON.stringify(r));
    fs.writeFileSync(path.join(__dirname, 'last_logs_dormidovueltas.txt'), logs.join('\n')); process.exit(ok ? 0 : 1);
  }
  await duerme();
  if (process.argv.includes('--puente')) {
    // A se abre con B ya dormida: su Wi-Fi lo avala solo su teléfono (así estaba en el caso real)
    A.win.close(); nA.destroyActivity(); await sleep(1000); nA.load(); A = await boot('A', nA);
    r.reto_s = await waitFor(async () => A.win.bleInterface.lan.sinApp(idB), 20000); nB.opts.noBgNotify = true;
    const bi = A.win.bleInterface, id = 'msg' + Date.now() + 'puentezzz', re = new RegExp('\\[JUMP\\] ' + id + ' salió por un puente'), horas = () => logs.filter((l) => re.test(l)).map((l) => parseFloat(l)), van = () => horas().length;
    await A.win.vaultAppendMessage(idB, { msgId: id, messageId: id, contactNexoId: idB, content: 'por el puente', _own: true, status: 'sent', timestamp: Date.now(), seq: bi.getNextSeq() });
    bi._noteRelayedOut(id, idB); r.listos = 0;
    for (let i = 0; i < 4; i++) { const m = logs.length; nB.setOffline(true); await sleep(400); nB.setOffline(false); if (await waitFor(async () => logs.slice(m).some((l) => /\[A\].*Peer ready/.test(l)), 25000) !== null) r.listos++; await sleep(13000); }
    r.P1_directos = van(); r.P1_a_los_s = horas(); r.P1_pronto = r.P1_a_los_s.filter((h, i, l) => i && h - l[i - 1] < 60 * Math.pow(2, i - 1) - 0.2).length; // cada uno, no antes de su plazo (1, 2, 4… min)
    r.P1_envios = sale[id] || 0;
    if (nB.frozenQ) nB.frozenQ = nB.frozenQ.filter((x) => JSON.stringify(x).indexOf(id) < 0); // lo que le llegó dormida se pierde: solo vale lo que salga al despertar
    r.P2_sin_llegar = !A.win.bleInterface.ackSystem.isDone(id); nB.opts.noBgNotify = false; despierta();
    r.P2_visto_s = await waitFor(async () => A.win.bleInterface.ackSystem.isDone(id), 30000); await sleep(4000);
    r.P2_directos = van() - r.P1_directos; r.P2_copias = await enB({ id });
    ok = ok && r.reto_s !== null && r.listos >= 3 && r.P1_directos >= 1 && r.P1_pronto === 0 && r.P2_sin_llegar && r.P2_visto_s !== null && r.P2_visto_s <= 5 && r.P2_directos <= 1 && r.P2_copias === 1 /* F-195: puede llegarle por otro lado antes que el directo; en pantalla, una */;
    r.resultado = ok ? 'OK' : 'FALLO';
    console.log('DORMIDOVUELTAS ' + JSON.stringify(r));
    fs.writeFileSync(path.join(__dirname, 'last_logs_dormidovueltas.txt'), logs.join('\n'));
    process.exit(ok ? 0 : 1);
  }
  if (!CON_NET) {
    const tanda = async () => { const l = [['corto', 'hola corto'], ['callado', ACT(5), true], ['largo', 'x'.repeat(900)], ['calladolargo', ACT(900), true], ['grupo', 'algo del grupo', true]].map((a) => manda(...a)); const s = await waitFor(async () => { for (const x of l) if (x.ok === undefined) return false; return true; }, 15000); return { s, envios: l.map((x) => sale[x.id] || 0) }; };
    r.D1_enlace_de_antes = await tanda();
    nA.setAppActive(false); nA.setFrozen(true); await sleep(1000); nA.setWifi(null); await sleep(500); nA.setWifi('casa'); await sleep(3000); nA.setFrozen(false); nA.setAppActive(true); await sleep(1000);
    const m0 = logs.length; r.D2_wifi_sin_comprobar = await tanda();
    r.D2_reintentos = logs.slice(m0).filter((l) => /ACK timeout msgId/.test(l)).length;
    await sleep(6000);
    A.win.close(); nA.destroyActivity(); await sleep(1000); nA.load(); A = await boot('A', nA); await sleep(1500);
    r.D1_app_reabierta = await tanda();
    ok = ok && [r.D1_enlace_de_antes, r.D1_app_reabierta, r.D2_wifi_sin_comprobar].every((x) => x.s !== null && x.s <= 3.5) && r.D2_reintentos === 0;
    await waitFor(async () => logs.some((l) => /su teléfono demostró quién es/.test(l)), 20000);
  }
  nB.opts.noBgNotify = true; const m1 = logs.length;
  const a = manda('mudo', ACT(5), true); await sleep(CON_NET ? 20000 : 100000);
  r.envios_locales = sale[a.id] || 0; r.salio_ms = a.ok === undefined ? null : a.ok;
  r.vueltas = logs.slice(m1).filter((l) => /\[A\] log: \[BLEInterface\] Reenviando/.test(l)).length;
  const todos = [a];
  if (CON_NET) { const b = manda('mudodos', ACT(6), true), c = manda('mudotres', 'texto normal'); todos.push(b, c); await sleep(12000); r.segundo = [b, c].map((x) => ({ envios: sale[x.id] || 0, ms: x.ok === undefined ? null : x.ok })); }
  const t1 = Date.now(); nB.opts.noBgNotify = false; despierta();
  r.al_despertar_s = await waitFor(async () => { for (const x of todos) if (!(await enB(x)) && x.t[0] !== '{') return false; return logs.some((l) => l.indexOf('[B]') > 0 && l.indexOf(a.id) > 0) || !!(A.win.bleInterface.ackSystem.isDone(a.id)); }, 30000);
  r.visto_s = await waitFor(async () => todos.every((x) => A.win.bleInterface.ackSystem.isDone(x.id)), 30000);
  await sleep(1500); const normal = todos.filter((x) => x.t[0] !== '{'); r.copias = []; for (const x of normal) r.copias.push(await enB(x));
  ok = ok && r.visto_s !== null && r.copias.every((n) => n === 1);
  if (CON_NET) ok = ok && r.salio_ms !== null && r.salio_ms <= 8000 && r.envios_locales <= 5 && r.segundo.every((x) => x.ms !== null && x.ms <= 8000 && x.envios <= 5);
  else ok = ok && r.envios_locales <= 12 && r.visto_s <= 5;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5); ok = ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DORMIDOVUELTAS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_dormidovueltas.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DORMIDOVUELTAS ' + JSON.stringify({ prueba: 'dormidovueltas', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_dormidovueltas.txt'), logs.join('\n')); process.exit(1); });
