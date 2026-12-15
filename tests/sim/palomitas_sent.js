// 14-12 (g17-palomitas, diag. del dueño): el estado 'sent' (una ✓) significa «lo tiene un relé/buzón», no «llegó»; y de 'sent' no sale nada más
// por internet: _isResendable (ble_helpers) solo acepta pending/failed/sending/queued, _resendPendingMessages no lo recoge, y solo
// ackSystem._syncReofrecer (ble_sync) reofrece 'sent' —con BT/LAN DIRECTO—. Tras reiniciar (pendingAcks en memoria) nada lo reabre.
// (Nombre: palomitas.js ya existe y prueba el mapeo estado→glifo de render.js; esta es otra cosa.)
// ESTA PRUEBA DEBE SALIR ROJA HOY (R6, R7, R8, R10b y R11 son los fallos; R9, C1 y H0 son contrapruebas/medidas).
//  H0  control del montaje: un texto 'pending' de A con solo internet listo SÍ sale por net.send (si no, el montaje no vale)
//  R6  'sent' (hace > 2 min, sin pendingAcks) + solo internet listo hacia B + _avisar('cambio_camino') → vuelve a salir por internet
//  R7  custodia 'rk' de un puente (handleCustody → 'sent'); pasados ≥ 2 min con internet listo, se reofrece
//  R8  igual que R6 con un adjunto pequeño en 'sent'
//  R9  B recibe DOS veces el mismo msgId (original + reofrecido): UNA burbuja y UNA notificación (medido, puede pasar hoy)
//  R10 (net_cal.calListaNueva) 2 textos 'sent' en el buzón de relés viejos; el contacto lee ahora otros → suben LOS DOS (cuenta 2)
//  R10b lo mismo si de uno no se anotó en qué relé quedó (_okBy sin ese evento → urls vacío): también suben los dos
//  R11 deslizar el chat (touchstart/move/end en #messages-container → _chatPullRefresh) reofrece los 'sent' sin ✓✓ de ese contacto
//  C1  con ✓✓ ('delivered'/'read') no se reenvía; un 'sent' de hace < 2 min tampoco
// Uso: node palomitas_sent.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { importSrc } = require('./srcmod');
const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
let OFF = 0; // desplazamiento del reloj de A (R7: «pasaron 2+ min»)
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || r).textContent.indexOf(name) >= 0); if (!row) await sleep(100); }
  click(p.win, row); await sleep(400); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const idOf = (m) => m.msgId || m.messageId;

// R12 (i)(j): un toque FCM / abrir → lectura corta (hasta EOSE) de mis relés SIN suscripción viva y de los que leí en 24 h (myLeeHist);
// no de los que ya escucho. Lo que llega va al buzón de siempre (_onEvent) y la lectura se cierra (CLOSE) al EOSE.
async function parteLeeCorta(r) {
  global.window = global;
  const { netPublish } = await importSrc('net/net_publish.js');
  const sent = [], evs = [], N0 = Date.now();
  const mk = (url, open, sub) => ({ url, open, ws: open ? {} : null, sub, fetches: new Map() });
  const relays = new Map([['wss://vivo.test', mk('wss://vivo.test', true, 'nx1')], ['wss://caido.test', mk('wss://caido.test', false, null)]]);
  const fetchRelays = new Map();
  const o = Object.assign({}, netPublish, {
    relays, fetchRelays, state: { myLeeHist: [{ k: 'wss://viejo.test,wss://vivo.test', at: N0 - 3600000 }] },
    online() { return true; }, gwOnly() { return false; },
    _tagsOn() { return { p: ['t1'], keys: [] }; },
    fetchOnlyOpen(url) { fetchRelays.set(url, mk(url, true, null)); return Promise.resolve(true); },
    _send(rr, arr) { sent.push([rr.url, arr]); if (arr[0] === 'REQ') setTimeout(() => { const f = rr.fetches.get(arr[1]); if (f) { f.onEvent({ id: 'e-' + rr.url, kind: 1059 }); f.done(); } }, 5); return true; },
    _onEvent(ev) { evs.push(ev.id); },
  });
  const n = typeof o.readShort === 'function' ? await o.readShort('prueba', 500) : -1;
  const reqA = sent.filter((x) => x[1][0] === 'REQ').map((x) => x[0]).sort();
  r.R12_lee = reqA.join(' ');
  r.R12_eventos = evs.length;
  r.R12 = n === 2 && reqA.join(' ') === 'wss://caido.test wss://viejo.test' && evs.length === 2 && sent.filter((x) => x[1][0] === 'CLOSE').length === 2;
}

