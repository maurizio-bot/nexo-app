// FCM «despertador» tipo WhatsApp (#87, Fase 2b, plomería de la app). A y B se conocen (Bluetooth) y luego cada uno en
// su casa (solo internet). Comprueba, con un FCM de mentira (native_mock.getFcmToken) y un enviador de mentira
// (window.fetch interceptado):
//  1. Los dos SE INTERCAMBIAN su token FCM en el saludo cifrado (body.f): A conoce el de B y B el de A.
//  2. Al mandar A un mensaje a B por el buzón de los relés, A pide al enviador el «toque» que despierta a B: una sola
//     llamada POST al enviador con { to: <token de B> } — SOLO el token, NUNCA el contenido del mensaje.
//  3. El token se guarda (sobrevive) y si el enviador responde 404 (token caducado) se olvida.
// El disparo real por Google y el despertar del teléfono cerrado se prueban en el móvil (no se pueden simular).
//  4. (14A, dueño 23-11) toque SELLADO: B pide su sello una vez (POST {seal}), lo adopta al llegar por FCM, lo comparte y A despierta con {to: sello}.
// Uso: node fcmwake.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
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
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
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

// Intercepta window.fetch para capturar las llamadas al enviador (el «toque» FCM)
function installFetchSpy(win) {
  const calls = [];
  win.fetch = function (url, opts) {
    let body = null; try { body = opts && opts.body ? JSON.parse(opts.body) : null; } catch (e) {}
    if (body && (body.mira || body.fecha || body.senal || body.quita)) return Promise.resolve({ ok: false, status: 400, json: () => Promise.resolve({}) }); // F-104: la señal va al mismo servicio y no es un toque (lo suyo, en senal*.js)
    calls.push({ url: String(url), body: body, status: 200 });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });
  };
  return calls;
}

