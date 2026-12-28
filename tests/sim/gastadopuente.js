// F-230 (diag. del dueño 27-12 18:07, S23 con la 3968): un texto que salió por un puente y quedó a medias en A, ya sellado y partido, sigue luego por internet.
// B lo abrió, NEXO se cerró antes de guardarlo, y A volvía a mandar los MISMOS trozos: «llega otro intento», «llega repetido y no está guardado».
//  nuevo      B lo pide, A lo sella de nuevo y entra
//  cola       el pedido llega con los trozos viejos esperando turno para reanudarse: se tiran (volvían a salir, y a guardarse, después del pedido)
//             y una reanudación cortada deja libre su sitio (a la tercera, A no reanudaba nada más hasta reiniciar)
//  actualiza, soloA  con la versión vieja de verdad (NEXO_VIEJA) la primera parte. Sin NEXO_VIEJA (el CI) no se corren
// Uso: node gastadopuente.js <dir_build> <caso>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
let SKEW = 0, SINRED = true;

let buildDir = path.resolve(process.argv[2]); // cambia al actualizar (caso actualiza)
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let RELAYS = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { const D = win.Date, n0 = D.now; D.now = () => n0.call(D) + SKEW;  if (RELAYS) win.NEXO_NET_RELAYS = RELAYS; { const Real = win.WebSocket, No = function (u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); }; No.prototype = { send() { throw new Error('sin red'); }, close() {}, addEventListener() {}, removeEventListener() {} }; const WS = function (u, p) { return SINRED ? new No(u) : p ? new Real(u, p) : new Real(u); }; WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3; WS.prototype = Real.prototype; win.WebSocket = WS; } win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { const t0 = Date.now(); for (let i = 0; i < s * 5; i++) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; };