// R10 / R10b: capa de internet (net_cal) sin teléfonos: el mismo montaje de repartoultimo.js
async function parteNetCal(r) {
  global.window = global;
  const { netCal } = await importSrc('net/net_cal.js');
  const NX = 'nxbbbbbbbb', N0 = Date.now(), MIN = 60000;
  const caso = async (conUrlDelSegundo) => {
    const sends = [];
    const okBy = new Map([['ev1', 'wss://viejo1.test'], ['ev2', 'wss://viejo1.test']]);
    if (!conUrlDelSegundo) okBy.delete('ev2');
    const o = Object.assign({}, netCal, { state: {}, _saveState() {}, peers: new Map(), _repEvs: new Set(), _okBy: okBy, send(nx, p, op) { sends.push({ nx, p, op }); return Promise.resolve(true); } });
    o._cal();
    ['m1', 'm2'].forEach((id, i) => { o.calSale(NX, id, 10, N0); o.calGuardado(NX, id, N0, 'ev' + (i + 1), JSON.stringify({ type: 'chat', msgId: id, t: 'hola' })); });
    // 13 min después el contacto anuncia que lee en otros relés
    const n = o.calListaNueva(NX, ['wss://nuevo1.test', 'wss://nuevo2.test'], N0 + 13 * MIN);
    await sleep(120);
    return { n, salen: sends.length };
  };
  const a = await caso(true), b = await caso(false);
  r.R10_cuenta = a.n; r.R10_suben = a.salen;
  r.R10 = a.n === 2 && a.salen === 2;
  r.R10b_cuenta_sin_url = b.n; r.R10b_suben_sin_url = b.salen;
  r.R10b = b.n === 2 && b.salen === 2;
}

