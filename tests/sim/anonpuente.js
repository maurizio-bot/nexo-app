// F-120 (ciudad/caminata-4 y 5, 23-12): quien solo tiene desconocidos alrededor se quedaba sin camino. La conexión «de paso» con un NEXO anónimo se
// abría «para saber quién es» y nadie se lo preguntaba: seguía anónima, no servía de camino y a los 60 s se cerraba «sin uso».
// A y C son contactos y no se alcanzan; B, en medio, es contacto de D (lejos), así que no dice quién es en su anuncio. Solo Bluetooth.
//  D1  A escribe a C → llega, y A recibe el ✓✓;  D2  B no sabe qué dice, no gana contactos ni avisos;
//  D3  nadie dice quién es por esos enlaces: por radio no sale el NEXO ID, la clave pública ni el nombre de quien envía, ni los del puente, ni los
//      de quien confirma (el destino de cada sobre sí va a la vista, como siempre);
//  D5  sin nada pendiente, A no manda nada de esto a nadie;  D6  C contesta y llega.
// --viejo: B es la versión publicada (3738), contacto de C: el mensaje llega y A no dice quién es. (El ✓✓ no puede volver por ella.)
// Con NEXO_OLD_DIR=<dir_build>, esa versión de verdad (a mano; en el CI no está)
// Uso: node anonpuente.js <dir_build> [--viejo]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const viejo = process.argv.includes('--viejo'), oldDir = viejo && process.env.NEXO_OLD_DIR ? path.resolve(process.env.NEXO_OLD_DIR) : null;
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
// Lo que recibe cada teléfono por radio, por quién se lo manda (también lo que no llega a la app)
const air = {};
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) {
  const t = Buffer.isBuffer(chunk) || chunk instanceof Uint8Array ? Buffer.from(chunk).toString('latin1') : String(chunk);
  (air[this.name] = air[this.name] || []).push({ from: String(from), t });
  return orig.call(this, from, chunk, source);
};
const logs = [];
async function boot(name, native) {
  const dir = name === 'B' && oldDir ? oldDir : buildDir;
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(dir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(dir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
// Pulsa el "+" de la fila del teléfono `name` en "dispositivos nuevos" (puede haber otros listados)
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
const status = (p, text) => { const el = Array.from(p.win.document.querySelectorAll('#messages-container .message.own')).find((m) => m.textContent.indexOf(text) >= 0); const s = el && el.querySelector('.msg-status'); return s ? s.className.replace('msg-status status-', '') : null; };
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }

(async () => {
  const r = { prueba: 'anonpuente' }, mal = [];
  const ok = (k, v, info) => { r[k] = v === true ? true : (info === undefined ? v : info); if (v !== true) mal.push(k); };
  const radio = new Radio(), names = ['A', 'B', 'C', 'D'], nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, [n + n, n + n, n + n, n + n, n + n, '0' + (i + 1)].join(':'), Object.assign({}, opts)); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].win.bleInterface.localNexoId;
  const solo = (pares) => names.forEach((x, i) => names.slice(i + 1).forEach((y) => { if (pares.includes(x + y)) radio.unblock(nat[x], nat[y]); else radio.block(nat[x], nat[y]); }));
  solo(['AC', viejo ? 'BC' : 'BD']);   // cada pareja se agrega lejos de la otra
  const pareja = async (x, y) => {
    P[x].win.bleInterface.togglePanel(); await addFound(P[x], y); if (P[x].win.document.getElementById('ble-panel').classList.contains('active')) P[x].win.bleInterface.togglePanel(); await sleep(500);
    await openChatWith(P[x], y); await sendText(P[x], 'hola ' + y);
    const clave = (a, b2) => !!(P[a].win.vaultLoadContacts().find((c) => c.name === b2) || {}).publicKey;
    await waitFor(() => clave(x, y) && clave(y, x), 20000); await sleep(1500); await closeChat(P[x]);
    return clave(x, y) && clave(y, x);
  };
  if (viejo) { const a = await pareja('A', 'C'); solo(['BC']); ok('emparejan', a && await pareja('B', 'C')); }
  else ok('emparejan', (await Promise.all([pareja('A', 'C'), pareja('B', 'D')])).every(Boolean));
  if (viejo && !oldDir) { // la 3738 no conoce el enlace de paso: contesta con su NEXO ID y apunta el enlace al nombre que lee
    const bi = P.B.win.bleInterface, pre = bi._prePayload.bind(bi), man = bi._sendMessageNative.bind(bi), limpia = (x) => (typeof x === 'string' ? x.replace(/,"pa":1/, '').replace(/,"re":("[^"]*"|1)/, '') : x);
    bi._prePayload = (d) => pre(Object.assign({}, d, { content: limpia(d.content), data: limpia(d.data) }));
    bi._sendMessageNative = (d, c, ...x) => man(d, limpia(c), ...x);
    if (bi.relay.esPaso) { bi.relay.esPaso = () => null; bi.relay.pasoMarca = () => null; }
  }
  ok('de_verdad_anonimos', await waitFor(() => names.every((n) => (viejo && n === 'D') || !P[n].win.bleInterface._isVisible()), 5000) !== null);   // «Agregar» cerrado: nadie anuncia su NEXO ID
  const kxs = []; // lo que la app de B lee
  { const bi = P.B.win.bleInterface, orig2 = bi._prePayload.bind(bi); bi._prePayload = (d) => { kxs.push(String((d && (d.content || d.data)) || '')); return orig2(d); }; }
  names.forEach((n) => { air[n] = []; });
  solo(['AB', 'BC']);   // A–B–C; D se queda lejos
  await waitFor(() => P.A.win.bleInterface.relay.anon.size > 0, 40000);
  await sleep(4000);
  const nm = (x) => String(x || '').replace(/[:-]/g, '').toLowerCase();
  const recibio = (en, de) => air[en].filter((x) => [nm(nat[de].address), nm(nat[de].initAddress)].includes(nm(x.from))).map((x) => x.t).join('');
  const pk = (n) => { const o = P[n === 'A' ? 'C' : n === 'C' ? 'A' : 'D'].win.vaultLoadContacts().find((c) => c.name === n); return (o && o.publicKey) || ''; };
  // Quien contesta «llego a X» a una búsqueda repite el destino que le preguntaron; lo que no puede es decir que X es él (0 saltos)
  const sinDst = (t) => t.replace(/("type":"rp","id":"[^"]*","from":"[^"]*"),"dst":"[^"]*"(,"hops":[1-9])/g, '$1$2');
  const dice = (en, de, que) => { const t = sinDst(recibio(en, de)).toLowerCase(); return que.filter((q) => q && t.includes(String(q).toLowerCase())); };
  const tipos = (en, de) => air[en].filter((x) => [nm(nat[de].address), nm(nat[de].initAddress)].includes(nm(x.from)) && quien(de).some((q) => q && sinDst(x.t).toLowerCase().includes(q.toLowerCase()))).map((x) => x.t.slice(0, 160)).slice(0, 4).join(' || ');
  const quien = (n) => [id(n), pk(n).slice(0, 24)];
  ok('D5_sin_pendientes_nada', !/"type":"(kx|rq|rt)"/.test(recibio('B', 'A')), recibio('B', 'A').slice(0, 300));
  await openChatWith(P.A, 'C'); await sendText(P.A, 'SECRETO-corto');
  const llego = async () => (await P.C.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'SECRETO-corto');
  r.llega_s = await waitFor(llego, 75000); ok('D1_llega', r.llega_s !== null);
  r.check_s = r.llega_s === null ? null : await waitFor(() => ['delivered', 'read'].includes(status(P.A, 'SECRETO-corto')), 30000); if (!viejo) ok('D1_doble_palomita', r.check_s !== null);
  ok('D2_B_no_lo_lee', !kxs.some((t) => /SECRETO/.test(t)));
  ok('D2_B_sin_contactos_nuevos', P.B.win.vaultLoadContacts().map((c) => c.name).join() === (viejo ? 'C' : 'D') && P.A.win.vaultLoadContacts().map((c) => c.name).join() === 'C');
  if (!viejo) {
    await openChatWith(P.C, 'A'); await sendText(P.C, 'SECRETO-vuelta');
    r.vuelta_s = await waitFor(async () => (await P.A.win.vaultLoadMessages(id('C'))).some((m) => m.content === 'SECRETO-vuelta'), 75000); ok('D6_contesta', r.vuelta_s !== null);
  }
  if (!viejo) { // D7: un sobre para mí que llega directo por un enlace de paso (sin saltos) también se confirma sellado: antes salía a la vista y no valía
    const rA = P.A.win.bleInterface.relay, env = await P.C.win.bleInterface._sealString(id('A'), JSON.stringify(P.C.win.bleInterface._chatEnv('hola', 'msgD7', 9999, id('A'))), 'msgD7');
    const dev = [...rA._paso.values()].map((z) => z.dev).find((d) => rA.esPaso(d)); r.D7_enlace = !!dev; air.B = [];
    if (dev) { await P.A.win.bleInterface._prePayload({ deviceId: dev, content: env, data: env }); await sleep(1500); const t = recibio('B', 'A'); ok('D7_custodia', t.includes(JSON.parse(env).msgId)); }
    else ok('D7_custodia', false, 'sin enlace de paso');
  }
  await sleep(1500);
  r.oido_B_de_A = recibio('B', 'A').length; ok('D3_se_oyo', r.oido_B_de_A > 100);
  // De ida, A no dice quién es (de vuelta A es el destino: su NEXO ID va en el sobre de C, no en lo que manda A)
  ok('D3_A_no_dice_quien_es', dice('B', 'A', quien('A')).length === 0, tipos('B', 'A'));
  if (!viejo) {
    ok('D3_C_no_dice_quien_es', dice('B', 'C', quien('C')).length === 0, tipos('B', 'C'));
    ok('D3_B_no_dice_quien_es', dice('A', 'B', quien('B')).length + dice('C', 'B', quien('B')).length === 0, tipos('A', 'B') + ' | ' + tipos('C', 'B'));
    r.escaneo_B = kxs.filter((t) => /"type":"rq"/.test(t)).length;
  }
  r.registro_A = logs.filter((l) => /\[A\]/.test(l) && /\[JUMP\]|an[oó]nimo|se le pregunta|de paso|Buscando camino|sin uso/i.test(l)).slice(-12).map((l) => l.slice(0, 150));
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR/.test(l)).slice(0, 5);
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('ANONPUENTE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_anonpuente' + (viejo ? '_viejo' : '') + (process.env.NEXO_LOGS || '') + '.txt'), logs.join('\n'));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_anonpuente' + (viejo ? '_viejo' : '') + (process.env.NEXO_LOGS || '') + '.txt'), logs.join('\n')); process.exit(1); });