(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) };
  const netA = A.win.bleInterface.net, netB = B.win.bleInterface.net;
  const TOKA = 'FCMTOK-A-0000000000000000000000000000', TOKB = 'FCMTOK-B-0000000000000000000000000000';

  // Este teléfono tiene su propio token FCM (lo dio el nativo de mentira)
  // S11 (14A, diseño 16 E3): sin sello aún, el token crudo NO se comparte: queda aparte (_rawTok, solo para pedir el sello)
  r.A_tiene_su_token = netA._rawTok === TOKA;
  r.B_tiene_su_token = netB._rawTok === TOKB;
  r.S11_sin_sello_fcmToken_vacio = netA.fcmToken === '' && netB.fcmToken === '';

  // Se conocen en persona (Bluetooth) y se saludan
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('FCMWAKE ' + JSON.stringify({ resultado: 'FAIL', error: 'no empareja' })); process.exit(0); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);

  // Escalón 3 (§4.2): con el enlace listo los textos salen por Bluetooth. Antes de separarlos, que todo tenga ✓✓: si no, un texto
  // cortado en el aire activa la red de seguridad (buzón + toque FCM) y gasta el toque que mide la prueba (el límite no lo repite).
  const unacked = async (p, peer) => ((await p.win.vaultLoadMessages(peer)) || []).filter((m) => m._own && !/^(delivered|read)$/.test(m.status || '')).length;
  await waitFor(async () => (await unacked(A, idB)) === 0 && (await unacked(B, idA)) === 0, 20000);
  await sleep(500);
  // Cada uno a su casa: solo internet. Fuerzan saludos → se intercambian los tokens FCM (body.f)
  radio.block(nA, nB);
  netA.tick(); netB.tick();
  r.en_linea_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  // escalón 3 (§4.2): mientras A dé el enlace Bluetooth por listo, el texto sale por él (y solo tras sus reintentos va al buzón + toque)
  await waitFor(() => !A.win.bleInterface._bleReadyFor(idB) && !B.win.bleInterface._bleReadyFor(idA), 20000);
  // S11: sin sello, los saludos no llevan el token crudo: el otro NO lo aprende
  await sleep(3000);
  r.S11_crudo_no_se_comparte = (netA.peers.get(idB) || {}).fcmToken !== TOKB && (netB.peers.get(idA) || {}).fcmToken !== TOKA
    && !(netA.state.peerFcm && netA.state.peerFcm[idB] === TOKB) && !(netB.state.peerFcm && netB.state.peerFcm[idA] === TOKA);
  // Cada teléfono recibe su sello (por FCM al nativo) y desde ahí lo comparte; el toque va por el sello
  const SELA = 's1.' + 'A'.repeat(60), SELB = 's1.' + 'B'.repeat(60);
  nA.fcmSealed = SELA; nB.fcmSealed = SELB;
  netA._wakeSeal({ token: TOKA, sealed: SELA }); netB._wakeSeal({ token: TOKB, sealed: SELB });
  netA._hello(idB); netB._hello(idA);
  r.intercambio_token_s = await waitFor(() => {
    const pb = netA.peers.get(idB), pa = netB.peers.get(idA);
    return pb && pb.fcmToken === SELB && pa && pa.fcmToken === SELA;
  }, 40000);
  r.A_conoce_sello_de_B = (netA.peers.get(idB) || {}).fcmToken === SELB;
  r.B_conoce_sello_de_A = (netB.peers.get(idA) || {}).fcmToken === SELA;
  r.sello_de_B_guardado = !!(netA.state.peerFcm && netA.state.peerFcm[idB] === SELB); // sobrevive al reinicio

  // Enviador de mentira + espía de fetch; A manda un mensaje a B → debe pedir el «toque» con el token de B
  const calls = installFetchSpy(A.win);
  netA.setSender('https://sender.test/wake');
  sendText(A, 'mensaje por internet, despierta a B');
  await sleep(3000);
  const wakes = calls.filter((c) => /sender\.test\/wake/.test(c.url));
  r.toque_llamado = wakes.length > 0;
  r.toque_con_sello_de_B = wakes.some((c) => c.body && c.body.to === SELB) && !wakes.some((c) => c.body && c.body.to === TOKB);
  // PRIVACIDAD: el «toque» SOLO lleva el token, nunca el contenido del mensaje
  r.toque_solo_token = wakes.length > 0 && wakes.every((c) => c.body && Object.keys(c.body).length === 1 && c.body.to);
  r.toque_sin_contenido = wakes.every((c) => JSON.stringify(c.body || {}).indexOf('despierta a B') < 0);

  // M1 (auditoría 28-10): el «toque» SOLO por mensaje NUEVO (nid) y throttle por par. Un archivo son muchos trozos y
  // una ráfaga de textos: NO deben disparar cientos de toques (cuota de FCM agotada = se cae el propio #87, batería).
  const peerB = netA.peers.get(idB);
  const nWake = () => calls.filter((c) => /sender\.test\/wake/.test(c.url)).length;
  // (a) throttle: otro mensaje nuevo enseguida (< 8 s del anterior) no dispara otro toque
  const w0 = nWake();
  await netA.send(idB, JSON.stringify({ type: 'chat', msgId: 'm1-throttle' })).catch(() => {});
  await sleep(800);
  r.throttle_no_repite = nWake() === w0;
  // #130 (informe del dueño 30-10: «al llamar no siempre despierta al otro»): una OFERTA de llamada debe pedir el toque
  // SÍ O SÍ aunque el throttle de textos esté activo (chateando y luego llamo, < 8 s). Antes el throttle por par la
  // silenciaba → el otro teléfono no despertaba. Se usa el FORMATO REAL que la app pasa a net.send para una oferta: el
  // sobre type:'chat' con la marca cl:1 por fuera y la oferta cifrada dentro (ble_messages `_sendMessageNative`), NO la
  // oferta cruda (que por internet nunca llega así). Simulamos que un texto despertó hace un instante:
  // El sobre lleva cl:1 y el msgId (lo que mira el «toque»); el texto va en claro a propósito para no provocar en B un
  // fallo de descifrado (una oferta real lleva texto cifrado, pero eso no cambia la detección de la llamada).
  const offerEnv = (mid) => JSON.stringify({ v: 1, type: 'chat', from: idA, to: '', ts: Date.now(), seq: 1, msgId: mid, payload: { text: 'ring' }, cl: 1 });
  if (peerB) peerB._wakeAt = Date.now();
  const wc0 = nWake();
  await netA.send(idB, offerEnv('cs' + 'aa11bb')).catch(() => {});
  await sleep(800);
  r.llamada_despierta_pese_al_throttle = nWake() === wc0 + 1;
  // ...pero dos ofertas pegadas (< 3 s) piden un solo toque (su propio throttle: no un bucle de toques)
  const wc1 = nWake();
  await netA.send(idB, offerEnv('cs' + 'cc22dd')).catch(() => {});
  await sleep(400);
  r.llamada_no_hace_bucle = nWake() === wc1;
  // F-286 (dueño 31-12: «no sé si mandar la sacudida también aplica el despertador»): con el botón de la sacudida, igual que un texto
  if (peerB) peerB._wakeAt = 0;
  const ws = nWake();
  click(A.win, A.win.document.getElementById('latigo-btn'));
  await sleep(2500);
  r.sacudida_despierta = nWake() === ws + 1 && calls.filter((c) => /sender\.test\/wake/.test(c.url)).slice(-1)[0].body.to === SELB;
  // (b) un trozo que no es el primero (i>0) nunca dispara, aunque se libere el throttle
  if (peerB) peerB._wakeAt = 0;
  const w1 = nWake();
  await netA.send(idB, JSON.stringify({ t: 'c', i: 3, m: 'archivo-m1' })).catch(() => {});
  await sleep(800);
  r.trozo_siguiente_no_dispara = nWake() === w1;
  // (c) el primer trozo (i:0) de un archivo SÍ (es un mensaje nuevo), con el throttle liberado
  if (peerB) peerB._wakeAt = 0;
  const w2 = nWake();
  await netA.send(idB, JSON.stringify({ t: 'f', i: 0, m: 'archivo-m1b' })).catch(() => {});
  await sleep(800);
  r.primer_trozo_si_dispara = nWake() === w2 + 1;

  // #130b (dueño 31-10): «con la pantalla apagada una llamada entrante suena y llega una notificación como si fuera un
  // mensaje; eso está mal». Causa: por internet en segundo plano, la escucha nativa (NetBg) solo miraba el msgId del
  // sobre y lo sacaba como mensaje. Ahora la app marca el sobre de una OFERTA de llamada con cl:1 y NetBg lo saca como
  // LLAMADA a pantalla completa. Aquí se comprueba de punta a punta que esa marca viaja en el sobre que abre el que
  // recibe (y SOLO en ofertas), más que la detección reconoce la oferta 1-a-1 y la invitación de GRUPO (cruda y real).
  const msgEnv = (mid) => JSON.stringify({ v: 1, type: 'chat', from: idA, to: '', ts: Date.now(), seq: 1, msgId: mid, payload: { text: 'hi' } });
  const bodies = [];
  const origDeliver = netB._deliver.bind(netB);
  netB._deliver = function (nx, o) { bodies.push(o); return origDeliver(nx, o); };
  const grab = (mid) => bodies.find((b) => b && b.n === mid);
  if (peerB) peerB._wakeAt = 0;
  await netA.send(idB, offerEnv('cs' + 'ee33ff')).catch(() => {}); // oferta real (type:chat + cl:1 por fuera)
  await netA.send(idB, msgEnv('m-normal')).catch(() => {});        // mensaje normal: sin cl
  await waitFor(() => grab('cs' + 'ee33ff') && grab('m-normal'), 8000);
  netB._deliver = origDeliver;
  const offerBody = grab('cs' + 'ee33ff'), msgBody = grab('m-normal');
  r.sobre_oferta_marca_llamada = !!(offerBody && offerBody.cl === 1 && offerBody.n === 'cs' + 'ee33ff');
  r.sobre_mensaje_sin_marca = !!(msgBody && msgBody.cl !== 1 && msgBody.n === 'm-normal');
  // La detección reconoce la invitación de GRUPO cruda (nexo_gcall/invite) y la oferta 1-a-1 cruda (nexo_call/offer),
  // y NO confunde las señales internas de grupo (gcall/offer entre pares) con una llamada entrante.
  const jInvite = JSON.stringify({ type: 'nexo_gcall', op: 'invite', gid: 'gc12ab34' });
  r.detecta_invite_grupo_cruda = netA._isCallOffer(jInvite) && netA._newMsgId(jInvite) === 'gc12ab34';
  r.detecta_oferta_cruda = netA._isCallOffer(JSON.stringify({ type: 'nexo_call', op: 'offer', id: 'cl77' }));
  r.gcall_offer_no_es_llamada = !netA._isCallOffer(JSON.stringify({ type: 'nexo_gcall', op: 'offer', gid: 'gc12ab34' }));

  // SEC-1 (auditoría 28-10): un evento con created_at en el FUTURO (contacto malicioso, o un relé que reenvía un sobre
  // legítimo cambiándole la fecha) NO debe envenenar lastSeen; si lo hiciera, el filtro `since` saltaría al futuro y B
  // dejaría de recibir CUALQUIER mensaje por internet, para siempre. Se acota a «ahora».
  let capturado = null;
  const origOnEvent = netB._onEvent.bind(netB);
  netB._onEvent = async function(ev) { capturado = ev; return origOnEvent(ev); };
  if (peerB) peerB._wakeAt = 0;
  await netA.send(idB, JSON.stringify({ type: 'chat', msgId: 'sec1-captura' })).catch(() => {});
  await waitFor(() => !!capturado, 8000);
  netB._onEvent = origOnEvent;
  if (capturado) {
    const dentro10a = Math.floor(Date.now() / 1000) + 10 * 365 * 86400;
    const futuro = Object.assign({}, capturado, { id: 'sec1-futuro-' + Date.now(), created_at: dentro10a });
    await netB._onEvent(futuro); // mismo sobre (descifra), pero con fecha disparatada
    r.lastSeen_acotado_a_ahora = (netB.state.lastSeen || 0) <= Date.now() + 2000;
  } else { r.lastSeen_acotado_a_ahora = false; }

  // SEC-4 (auditoría 28-10): un frame de relé enorme se descarta antes de JSON.parse (como el nativo con SafeJson).
  // Se sigue el id concreto 'sec4' (no un contador general, que capturaría entregas asíncronas de otros envíos).
  let sawSec4 = false;
  const oe = netB._onEvent.bind(netB);
  netB._onEvent = async function(ev) { if (ev && ev.id === 'sec4') sawSec4 = true; return oe(ev); };
  const hugeFrame = JSON.stringify(['EVENT', 'matchsub', { id: 'sec4', content: 'A'.repeat(400000), tags: [] }]);
  netB._onRelayMsg('wss://x', { waits: new Map(), sub: 'matchsub' }, hugeFrame);
  await sleep(200);
  r.frame_enorme_no_procesado = !sawSec4; // sin el tope, JSON.parse pasaría y _onEvent vería el id 'sec4'
  netB._onEvent = oe;

  // Un saludo (sin contenido) NO debe disparar toque (solo los mensajes de verdad)
  const antes = calls.length;
  netA._hello(idB);
  await sleep(1500);
  r.saludo_no_dispara_toque = calls.filter((c) => /sender\.test\/wake/.test(c.url)).length === wakes.length || calls.length === antes;

  // S11 CAMBIOS (revisora 05:05): el enviador caído al arrancar (503 y luego sin respuesta) no deja a B toda la sesión sin sello:
  // reintenta con retroceso y, cuando el enviador vuelve, lo pide sin reiniciar; `sealAskAt` solo se marca con 2xx
  const caida = []; let modo = 0;
  B.win.fetch = function (url, opts) {
    let body = null; try { body = JSON.parse(opts.body); } catch (e) {}
    caida.push({ url: String(url), body: body, modo: modo });
    if (modo === 0) { modo = 1; return Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) }); }
    if (modo === 1) { modo = 2; return Promise.reject(new Error('sin red')); }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });
  };
  netB.setSender('https://sender.test/wake');
  const selloPrevB = netB.fcmToken; netB.fcmToken = ''; // B aún sin sello (arranque con el enviador caído)
  netB.state.sealAskAt = 0; netB._sealRetryMs = [300, 300, 300]; netB._sealFails = 0;
  netB._wakeSeal({ token: TOKB });
  await sleep(150);
  r.S11_caido_no_marca = !(Number(netB.state.sealAskAt) > 0);
  await waitFor(() => caida.filter((c) => c.body && c.body.seal === TOKB).length >= 3, 5000);
  r.S11_reintenta_hasta_2xx = caida.filter((c) => c.body && c.body.seal === TOKB).length === 3 && Number(netB.state.sealAskAt) > 0;
  await sleep(800);
  r.S11_tras_2xx_no_repite = caida.filter((c) => c.body && c.body.seal === TOKB).length === 3;
  // (revisora 05:31) a: un token NUEVO de FCM no espera las 6 h del anterior; b: un enviador que no contesta corta a los 20 s (aquí 300 ms)
  const TOKB2 = TOKB.replace(/.$/, 'Z'); const nA0 = caida.length; let cuelga = true;
  B.win.fetch = function (url, opts) {
    let body = null; try { body = JSON.parse(opts.body); } catch (e) {}
    caida.push({ url: String(url), body: body });
    if (cuelga) { cuelga = false; return new Promise(() => {}); }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });
  };
  netB._sealTopeMs = 300;
  netB._wakeSeal({ token: TOKB2 });
  await waitFor(() => caida.slice(nA0).filter((c) => c.body && c.body.seal === TOKB2).length >= 2, 5000);
  r.S11_token_nuevo_no_espera_6h = caida.slice(nA0).some((c) => c.body && c.body.seal === TOKB2);
  r.S11_tope_20s_reintenta = caida.slice(nA0).filter((c) => c.body && c.body.seal === TOKB2).length === 2 && netB._sealOkTok === TOKB2;
  netB._sealTopeMs = null; netB._rawTok = TOKB;
  netB._sealRetryMs = null;
  netB.fcmToken = selloPrevB;

  // 14A (dueño 23-11): toque SELLADO. B pide su sello al enviador (POST {seal: su token}, una vez cada 6 h); el sello le llega por FCM a
  // su nativo; desde ahí B comparte el SELLO (no el token) y A despierta a B con {to: sello}
  const callsB = installFetchSpy(B.win);
  netB.setSender('https://sender.test/wake');
  netB.state.sealAskAt = 0;
  netB._wakeSeal({ token: TOKB });
  await sleep(300);
  netB._wakeSeal({ token: TOKB });
  await sleep(300);
  const seals = callsB.filter((c) => c.body && c.body.seal !== undefined);
  r.sello_pedido_una_vez = seals.length === 1 && seals[0].body.seal === TOKB && Object.keys(seals[0].body).length === 1;
  const SEALED = 's1.' + 'Q'.repeat(60);
  nB.fcmSealed = SEALED;                          // llega por FCM al nativo de B
  netB._wakeSeal({ token: TOKB, sealed: SEALED }); // (B ya tenía un sello s1.: el nativo se lo entrega y la app lo adopta)
  r.sello_adoptado_s = await waitFor(() => netB.fcmToken === SEALED, 30000);
  netB._hello(idA);
  r.A_recibe_sello_s = await waitFor(() => (netA.peers.get(idB) || {}).fcmToken === SEALED, 20000);
  const nW = calls.length;
  netA._wakeAt && netA._wakeAt.clear && netA._wakeAt.clear(); { const pB = netA.peers.get(idB); if (pB) pB._wakeAt = 0; } // (el toque anterior con SELB gastó el de WAKE_MIN_MS)
  sendText(A, 'otro mensaje: despierta a B con el sello');
  await waitFor(() => calls.slice(nW).some((c) => c.body && c.body.to === SEALED), 15000);
  r.toque_con_sello = calls.slice(nW).some((c) => c.body && c.body.to === SEALED) && !calls.slice(nW).some((c) => c.body && c.body.to === TOKB);
  // SEG-1 (07-12): BOLETO por contacto. Con la llave de boletos (llega con el sello), B ya no da a A el sello general sino SU boleto
  // (s2.…: ligado a la pareja, con época y caducidad); el enviador real (worker.js) lo abre al token de B; el aviso de presencia (uno para
  // todos) ya no lleva el sello general; al borrar B a A, B pide retirar su boleto y el enviador deja de aceptarlo.
  const W = await import(path.resolve(__dirname, '../../push-sender/cloudflare/worker.js'));
  const wenv = { WAKE_KEY: Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 37 + 11) & 255)).toString('base64') };
  const S2 = await W.sealToken(wenv, TOKB), K2 = await W.phoneKey(wenv, TOKB);
  nB.fcmSealed = S2; nB.fcmSealK = K2;
  netB._wakeSeal({ token: TOKB, sealed: S2, sk: K2 });
  netB._hello(idA);
  r.A_recibe_boleto_s = await waitFor(() => /^s2\./.test((netA.peers.get(idB) || {}).fcmToken || ''), 20000);
  const tkB = (netA.peers.get(idB) || {}).fcmToken || '';
  const abierto = await W.openTicket(wenv, tkB);
  r.boleto_abre_al_token_de_B = !!abierto && abierto.tok === TOKB && abierto.ep === 0;
  r.presencia_sin_sello_general = netB._helloFields({}).f === undefined && netB._helloFields({}, idA).f === tkB;
  const nW2 = calls.length;
  netA.peers.get(idB)._wakeAt = 0;
  sendText(A, 'tercero: despierta a B con su boleto');
  await waitFor(() => calls.slice(nW2).some((c) => c.body && c.body.to === tkB), 15000);
  r.toque_con_boleto = calls.slice(nW2).some((c) => c.body && c.body.to === tkB) && !calls.slice(nW2).some((c) => c.body && (c.body.to === S2 || c.body.to === TOKB));
  // S-10: al BLOQUEAR, su boleto se retira igual (antes solo al borrar: el bloqueado seguía pudiendo despertar el teléfono); mientras está
  // bloqueado no recibe otro, y al desbloquear recibe uno nuevo que sí vale
  const storeQ = new Map(), stQ = { get: async (k) => storeQ.get(k), put: async (k, v) => { storeQ.set(k, v); } };
  const nQ = callsB.length;
  const caja = B.win.bleInterface._outboxPk || (B.win.bleInterface._outboxPk = new Map()); caja.set('msg_s10', { id: 'msg_s10', nx: idA, p: 'x', mf: tkB });
  B.win.__nexoBlock.set(idA, true);
  await waitFor(() => callsB.slice(nQ).some((c) => c.body && c.body.revoke), 10000);
  const rq = (callsB.slice(nQ).find((c) => c.body && c.body.revoke) || {}).body || {};
  const macQ = rq.revoke === S2 && rq.cid === abierto.cid && rq.ep === 1 && rq.m === await W.revokeMac(K2, rq.cid, 1);
  if (macQ) await W.guardOp(stQ, { op: 'revoke', cid: rq.cid, ep: rq.ep });
  r.bloquear_retira_boleto = macQ && (await W.guardOp(stQ, { kind: 'wake', cid: abierto.cid, ep: 0 })).ok === false;
  await netB._wakeTicketWarm(idA);
  r.bandeja_sin_boleto_retirado = !caja.has('msg_s10');
  r.bloqueado_sin_boleto_nuevo = !netB._helloFields({}, idA).f;
  B.win.__nexoBlock.set(idA, false);
  await netB._wakeTicketWarm(idA);
  const tkN = await W.openTicket(wenv, netB._helloFields({}, idA).f || '');
  r.desbloqueado_boleto_nuevo_vale = !!tkN && tkN.ep === 1 && (await W.guardOp(stQ, { kind: 'wake', cid: tkN.cid, ep: tkN.ep })).ok !== false;
  const nR = callsB.length;
  B.win.bleInterface.removeContact(idA, 'prueba SEG-1');
  await waitFor(() => callsB.slice(nR).some((c) => c.body && c.body.revoke), 10000);
  const rv = (callsB.slice(nR).find((c) => c.body && c.body.revoke) || {}).body || {};
  const store = new Map(), st = { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); } };
  const macOk = rv.revoke === S2 && rv.cid === abierto.cid && rv.ep === 2 && rv.m === await W.revokeMac(K2, rv.cid, 2);
  if (macOk) await W.guardOp(st, { op: 'revoke', cid: rv.cid, ep: rv.ep });
  r.borrar_retira_boleto = macOk && (await W.guardOp(st, { kind: 'wake', cid: abierto.cid, ep: 1 })).ok === false && netB._wakeEp(idA) === 2;
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar|TypeError|undefined is not/.test(l)).slice(0, 4);
  const ok = r.S11_token_nuevo_no_espera_6h && r.S11_tope_20s_reintenta && r.S11_caido_no_marca && r.S11_reintenta_hasta_2xx && r.S11_tras_2xx_no_repite && r.A_tiene_su_token && r.B_tiene_su_token && r.intercambio_token_s !== null &&
    r.S11_sin_sello_fcmToken_vacio && r.S11_crudo_no_se_comparte && r.A_conoce_sello_de_B && r.B_conoce_sello_de_A && r.sello_de_B_guardado &&
    r.toque_llamado && r.toque_con_sello_de_B && r.toque_solo_token && r.toque_sin_contenido &&
    r.throttle_no_repite && r.trozo_siguiente_no_dispara && r.primer_trozo_si_dispara &&
    r.llamada_despierta_pese_al_throttle && r.llamada_no_hace_bucle && r.sacudida_despierta &&
    r.sobre_oferta_marca_llamada && r.sobre_mensaje_sin_marca &&
    r.detecta_invite_grupo_cruda && r.detecta_oferta_cruda && r.gcall_offer_no_es_llamada &&
    r.lastSeen_acotado_a_ahora && r.frame_enorme_no_procesado &&
    r.sello_pedido_una_vez && r.sello_adoptado_s !== null && r.A_recibe_sello_s !== null && r.toque_con_sello &&
    r.A_recibe_boleto_s !== null && r.boleto_abre_al_token_de_B && r.presencia_sin_sello_general && r.toque_con_boleto && r.borrar_retira_boleto &&
    r.bloquear_retira_boleto && r.bandeja_sin_boleto_retirado && r.bloqueado_sin_boleto_nuevo && r.desbloqueado_boleto_nuevo_vale &&
    !r.errores.length;
  r.resultado = ok ? 'OK' : 'FAIL';
  console.log('FCMWAKE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_fcmwake.txt'), logs.join('\n'));
  await r1.stop(); await r2.stop();
  process.exit(0);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_fcmwake.txt'), logs.join('\n')); process.exit(1); });