(async () => {
  const caso = process.argv[3] || 'nuevo', r = { prueba: 'gastadopuente', caso }, MSGF = /^nexo_vault_msgs_v2_/, nueva = buildDir, VIEJA = process.env.NEXO_VIEJA && path.resolve(process.env.NEXO_VIEJA);
  const fin = () => { console.log('GASTADOPUENTE ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_gastadopuente_' + caso + '.txt'), logs.join('\n')); process.exit(0); };
  const DOS = caso === 'actualiza' || caso === 'soloA';
  if (DOS) { if (!VIEJA || !fs.existsSync(path.join(VIEJA, 'dist'))) { r.resultado = 'OK'; r.nota = 'sin NEXO_VIEJA: no se corre'; fin(); } buildDir = VIEJA; }
  const rl = [new NostrRelay(), new NostrRelay()]; RELAYS = [await rl[0].start(), await rl[1].start()];
  const radio = new Radio(), nat = {}, P = {}, N = ['A', 'B', 'C'];
  N.forEach((n, i) => { const h = n + n; nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(N.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].win.bleInterface.localNexoId.toLowerCase();
  const clave = (a, b) => !!(P[a].win.vaultLoadContacts().find((c) => c.name === b) || {}).publicKey;
  for (const [x, y] of [['A', 'C'], ['C', 'B'], ['A', 'B']]) { // x agrega a y y le saluda
    const o = N.find((n) => n !== x && n !== y); radio.block(nat[x], nat[o]);
    P[x].win.bleInterface.togglePanel(); let add = null;
    const busca = () => { const f = Array.from(P[x].win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === y); return f && f.querySelector('button'); };
    for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = busca(); if (!add && !P[x].win.bleInterface.isScanning) click(P[x].win, P[x].win.document.getElementById('ble-scan-btn')); }
    click(P[x].win, add); await sleep(2000); P[x].win.bleInterface.togglePanel();
    await openChatWith(P[x], y); sendText(P[x], 'hola ' + y); await wait(() => clave(x, y) && clave(y, x), 40);
    await wait(async () => (await P[x].win.vaultLoadMessages(id(y))).some((m) => m.content === 'hola ' + y && /delivered|read/.test(m.status)), 40);
    P[x].win.dispatchEvent(new P[x].win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300);
    radio.unblock(nat[x], nat[o]);
  }
  const idA = id('A'), idB = id('B');
  radio.block(nat.A, nat.B); // A y B solo se alcanzan por C
  r.ruta_s = await wait(() => !!P.A.win.bleInterface.relay.relayHop(idB), 60);
  const mata = async (x) => { const n = nat[x]; n.vida = (n.vida || 0) + 1; P[x].win.close(); n.destroyActivity(); await sleep(400); }, abre = async (x) => { nat[x].load(); P[x] = await boot(x, nat[x]); };
  // A le escribe a B por C, y C no lo puede guardar: queda a medias en A, ya sellado y con el puente apuntado
  nat.C.failSaves = /^nexo_relay_/; const txt = 'L' + 'argo '.repeat(110) + 'fin';
  await openChatWith(P.A, 'B'); radio.block(nat.B, nat.C); sendText(P.A, txt);
  const mio = async () => (await P.A.win.vaultLoadMessages(idB)).find((m) => m._own && m.content === txt);
  await wait(async () => !!(await mio()), 20); const mid = (await mio()).msgId;
  r.a_medias_s = await wait(() => logs.some((l) => l.includes(mid) && /no quedó guardado en este puente|sin confirmar/.test(l)), 40);
  // C se va y vuelve el internet: A lo reanuda por ahí. B lo abre y se cierra antes de guardarlo
  radio.block(nat.A, nat.C); nat.B.failSaves = MSGF; SINRED = false; logs.push('=== INTERNET');
  ['A', 'B', 'C'].forEach((x) => { const n = P[x].win.bleInterface.net; n.relays.forEach((q) => { q.retryAt = 0; }); n.tick(); });
  r.en_linea_s = await wait(() => P.A.win.bleInterface.net.canReach(idB), 60);
  const enDisco = () => Array.from(nat.B.files.entries()).some(([f, c]) => MSGF.test(f) && String(c).includes('"msgId":"' + mid + '"'));
  r.abierto_s = await wait(() => logs.some((l) => /\[B\]/.test(l) && l.includes(mid) && /Mensaje recibido|sin guardar en el disco/.test(l)), 90); await sleep(500);
  logs.push('=== MUERE ' + mid); await mata('B'); await mata('C'); nat.B.failSaves = null; r.perdido = !enDisco(); r.estado0 = (await mio()).status; await sleep(1500);
  await mata('A'); SKEW = 11 * 3600000; await abre('A'); const ackA = P.A.win.bleInterface.ackSystem; let suelta = null;
  if (caso === 'cola') { ackA._resumeActive = 3; suelta = () => { ackA._resumeActive -= 3; ackA._pumpResume(); }; } // otras tres reanudaciones ocupan los tres sitios
  await abre('B');
  if (caso === 'cola') { r.en_cola = (await wait(() => ackA._resumeQueue.some((j) => j.tx.transferId === mid), 30)) !== null; await wait(() => logs.some((l) => /\[A\].*Desatasco.*reenvío 1/.test(l)), 60); r.queda_en_cola = ackA._resumeQueue.some((j) => j.tx.transferId === mid); suelta(); }
  const entra = (s) => wait(async () => enDisco() && /delivered|read/.test((await mio()).status), s);
  if (DOS) { r.vieja_entra_s = await entra(60); r.vieja_pide = logs.filter((l) => l.includes('llega repetido y no está')).length; await mata('A'); await mata('B'); buildDir = nueva; await abre('A'); if (caso === 'soloA') buildDir = VIEJA; await abre('B'); logs.push('=== ACTUALIZADOS'); }
  const n0 = logs.length; r.fin_s = await entra(90); await sleep(3000);
  r.activas = P.A.win.bleInterface.ackSystem._resumeActive;
  r.estado = (await mio()).status; r.veces = (await P.B.win.vaultLoadMessages(idA)).filter((m) => m.msgId === mid).length; r.pedido = logs.slice(n0).filter((l) => /\[B\].*le pido que reenvíe/.test(l)).length;
  r.resultado = r.perdido && r.fin_s !== null && r.veces === 1 && r.activas === 0 && (caso !== 'cola' || (r.en_cola === true && r.queda_en_cola === false)) ? 'OK' : 'FALLO'; fin();
})().catch((e) => { console.log('GASTADOPUENTE ' + JSON.stringify({ prueba: 'gastadopuente', resultado: 'FALLO', error: String(e && e.stack).slice(0, 300) })); fs.writeFileSync(path.join(__dirname, 'last_logs_gastadopuente_error.txt'), logs.join('\n')); process.exit(1); });
