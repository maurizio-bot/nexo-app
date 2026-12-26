// F-209 (dueño 26-12 13:50, S24, captura): lo interno de Nexbeat salía como una burbuja en el chat abierto. Regla: lo interno, o lo que llega
// sin remitente comprobado, no entra a un chat: ni se ve, ni se guarda, ni avisa, ni cuenta.
// Tres teléfonos (A, su contacto X con el chat abierto, su contacto V) y E, un aparato que nadie conoce. Todo por Bluetooth.
//  V  V, con la app dormida y algo pendiente para A, se acerca: conexión entrante, su pregunta interna y DESPUÉS se sabe quién es. El chat de X
//     sigue limpio, V recibe su respuesta y su mensaje pendiente llega al chat de V
//  E  un paquete interno y un texto cualquiera, sin remitente, con la app a la vista y oculta: nada en el chat, ni guardado, ni aviso, ni suceso
//  C  lo interno dentro de un mensaje de un contacto identificado: tampoco se pinta
//  G  lo que dejó guardado una versión anterior no se pinta al abrir ni sale en la lista; lo que escribió una persona, sí
//  L  lo legítimo entra: texto corto, respuesta de una sola letra, texto largo por trozos y el de V
// --nativo-nuevo: el nativo ya no lo sube a la app (como en el teléfono); sin él, la app sola tiene que pararlo.
// Uso: node internovisible.js <dir_build> [--nativo-nuevo]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]), NUEVO = process.argv.includes('--nativo-nuevo');
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, internoSube: !NUEVO };
const RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  let vis = 'visible';
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const p = { name, native, win };
  p.setActive = (active) => { vis = active ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(active); };
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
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
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_internovisible.txt'), logs.join('\n'));
const norm = (m) => String(m).toLowerCase().replace(/:/g, '');
const hex32 = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const INTERNO = JSON.stringify({ v: 1, type: 'oc', n: hex32, k: 'QUJDREVGR0hJSktM' });

