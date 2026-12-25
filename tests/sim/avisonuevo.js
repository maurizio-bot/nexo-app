// T-REOF (O6 de reofreceotros.js, roja suelta desde el 24-12): los relés perdieron los trozos de una foto y A la sube otra vez, con otro aviso
// (puntero). Si justo entonces A repite el aviso VIEJO porque B acaba de aparecer («con la app abierta: un envío más de cada uno»), el
// calendario daba el mensaje por guardado y no dejaba salir el nuevo: B seguía con el viejo, que ya no se puede bajar.
// Aquí el cruce no depende de la suerte: el envío del aviso viejo espera a que A empiece a subirla otra vez, y la subida, a que el viejo esté
// guardado. Solo se ordena quién va antes; todo lo demás es la app de verdad.
//  V1 el aviso nuevo llega y B tiene la foto, entera; V2 queda ✓✓ en A.
// Uso: node avisonuevo.js <dir_build>
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); } send() { throw new Error('sin red'); } close() {} addEventListener() {} removeEventListener() {} }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(p) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: p.native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      // Cada conexión a un relé lleva la etiqueta del teléfono (el relé de prueba corta, calla o rechaza las de uno solo);
      // sin internet (p.noNet) ninguna conexión nueva abre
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
  p.win = win;
  return p;
}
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
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(250); } return null; }
const TAG = 'AVISONUEVO';
const LOGF = path.join(__dirname, 'last_logs_avisonuevo.txt');
const PTAG = (p) => 'p=' + p.name + '_';
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((x) => x.muteTag(PTAG(p))); }
function online(p) { p.noNet = false; relays.forEach((x) => x.wakeTag(PTAG(p))); p.native.setNetwork('cell'); }
// escribe con el reloj atrasado SOLO mientras se escribe y guarda (la hora del msgId): como uno escrito hace rato (llegatarde.js)
function sendViejo(p, t, haceMs) { const real = p.win.Date.now; p.win.Date.now = function () { return real.call(p.win.Date) - haceMs; }; try { sendText(p, t); } finally { p.win.Date.now = real; } }
function adelanta(p, ms) { if (!p.realNow) { const D = p.win.Date, f = D.now; p.realNow = () => f.call(D); } p.skew = (p.skew || 0) + ms; p.win.Date.now = () => p.realNow() + p.skew; }
const MIN = 60000, PLAZO_MS = 10000;

