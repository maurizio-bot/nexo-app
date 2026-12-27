// F-229 (diagnóstico del dueño 27-12, 3961): a un contacto que me compartieron no le salía nada: la tarjeta llegó sin su clave (quien la
// compartió tampoco la había aceptado aún, S-7) y a quien pedía su clave por internet el otro no le contestaba, porque no lo tiene agregado.
// Tres teléfonos con la app entera, cada uno en su sitio (sin Bluetooth entre ellos) y relés de mentira; se comparte, se agrega, se escribe y
// se acepta con los botones de verdad. Ana se apaga después de compartir: no puede hacer de puente. Un cuarto teléfono se hace pasar por Carla.
//  T1 llega la tarjeta, sin clave, y se agrega · T2 al escribirle, a Carla le llega la solicitud de Beto (una, aunque escriba más)
//  T3 el «sí» de quien dice ser Carla con otra clave no entra · T4 con el «sí» de Carla su clave queda en espera de «Aceptar y enviar»
//  T5 al aceptarla, a Carla le llega lo escrito, una vez y por internet · T6 sin escribirle no se le manda nada
// Uso: node tarjetasinclave.js <dir_build>   (TSC_CON=1: la tarjeta con su clave)
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), CON = process.env.TSC_CON === '1';
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, nearAutoAccept: false };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().slice(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, bi: win.bleInterface, id: win.bleInterface.localNexoId.toLowerCase() };
}
const click = (p, el) => !!el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true, cancelable: true }));
const con = (p, q) => p.win.vaultLoadContacts().find((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === q.id);
async function hay(fn, ms) { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > (ms || 12000)) return null; await sleep(150); } }
const abre = async (p, q) => { await p.bi.openChat(q.id); await sleep(500); };
const escribe = (p, x) => { const i = p.win.document.getElementById('message-input'); i.value = x; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p, p.win.document.getElementById('send-btn')); };

(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio(), nat = ['A', 'B', 'C', 'D'].map((n, i) => new NativePhone(n, [n + n, n + n, n + n, n + n, n + n, '0' + (i + 1)].join(':'), Object.assign({}, base, { wifi: 'red' + n })));
  nat.forEach((n) => { radio.add(n); n.load(); });
  nat.forEach((a, i) => nat.slice(i + 1).forEach((b) => radio.block(a, b)));
  const [A, B, C, D] = await Promise.all(nat.map((n) => boot(n.name, n)));
  const r = { prueba: 'tarjetasinclave' }, fallos = [];
  const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 300) : '')); };
  const amigos = async (p, q) => { await p.bi.addByNexoId(q.id); await hay(() => q.bi.pendingRequests().some((x) => x.id === p.id)); await q.bi.acceptRequest(p.id); await hay(() => p.bi.pendingRequests().some((x) => x.id === q.id)); await p.bi.acceptRequest(q.id).catch(() => 0); return !!con(p, q) && !!con(q, p); };
  try {
    ok('T0_en_internet', await hay(() => [A, B, C, D].every((p) => p.bi.net && p.bi.net.online()), 20000));
    ok('T0_A_tiene_a_los_dos', (await amigos(A, B)) && (await amigos(A, C)) && !con(B, C) && !con(C, B));
    await sleep(3000);
    // La clave de Carla le llegó a Ana por el buzón y aún no la ha aceptado en el chat: el estado que deja _noteNetKey (S-7)
    if (!CON) { const cs = A.win.vaultLoadContacts(), c = cs.find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === C.id); c.pkHearsay = 1; c.kv = 'net'; c.netHold = 1; A.win.vaultSaveContacts(cs); }
    await abre(A, B); click(A, A.win.document.querySelector('.attach-menu-item[data-type="contact"]')); await sleep(400);
    const hoja = A.win.document.getElementById('nexo-share-sheet'), cb = hoja && hoja.querySelector('.nexo-pick-row input');
    if (cb) { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); click(A, hoja.querySelector('#nexo-share-send')); }
    await abre(B, A); const tj = await hay(() => B.win.document.querySelector('#messages-container .contact-card .contact-card-add'), 25000);
    ok('T1_llega_la_tarjeta', tj); await sleep(1500);
    A.win.close(); nat[0].setOffline(true); await sleep(1500); click(B, tj); // Ana apaga el teléfono: ya no puede hacer de puente await sleep(500);
    ok('T1_agregada_' + (CON ? 'con' : 'sin') + '_clave', con(B, C) && !!con(B, C).publicKey === CON, con(B, C));
    const pide = () => C.bi.pendingRequests().filter((x) => x.id === B.id), leidos = async () => (await C.win.vaultLoadMessages(B.id)).map((x) => x.content || x.text).filter((x) => /Carla/.test(x || ''));
    await sleep(6000); ok('T6_sin_escribir_nada', pide().length === 0);
    await abre(B, C); escribe(B, 'hola Carla'); await sleep(1500); escribe(B, '¿Carla?'); const t0 = Date.now();
    ok('T2_llega_la_solicitud', await hay(() => pide().length === 1, 30000)); r.solicitud_seg = Math.round((Date.now() - t0) / 1000);
    if (!CON) {
      D.bi.net.me = () => C.id; await D.bi.net.sendRequest(B.id, 'acc', 'Carla', { sealTo: B.win.vaultLoadContacts && (await B.bi._kxPacketBase()).pk }); // de verdad por los relés, con SU clave
      await sleep(5000); ok('T3_otra_clave_no_entra', con(B, C) && !con(B, C).publicKey && !con(B, C).pendingKey, con(B, C));
    }
    if (pide().length) await C.bi.acceptRequest(B.id);
    if (!CON) {
      const boton = () => B.win.document.querySelector('.e2e-accept');
      ok('T4_en_espera', await hay(() => con(B, C).netHold === 1 && boton(), 30000), con(B, C)); ok('T4_nada_antes', (await leidos()).length === 0);
      click(B, boton());
    }
    ok('T5_le_llega', await hay(async () => (await leidos()).length >= 2, 60000), con(B, C)); await sleep(3000);
    const l = (await leidos()).sort().join('|'); ok('T5_una_vez', l === 'hola Carla|¿Carla?', l); r.seg = Math.round((Date.now() - t0) / 1000);
  } catch (e) { fallos.push('excepción ' + String(e && e.stack || e).slice(0, 400)); }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  fs.writeFileSync(path.join(__dirname, 'last_logs_tarjetasinclave.txt'), logs.join('\n'));
  console.log('TARJETASINCLAVE ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