// palomitas r2 (15-12, CAMBIOS de la revisora 021bc31): casos de _reofSentList / reofrecer el puntero de archivo / _syncReofrecer, sin teléfonos.
//  R14 un 'sent' de 3 días que el índice de pendientes ya olvidó (solo recuerda 24 h) SÍ se reofrece, y se mira el chat como mucho cada 30 min
//  R15 sin _quietOut: si el original no llegó, la copia es la que avisa (el otro la descarta por id si ya la tiene)
//  R16 la retención de un reofrecido dura 10 min: pasados, un 'failed' real ya no se ignora (antes un Set eterno); _reofDone (muerto) fuera
//  R17 grupo: aunque ackSystem.isDone(id) diga que sí a una copia (gm…_<miembro>), cada copia en 'sent' sigue saliendo
//  R18 puntero de relé: subido hace > 6 h (rec.up) → se re-sube el blob; hace < 6 h → solo el puntero
//  R19 hermano _syncReofrecer: un temporal vencido (chat_disappear) no se manda
async function parteReof2(r) {
  global.window = global; global.addEventListener = global.addEventListener || function () {}; global.removeEventListener = global.removeEventListener || function () {};
  const { BLE_MESSAGE_METHODS } = await importSrc('ui/ble_messages.js');
  const { ackFiles } = await importSrc('ui/ble_ack_files.js');
  const { ackSync } = await importSrc('ui/ble_sync.js');
  const DAY = 86400000, now = Date.now();
  const sv = { load: global.vaultLoadMessages, pend: global.vaultPendMaybe, dsp: global.NEXO_disappearOf };
  const mkSelf = (done) => Object.assign({}, BLE_MESSAGE_METHODS, { ackSystem: { _syncResent: new Map(), isDone: (id) => !!(done && done.has(id)) }, _isMsgInFlight: () => false });
  const mkMsg = (id, ageMs, extra) => Object.assign({ msgId: id, messageId: id, _own: true, status: 'sent', timestamp: now - ageMs, content: 'x' }, extra || {});
  try {
    // R14 + R15
    { let msgs = [mkMsg('msg_r14_a', 3 * DAY)];
      global.vaultLoadMessages = async () => msgs; global.vaultPendMaybe = async () => false; global.NEXO_disappearOf = undefined;
      const s = mkSelf();
      const l1 = await s._reofSentList('nxr14aaaa');
      s.ackSystem._syncResent.clear();
      const l2 = await s._reofSentList('nxr14aaaa');
      r.R14_sale_a_los_3_dias = l1.length === 1; r.R14_no_relee_antes_de_30min = l2.length === 0; r.R14 = r.R14_sale_a_los_3_dias && r.R14_no_relee_antes_de_30min;
      r.R15 = l1.length === 1 && !(s._quietOut && s._quietOut.has('msg_r14_a')); }
    // R16
    { global.vaultLoadMessages = async () => [mkMsg('msg_r16_a', 10 * 60000)]; global.vaultPendMaybe = async () => true;
      const s = mkSelf(); const l = await s._reofSentList('nxr16aaaa');
      const durante = l.length === 1 && s._isReofSent('msg_r16_a') === true;
      const realNow = Date.now; Date.now = () => realNow() + 11 * 60000;
      let despues; try { despues = s._isReofSent('msg_r16_a'); } finally { Date.now = realNow; }
      r.R16_retenido_10min = durante; r.R16_suelto_pasados_10min = despues === false; r.R16_sin_reofDone = typeof s._reofDone === 'undefined';
      r.R16 = durante && despues === false && r.R16_sin_reofDone; }
    // R17
    { const ids = ['gm17aaaa_a1b2c3d4', 'gm17aaaa_e5f6g7h8'];
      global.vaultLoadMessages = async () => ids.map((id) => mkMsg(id, 10 * 60000, { content: '{"type":"nexo_grp"}' })); global.vaultPendMaybe = async () => true;
      const s = mkSelf(new Set(ids)); const l = await s._reofSentList('nxr17aaaa');
      r.R17 = l.length === 2; }
    // R18
    { const caso = async (upAgo) => {
        const calls = { ptr: 0, stage: 0 };
        const rec = { expires: Date.now() + DAY, ptr: { chunks: [] }, to: { nxr18cccc: 1 }, up: Date.now() - upAgo };
        const s = Object.assign({}, ackFiles, { _blobOut: new Map([['f18', rec]]), ble: { _isReofSent: () => true },
          _sendBlobPointer() { calls.ptr++; return Promise.resolve(); }, _rememberBlobPtr() {}, _dispatchStatus() {},
          _stageBlobOnce() { calls.stage++; return Promise.resolve({ ptr: { chunks: [] }, to: {}, expires: Date.now() + DAY }); } });
        await s._sendFileViaBlobMailbox('nxr18cccc', 'f18', 'AAAA', {}).catch(function () {});
        return calls; };
      const viejo = await caso(7 * 3600000), fresco = await caso(3600000);
      r.R18_viejo_resube = viejo.stage === 1; r.R18_fresco_solo_puntero = fresco.stage === 0 && fresco.ptr === 1; r.R18 = r.R18_viejo_resube && r.R18_fresco_solo_puntero; }
    // R19
    { const sent = []; const M = (id, ageMs) => mkMsg(id, ageMs);
      global.vaultLoadMessages = async () => [M('msg_r19_vence', 30 * 60000), M('msg_r19_vale', 30 * 60000)];
      global.NEXO_disappearOf = () => ({ ts: now - DAY, ttl: 10 * 60000 }); // todo lo de hace > 10 min vence
      const s = Object.assign({}, ackSync, { ble: null, _syncResent: new Map(), isDone: () => false, sendWithRetry(d, txt, id) { sent.push(id); return Promise.resolve(); }, sendChunkedMessage(d, t, o, id) { sent.push(id); return Promise.resolve(); } });
      const n = await s._syncReofrecer('devx', 'nxr19aaaa', 'enlace');
      // con temporal de 10 min vencen los dos; sin temporal salen los dos: la prueba mira que el filtro actúe
      global.NEXO_disappearOf = undefined; s._syncResent.clear(); const n2 = await s._syncReofrecer('devx', 'nxr19aaaa', 'enlace');
      r.R19 = n === 0 && n2 === 2; }
  } finally { global.vaultLoadMessages = sv.load; global.vaultPendMaybe = sv.pend; global.NEXO_disappearOf = sv.dsp; }
}