(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const A = { name: 'A', native: new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })) };
  const B = { name: 'B', native: new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' })) };
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  await boot(A); await boot(B);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'avisonuevo', build: path.basename(buildDir) };
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log(TAG + ' ' + JSON.stringify(r)); fs.writeFileSync(LOGF, logs.join('\n')); return Promise.all(relays.map((x) => x.stop().catch(() => {}))).then(() => process.exit(ok ? 0 : 1)); };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.error = 'no empareja'; return fin(false); }
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2000);
  // (24-12) el corte del Bluetooth, con los dos saludos ya ✓✓: con carga, 2 s no bastaban y se cortaba antes del intercambio de llaves (2 de 12)
  const saludos = async () => [[A, idB, 'hola B'], [B, idA, 'hola A']].reduce(async (si, [p, cid, t]) => (await si) && (await p.win.vaultLoadMessages(cid)).some((m) => m._own && m.content === t && /^(delivered|read)$/.test(m.status)), Promise.resolve(true));
  r.saludos_s = await waitFor(saludos, 60000);
  radio.block(A.native, B.native);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  const enLinea = () => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet';
  r.en_linea_por_internet_s = await waitFor(enLinea, 60000);
  await sleep(500);

  const mio = async (t) => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.content === t) || null;
  const estado = async (t) => { const m = await mio(t); return m ? m.status : null; };
  const ok2 = (s) => s === 'delivered' || s === 'read';
  const enB = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && m.content === t);
  const bubbles = () => Array.from(B.win.document.querySelectorAll('#messages-container .message:not(.progress-placeholder)'));
  const idxB = (t) => bubbles().findIndex((m) => m.textContent.indexOf(t) >= 0);
  const nBurb = (t) => bubbles().filter((m) => m.textContent.indexOf(t) >= 0).length;
  const causas = () => { const s = A.win.bleInterface.net._calStats; return Object.assign({}, (s && s.causas) || {}); };
  // EVENT distintos que A publicó (por la etiqueta de su conexión) desde `t`
  const evDeA = (t) => { const ids = new Set(); relays.forEach((x) => (x.origen || new Map()).forEach((o, id) => { if (o.at >= t && o.tag.indexOf(PTAG(A)) >= 0) ids.add(id); })); return ids.size; };
  const todos = async (l, f) => { for (const t of l) if (!(await f(t))) return false; return true; };

  const carga = async (p, cid) => p.win.vaultLoadMessages(cid), foto = '/9j/' + 'REVG'.repeat(1500), kind = 1064;
  const mia = async () => (await carga(A, idB)).filter((m) => m._own && m.attachmentType === 'image').pop() || {}, suya = async () => (await carga(B, idA)).filter((m) => !m._own && m.attachmentType === 'image');
  offline(B); await sleep(3000); adelanta(A, 3 * MIN); adelanta(B, 3 * MIN); await waitFor(() => !enLinea(), 30000);
  A.win.NEXO_sendAttachment('image', foto, { format: 'jpeg', mime: 'image/jpeg' }, { contactId: idB });
  r.palomita_s = await waitFor(async () => (await mia()).status === 'sent', 30000);
  relays.forEach((x) => { x.events = x.events.filter((e) => e.kind !== kind); });
  // el orden del cruce
  const net = A.win.bleInterface.net, ack = A.win.bleInterface.ackSystem, id = (await mia()).msgId, send = net.send, sube = ack._stageBlobGo;
  let resube, viejoSalio; const empiezaASubir = new Promise((ok) => { resube = ok; }), viejoGuardado = new Promise((ok) => { viejoSalio = ok; });
  r.viejo_repetido = 0;
  net.send = async function (nx, p, o) { if (!(o && o.calCausa === 'APP' && String(p).indexOf(id) >= 0)) return send.apply(this, arguments); await empiezaASubir; r.viejo_repetido++; try { return await send.apply(this, arguments); } finally { setTimeout(viejoSalio, 0); } };
  ack._stageBlobGo = async function (f) { if (f !== id) return sube.apply(this, arguments); resube(); await viejoGuardado; return sube.apply(this, arguments); };
  online(B);
  r.no_se_baja_s = await waitFor(() => logs.some((l) => l.indexOf('[B]') >= 0 && /no se pudo bajar/.test(l)), 40000);
  adelanta(A, 11 * MIN); adelanta(B, 11 * MIN);
  await waitFor(enLinea, 30000);
  // B aparece con la app abierta: lo que hace A al recibir su saludo (net_link._deliver). Se llama aquí porque el saludo de verdad puede haber
  // entrado antes del salto de reloj, cuando el aviso llevaba menos de 8 s guardado y aún no toca repetirlo
  await net.calContactoApp(idB, A.win.Date.now());
  r.B_aparece_s = await waitFor(() => logs.some((l) => l.indexOf('[A]') >= 0 && /un envío más de cada uno/.test(l)), 30000);
  await openChatWith(A, ['B', 'A']); sendText(A, 'N nuevo'); // su ✓✓ hace que A vuelva a ofrecer lo que no llegó
  r.otra_subida_s = await waitFor(() => logs.some((l) => l.indexOf('[A]') >= 0 && l.indexOf(id) >= 0 && /se sube otra vez/.test(l)), 60000);
  r.llega_s = await waitFor(async () => (await suya()).length > 0, 30000);
  const l = await suya(), h = l.length ? await B.win.vaultHydrateAttachments([l[0]]) : null;
  r.V1 = r.viejo_repetido > 0 && r.otra_subida_s !== null && l.length === 1 && !!(h && h[0]) && h[0].attachmentPayload === foto;
  r.V2 = r.V1 && (await waitFor(async () => /^(delivered|read)$/.test((await mia()).status), 10000)) !== null;
  // V3 (lectura en frío), sobre el calendario de verdad de A: el aviso que un relé rechazó y sale en el reintento, con otro sobre, queda apuntado;
  // V4 lo que el calendario repite del aviso anterior no pasa por nuevo, ni su rechazo toca el registro del nuevo
  const est = (x) => (net._cal().get(net._calKey(idB, x)) || {}).estado, ahora = () => A.win.Date.now(), pasa = (x, p, rep) => net.calPermiso(idB, x, ahora(), p, rep).ok;
  net.calAvisoNuevo(idB, 'v3'); const p1 = pasa('v3', 'uno', false); net.calSale(idB, 'v3', 3, ahora()); net.calRechazo(idB, 'v3', ahora(), 'uno');
  const p2 = pasa('v3', 'dos', false); net.calSale(idB, 'v3', 3, ahora()); net.calGuardado(idB, 'v3', ahora(), 'ev2', 'dos');
  r.V3 = p1 && p2 && est('v3') === 'GUARDADO';
  net.calAvisoNuevo(idB, 'v4'); const v1 = pasa('v4', 'viejo', false); net.calSale(idB, 'v4', 5, ahora()); net.calGuardado(idB, 'v4', ahora(), 'ev3', 'viejo');
  net.calAvisoNuevo(idB, 'v4'); const v2 = pasa('v4', 'viejo', true), v3 = pasa('v4', 'nuevo', false); net.calSale(idB, 'v4', 5, ahora());
  net.calRechazo(idB, 'v4', ahora(), 'viejo'); net.calGuardado(idB, 'v4', ahora(), 'ev3', 'viejo'); const v4 = est('v4') === 'EN_CAMINO'; net.calGuardado(idB, 'v4', ahora(), 'ev4', 'nuevo');
  r.V4 = v1 && !v2 && v3 && v4 && est('v4') === 'GUARDADO' && pasa('v4', 'viejo', true) === false;
  // V5 lo que repite porque «el relé lo perdió» va con su causa: sin ella pasaba por aviso nuevo
  const causas = []; const res = net._calResend; net._calResend = function (k, s2, c) { causas.push(c || ''); return res.apply(this, arguments); };
  const rc = net._cal().get(net._calKey(idB, 'v4')), xc = net._calX.get(net._calKey(idB, 'v4')); xc.ev = 'f'.repeat(64); xc.chk = 0; rc.guardadoAt = ahora() - 20 * MIN;
  await Promise.resolve(net.calCheck(ahora())); await waitFor(() => causas.length > 0, 10000); net._calResend = res;
  r.V5 = causas.length > 0 && causas.every((c) => c === 'RELE_PERDIO');
  return fin(r.palomita_s !== null && r.no_se_baja_s !== null && r.V1 && r.V2 && r.V3 && r.V4 && r.V5);
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