(async () => {
  const r = { prueba: 'internovisible', nativo: NUEVO ? 'nuevo' : 'lo sube a la app' };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nX = new NativePhone('X', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  const nV = new NativePhone('V', 'CC:CC:CC:CC:CC:03', Object.assign({}, base)), nE = new NativePhone('E', 'EE:EE:EE:EE:EE:04', Object.assign({}, base));
  const todos = [nA, nX, nV, nE]; todos.forEach((n) => { radio.add(n); n.load(); });
  todos.forEach((n) => { if (n !== nE) radio.block(n, nE); }); radio.block(nX, nV);
  const A = await boot('A', nA), X = await boot('X', nX), V = await boot('V', nV);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = id(A), idX = id(X), idV = id(V);
  A.win.bleInterface.togglePanel(); const a1 = await addFound(A, 'X'), a2 = await addFound(A, 'V'); A.win.bleInterface.togglePanel();
  if (!a1 || !a2) { r.error = 'no empareja'; r.resultado = 'FALLO'; console.log('INTERNOVISIBLE ' + JSON.stringify(r)); save(); process.exit(1); }
  await openChatWith(A, 'X'); sendText(A, 'hola X'); await sleep(2500); await openChatWith(A, 'V'); sendText(A, 'hola V'); await sleep(2500);
  await openChatWith(X, 'A'); sendText(X, 'hola de X'); await openChatWith(V, 'A'); sendText(V, 'hola de V');
  const has = async (p, de, t) => (await p.win.vaultLoadMessages(de)).some((m) => !m._own && String(m.content).indexOf(t) >= 0);
  r.base = (await waitFor(async () => (await has(A, idX, 'hola de X')) && (await has(A, idV, 'hola de V')), 40000)) !== null;
  r.claves = (await waitFor(() => !!(nA.ackKeys && nA.ackKeys.get(idV) && nV.ackKeys && nV.ackKeys.get(idA)), 30000)) !== null;

  // lo que A enseña o suelta: burbujas, sucesos, avisos y lo guardado
  const sucesos = [], suben = [];
  A.win.addEventListener('nexo:ble:messageReceived', (e) => sucesos.push(e.detail || {}));
  nA.plugin().addListener('onPayloadReceived', (d) => suben.push({ t: Date.now(), dev: norm(d.deviceId), c: String(d.content || '') }));
  const burbujas = () => Array.from(A.win.document.querySelectorAll('#messages-container .message:not(.own)')).map((m) => m.textContent);
  const sucio = (t) => /"type":"o[cr]"|sin remitente/.test(String(t));
  const guardado = async () => (await A.win.vaultLoadMessages(idX)).concat(await A.win.vaultLoadMessages(idV)).filter((m) => sucio(m.content)).length;
  const limpio = async () => ({ burbujas: burbujas().filter(sucio).length, sucesos: sucesos.filter((d) => !(d.senderNexoId || d.groupId) || sucio(d.content)).length, guardado: await guardado() });
  const esLimpio = (l) => l.burbujas === 0 && l.sucesos === 0 && l.guardado === 0;

  // ===== V: conexión entrante, pregunta interna, identificación =====
  radio.block(nA, nV);
  await waitFor(() => { const l = V.win.bleInterface.linkOf(idA); return !l || l === 'none'; }, 90000);
  sendText(V, 'pendiente de V'); await sleep(3000); V.setActive(false);
  r.V_en_bandeja = (await waitFor(() => nV.outbox && nV.outbox.items.length >= 1, 20000)) !== null;
  nV.setFrozen(true); await openChatWith(A, 'X'); await sleep(500);
  // su dirección de llamada cambió mientras estaba lejos (Android la rota): A no sabe de quién es la conexión hasta que se identifica
  nV.initAddress = '4C:C9:FE:A7:87:25';
  const conf0 = (nV.outboxConfirmed || []).length, retos0 = nV.stats.outboxChallenges || 0;
  let conec = null, sabe = null; const macV = norm(nV.initAddress), rel = setInterval(() => { if (!conec && nA.serverConnected.has(macV)) conec = Date.now(); if (!sabe && String(A.win.bleInterface._macToNexoId.get(macV) || '').toLowerCase() === idV) sabe = Date.now(); }, 5);
  // siempre llama V (si llamara A, sabría a quién): es la conexión entrante de la captura
  const llama = nA._connectClient; nA._connectClient = function (p, c) { if (p === nV) { if (c) c.reject('ocupado'); return; } return llama.call(this, p, c); };
  radio.unblock(nA, nV);
  r.V_llega = (await waitFor(() => has(A, idV, 'pendiente de V'), 120000)) !== null;
  await waitFor(() => (nV.outboxConfirmed || []).length > conf0, 30000); clearInterval(rel); nA._connectClient = llama;
  const oc = suben.find((x) => x.dev === macV && x.c.indexOf('"type":"oc"') >= 0);
  r.V_orden = { conexion: conec ? 0 : null, interno_ms: oc && conec ? oc.t - conec : null, identificado_ms: sabe && conec ? sabe - conec : null };
  r.V_sube_a_la_app = !!oc;
  r.V_respuesta = (nV.stats.outboxChallenges || 0) > retos0 && (nV.stats.outboxChallengeMs || []).length > 0 && (nV.outboxConfirmed || []).length > conf0;
  r.V_limpio = await limpio();

  // ===== E: sin remitente =====
  radio.unblock(nA, nE); nE._connectClient(nA); await sleep(1500);
  const manda = (s) => nE._sendChunkedOrSingle(norm(nA.address), s), avisos = () => nA.notifLog.length;
  const n0 = suben.length;
  manda(INTERNO); await sleep(700); manda(JSON.stringify({ v: 1, content: 'texto sin remitente 1' })); await sleep(700); manda(JSON.stringify({ v: 1, type: 'desconocido', msgId: 'msg1798314605094e5xo6', payload: { text: 'texto sin remitente 2' } })); await sleep(1500);
  r.E_llegaron = suben.length - n0; r.E_visto = await limpio();
  A.setActive(false); await sleep(300); const av0 = avisos();
  manda(INTERNO.replace('a1b2', 'ffff')); await sleep(500); manda(JSON.stringify({ v: 1, content: 'texto sin remitente 3' })); await sleep(6000);
  r.E_avisos_oculta = avisos() - av0; A.setActive(true); await sleep(800); r.E_oculta = await limpio();

  // ===== C: dentro de un mensaje de un contacto identificado =====
  A.win.bleInterface._handlePayload({ deviceId: nX.address, source: 'gatt_client', timestamp: Date.now(), e2eOk: true, content: JSON.stringify({ v: 1, type: 'chat', from: idX, msgId: 'msg' + Date.now() + 'interno', payload: { text: INTERNO, senderNexoId: idX, senderName: 'X' } }) });
  await sleep(1500); r.C_limpio = await limpio();

  // ===== L: lo legítimo =====
  sendText(X, 'texto corto de X'); await sleep(1500);
  X.win.bleInterface.sendChatMessage(idA, JSON.stringify({ type: 'nexo_txt', t: 'a', rp: { id: 'm1', k: 'text', s: 'x' } }), 'msg' + Date.now() + 'letra');
  const largo = 'texto largo de X ' + 'y'.repeat(900); sendText(X, largo);
  r.L_corto = (await waitFor(() => burbujas().some((b) => b.indexOf('texto corto de X') >= 0), 30000)) !== null;
  r.L_una_letra = (await waitFor(async () => (await A.win.vaultLoadMessages(idX)).some((m) => !m._own && /"t":"a"/.test(m.content)), 20000)) !== null;
  r.L_largo = (await waitFor(() => burbujas().some((b) => b.indexOf(largo.slice(0, 400)) >= 0), 60000)) !== null;

  // ===== G: guardado por una versión anterior =====
  const lista = await A.win.vaultLoadMessages(idX), t0 = Date.now();
  const viejo = (x) => Object.assign({ status: 'delivered', timestamp: t0, senderNexoId: idX, senderName: 'X', _own: false, type: 'text' }, x, { text: x.content, messageId: x.msgId });
  await A.win.vaultSaveMessages(idX, lista.concat([
    viejo({ msgId: 'msgvisto1', content: '{"nota":"esto lo escribió X"}' }), viejo({ msgId: 'msgpropio1', content: '{"v":1,"nota":"esto lo escribí yo"}', _own: true, senderNexoId: idA }), viejo({ msgId: 'msgviejo1', content: INTERNO, timestamp: t0 + 5 })]));
  A.win.vaultLoadContacts().forEach((c) => { if (String(c.nexoId).toLowerCase() === idX) c.lastMessage = INTERNO.slice(0, 50); }); A.win.bleInterface.renderContactsList();
  await openChatWith(A, 'V'); await openChatWith(A, 'X'); await sleep(2500);
  const todas = Array.from(A.win.document.querySelectorAll('#messages-container .message')).map((m) => m.textContent);
  r.G_no_se_pinta = !todas.some(sucio); r.G_lo_de_personas = todas.some((b) => b.indexOf('esto lo escribió X') >= 0) && todas.some((b) => b.indexOf('esto lo escribí yo') >= 0);
  r.G_sigue_en_disco = (await A.win.vaultLoadMessages(idX)).some((m) => m.msgId === 'msgviejo1');
  r.G_lista = Array.from(A.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).filter((f) => sucio(f.textContent)).length === 0;

  const bien = { base: r.base, claves: r.claves, V_en_bandeja: r.V_en_bandeja, V_llega: r.V_llega, V_respuesta: r.V_respuesta, V_limpio: esLimpio(r.V_limpio),
    V_como_en_el_telefono: r.V_sube_a_la_app === !NUEVO && (NUEVO || (r.V_orden.interno_ms >= 0 && (r.V_orden.identificado_ms === null || r.V_orden.identificado_ms >= r.V_orden.interno_ms))),
    E_llegaron: r.E_llegaron >= (NUEVO ? 2 : 3), E_visto: esLimpio(r.E_visto), E_oculta: esLimpio(r.E_oculta), E_avisos: r.E_avisos_oculta === 0, C: esLimpio(r.C_limpio),
    L_corto: r.L_corto, L_una_letra: r.L_una_letra, L_largo: r.L_largo, G_no_se_pinta: r.G_no_se_pinta, G_lo_de_personas: r.G_lo_de_personas, G_sigue_en_disco: r.G_sigue_en_disco, G_lista: r.G_lista };
  r.fallan = Object.keys(bien).filter((k) => bien[k] !== true); r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('INTERNOVISIBLE ' + JSON.stringify(r)); save();
  process.exit(r.fallan.length ? 1 : 0);
})().catch((e) => { save(); console.log('INTERNOVISIBLE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