(async () => {
  const r = { prueba: 'palomitas_sent', build: path.basename(buildDir) };
  await parteNetCal(r);
  await parteLeeCorta(r);
  await parteReof2(r);
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const notifB = {};
  const o0 = nB._postNotif && nB._postNotif.bind(nB);
  if (o0) nB._postNotif = function (chat, name, mid) { notifB[mid] = (notifB[mid] || 0) + 1; return o0.apply(null, arguments); };
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const realNow = A.win.Date.now.bind(A.win.Date);
  A.win.Date.now = () => realNow() + OFF;
  const biA = A.win.bleInterface, biB = B.win.bleInterface;
  const idA = biA.localNexoId.toLowerCase(), idB = biB.localNexoId.toLowerCase();

  biA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) { r.resultado = 'FALLO'; r.error = 'no empareja'; console.log('PALOMITAS ' + JSON.stringify(r)); process.exit(1); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) biA.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B');
  r.emparejados = (await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000)) !== null;
  await sleep(1500);
  const base = (await A.win.vaultLoadMessages(idB)).find((m) => m.content === 'hola B');
  r.base_entregada = !!base;
  const mk = (id, txt, st, tsMs, extra) => Object.assign({}, base, { msgId: id, messageId: id, id: id, content: txt, text: txt, status: st, timestamp: tsMs, _own: true }, extra || {});
  const stA = async (id) => ((await A.win.vaultLoadMessages(idB)).find((m) => idOf(m) === id) || {}).status;
  const hasB = async (id) => (await B.win.vaultLoadMessages(idA)).filter((m) => idOf(m) === id).length;

  // R9 (con el Bluetooth aún arriba): el mismo msgId llega dos veces a B
  const now = Date.now();
  const M9 = 'msg' + (now - 300000) + 'palo9';
  await A.win.vaultAppendMessage(idB, mk(M9, 'dup nueve', 'sent', now - 300000));
  const dev = biA._resolveDeviceIdForNexoId(idB);
  const reof = async () => { try { biA.ackSystem._syncResent && biA.ackSystem._syncResent.clear(); biA.ackSystem._done && biA.ackSystem._done.delete(M9); } catch (e) {} return biA.ackSystem._syncReofrecer(dev, idB, 'enlace'); };
  await reof(); await waitFor(async () => (await hasB(M9)) >= 1, 30000);
  // se devuelve a 'sent' en A (como si el ✓✓ se hubiera perdido) y sale otra vez
  try { if (typeof A.win.vaultUpdateMessage === 'function') await A.win.vaultUpdateMessage(idB, M9, { status: 'sent' }); } catch (e) {}
  await sleep(500); await reof(); await sleep(4000);
  r.R9_burbujas = await hasB(M9); r.R9_notificaciones = notifB[M9] || 0;
  r.R9 = r.R9_burbujas === 1 && r.R9_notificaciones <= 1;

  // Sin Bluetooth ni LAN; internet «listo» hacia B (montaje: net.canReach + espía de net.send)
  radio.block(nA, nB);
  await waitFor(() => !biA._bleReadyFor(idB), 15000);
  r.B_fuera = !biA._bleReadyFor(idB);
  const netOut = {};
  const idEn = (p) => { const m = /"msgId":"([^"]+)"/.exec(typeof p === 'string' ? p : JSON.stringify(p || '')); return m ? m[1] : null; };
  const out = (id) => { if (id) netOut[id] = (netOut[id] || 0) + 1; };
  const AS = biA.ackSystem;
  const oSWR = AS.sendWithRetry.bind(AS), oSCM = AS.sendChunkedMessage.bind(AS);
  AS.sendWithRetry = function (d, txt, mid) { out(mid); return oSWR.apply(null, arguments); };
  AS.sendChunkedMessage = function (d, txt, o, mid) { out(mid); return oSCM.apply(null, arguments); };
  const net = biA.net;
  let pubN = 0;
  r.hay_net = !!net;
  if (net) {
    net.canReach = () => true; net.mailboxOk = () => true; net.online = () => true;
    net.send = function (nx, p) { out(idEn(p)); return Promise.resolve(true); };
    // R8: los relés guardan los trozos del buzón de archivos (como en la calle); lo que se mide es que el puntero salga otra vez
    net.publishEach = async function () { pubN++; return ['wss://relay.sim']; };
    if (typeof biA._netLlego === 'function') biA._netLlego = () => true;
  }
  // internet con B = dispositivo «net:<id>» listo (así lo ve _resendPendingMessages: direct = READY_TO_CHAT, ble_messages.js:~230)
  const netDev = 'net:' + idB;
  const netKey = netDev.replace(/[:-]/g, ''); biA._deviceStates.set(netKey, { state: 'ready_to_chat', since: Date.now() }); biA._macToNexoId.set(netKey, idB); biA._macToNexoId.set(netDev, idB); // _getDeviceState normaliza (_normMac quita «:»)
  r.dev_net = String(biA._resolveDeviceIdForNexoId(idB));
  const tick = async () => { try { typeof biA._avisar === 'function' ? biA._avisar(idB, 'cambio_camino') : biA._resendPendingMessages(idB); } catch (e) {} await sleep(2500); };
  const t5 = Date.now() - 300000;
  const P0 = 'msg' + (Date.now() - 200000) + 'palo0', M6 = 'msg' + t5 + 'palo6', M8 = 'msg' + (t5 + 1) + 'palo8', M1 = 'msg' + (Date.now() - 60000) + 'palo1c', MD = 'msg' + (t5 + 2) + 'palod', MR = 'msg' + (t5 + 3) + 'palor';
  const fb64 = Buffer.from('x'.repeat(2000)).toString('base64');
  await A.win.vaultAppendMessage(idB, mk(P0, 'pendiente cero', 'pending', Date.now() - 200000));
  await A.win.vaultAppendMessage(idB, mk(M6, 'sent seis', 'sent', t5));
  await A.win.vaultAppendMessage(idB, mk(M8, JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: fb64, meta: { name: 'p.bin', size: 2000 } }), 'sent', t5 + 1,
    { attachmentType: 'file', attachmentPayload: fb64, attachmentMeta: { name: 'p.bin', size: 2000 } }));
  await A.win.vaultAppendMessage(idB, mk(M1, 'sent reciente', 'sent', Date.now() - 60000));
  await A.win.vaultAppendMessage(idB, mk(MD, 'con doble', 'delivered', t5 + 2));
  await A.win.vaultAppendMessage(idB, mk(MR, 'leido', 'read', t5 + 3));
  try { AS.pendingAcks.clear(); } catch (e) {} // como tras reiniciar
  await tick();
  r.H0_pending_sale_por_internet = !!netOut[P0];
  r.R6 = (netOut[M6] || 0) >= 1;
  r.R8 = (netOut[M8] || 0) >= 1;
  // R13: un reofrecido no retrocede: tras su ✓✓, una vuelta que acaba tarde no lo devuelve a ✓ (ni a ⏳)
  { const vistos = []; const on = (e) => { if (e.detail && e.detail.msgId === M6) vistos.push(e.detail.status); };
    A.win.addEventListener('nexo:ble:ackStatus', on);
    AS._dispatchStatus(M6, 'delivered'); AS._dispatchStatus(M6, 'sent'); AS._dispatchStatus(M6, 'pending');
    A.win.removeEventListener('nexo:ble:ackStatus', on);
    r.R13_estados = vistos.join(','); r.R13 = vistos.join(',') === 'delivered'; }
  r.C1_con_doble_no_sale = !netOut[MD] && !netOut[MR];
  r.C1_reciente_no_sale = !netOut[M1];

  // R7: custodia 'rk' de un puente que nunca entrega
  const M7 = 'msg' + (Date.now() - 1000) + 'palo7';
  await A.win.vaultAppendMessage(idB, mk(M7, 'custodia siete', 'sending', Date.now() - 1000));
  AS.pendingAcks.set(M7, { timer: setTimeout(function () {}, 1000), resolve() {}, reject() {}, quiet: false });
  AS.handleCustody(M7);
  r.R7_quedo_sent = (await waitFor(async () => (await stA(M7)) === 'sent', 5000)) !== null;
  OFF = 3 * 60000; // pasan 3 min
  try { AS.pendingAcks.clear(); } catch (e) {}
  await tick();
  r.R7 = (netOut[M7] || 0) >= 1;
  OFF = 0;

  // R11: deslizar el chat de B reofrece los 'sent' sin ✓✓ (M12, nuevo y sin salir antes)
  const M12 = 'msg' + (Date.now() - 400000) + 'palo12';
  await A.win.vaultAppendMessage(idB, mk(M12, 'sent doce', 'sent', Date.now() - 400000));
  await openChatWith(A, 'B');
  const mc = A.win.document.getElementById('messages-container');
  const touch = (type, y) => { const e = new A.win.Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : [{ clientY: y, clientX: 50 }] }); mc.dispatchEvent(e); };
  A.win.document.body.classList.add('chat-view-active');
  touch('touchstart', 700); touch('touchmove', 400); touch('touchend', 400);
  await sleep(3500);
  r.R11_gesto_arranco = !!(A.win.__nexoChatPullAt);
  r.R11 = (netOut[M12] || 0) >= 1;

  // R20 (palomitas r2, CAMBIOS 7): sin enlace ni ruta (y con solo el buzón de archivos) la vuelta no sale: la espera 1 → 30 min que apuntó
  // _reofSentList se devuelve (_reofUndo); si no, el enlace que llega 2 s después esperaba 60 s+ y el ✓ sin ✓✓ salía tarde (relebt R1).
  { biA._deviceStates.set(netKey, { state: 'disconnected', since: Date.now() });
    if (net) { net.canReach = () => false; net.mailboxOk = () => false; }
    if (typeof biA._netLlego === 'function') biA._netLlego = () => false;
    const MU = 'msg' + (Date.now() - 300000) + 'palou';
    await A.win.vaultAppendMessage(idB, mk(MU, 'sent sin ruta', 'sent', Date.now() - 300000));
    try { AS._syncResent && AS._syncResent.delete(idB + '|' + MU); } catch (e) {}
    try { await biA._resendPendingMessages(idB); } catch (e) {}
    await sleep(1500);
    r.R20_sin_ruta_no_sale = !netOut[MU];
    r.R20_espera_devuelta = !(AS._syncResent && AS._syncResent.has(idB + '|' + MU));
    r.R20 = r.R20_sin_ruta_no_sale && r.R20_espera_devuelta;
    // solo buzón de archivos (blobOnly): el texto que no cabe ahí tampoco sale y devuelve su espera; el adjunto sí
    if (net) { net.mailboxOk = () => true; net.mailboxFilesOk = () => true; }
    const MT = 'msg' + (Date.now() - 301000) + 'palot', MA = 'msg' + (Date.now() - 302000) + 'palob';
    await A.win.vaultAppendMessage(idB, mk(MT, 'sent texto sin ruta', 'sent', Date.now() - 301000));
    await A.win.vaultAppendMessage(idB, mk(MA, JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: fb64, meta: { name: 'q.bin', size: 2000 } }), 'sent', Date.now() - 302000,
      { attachmentType: 'file', attachmentPayload: fb64, attachmentMeta: { name: 'q.bin', size: 2000 } }));
    try { AS._syncResent && (AS._syncResent.delete(idB + '|' + MT), AS._syncResent.delete(idB + '|' + MA)); } catch (e) {}
    const pub0 = pubN;
    try { await biA._resendPendingMessages(idB); } catch (e) {}
    await sleep(1500);
    // r2 revisora 05:52: el adjunto SÍ sale por el buzón de archivos y conserva su espera
    r.R21_adjunto_sale = !!(AS._syncResent && AS._syncResent.has(idB + '|' + MA)) && (pubN > pub0 || !!netOut[MA]);
    r.R21_texto_devuelve_espera = !(AS._syncResent && AS._syncResent.has(idB + '|' + MT)) && !netOut[MT];
    r.R21 = r.R21_texto_devuelve_espera && r.R21_adjunto_sale; }

  r.salidas = netOut;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|Assembly timeout|net::ERR|fetch/.test(l)).slice(0, 5);
  const gate = /^(R\d|C1|H0|emparejados|base_|B_fuera|hay_net)/;
  const bool = Object.keys(r).filter((k) => gate.test(k) && typeof r[k] === 'boolean');
  r.fallan = bool.filter((k) => r[k] !== true);
  const ok = r.fallan.length === 0;
  r.resultado = ok ? 'OK' : 'FALLO';
  try { fs.mkdirSync(path.join(__dirname, 'builds'), { recursive: true }); fs.writeFileSync(path.join(__dirname, 'builds', 'palomitas_sent.log'), logs.join('\n')); } catch (e) {}
  console.log('PALOMITAS ' + JSON.stringify(r));
  console.log(ok ? '✓ palomitas' : '✗ palomitas: ' + r.fallan.join(', '));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('PALOMITAS FALLO:', e && e.stack); process.exit(1); });
