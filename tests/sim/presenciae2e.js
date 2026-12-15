// 06-12 (docs/PRESENCIA_RELES.md, pasos a y c): el AVISO DE PRESENCIA de punta a punta, con dos teléfonos de la build nueva solo por
// internet (relés de prueba reales): cada uno recibe la llave del otro en el primer sobre/saludo y después se ven por el aviso.
//  E1  los dos tienen la llave del otro y se ven en línea;
//  E2  B se va (app oculta): A lo da por ido en < 15 s por su aviso «me voy» (antes: hasta 150 s con el saludo viejo);
//  E3  B vuelve: A lo ve en línea en < 10 s y B no mandó NINGÚN saludo (solo su aviso: un sobre para todos);
//  E4  A abre el chat de B con su aviso reciente: no le saluda (gratis).
//  E5  (SEG-2) otro contacto de B, con la llave de presencia de B, falsifica un aviso «de B» ante A: A lo descarta (firma de identidad).
//  E2b (P4·F4) con B ido por su «me voy» y con su token del toque: canReach false pero net.alcanza true, h.buzon true, la cabecera (linkOf vista) 'internet' y sin vaivén
//      al alternar v:0/v:1; sin token ni buzón, o con el «me voy» sin firma, inalcanzable como antes.
//  E6  (3248, F2-V7) tras reiniciar, un aviso viejo de B repetido ya no se acepta (el último aceptado queda guardado).
// Contraprueba: 3231 (sin presencia): E1 y E2 fallan.
// Uso: node presenciae2e.js <dir_build>
'use strict';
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
const TAG = (p) => 'p=' + p.name + '_';
async function boot(p) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      let vis = 'visible'; p.setVis = (v) => { vis = v; try { win.document.dispatchEvent(new win.Event('visibilitychange')); } catch (e) {} };
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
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
const vis = (c) => { const s = String(c == null ? '' : c); if (s.charAt(0) === '{') { try { const o = JSON.parse(s); if (o && typeof o.t === 'string') return o.t; } catch (e) {} } return s; };
const own = async (p, chat, text) => (await p.win.vaultLoadMessages(chat)).find((m) => m._own && vis(m.content).trim() === text);
const has = async (p, chat, text) => (await p.win.vaultLoadMessages(chat)).some((m) => !m._own && vis(m.content).trim() === text);
const stOf = async (p, chat, text) => { const m = await own(p, chat, text); return m ? m.status : null; };
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((r) => r.muteTag(TAG(p))); }
function online(p) { p.noNet = false; relays.forEach((r) => r.wakeTag(TAG(p))); p.native.setNetwork('cell'); }


(async () => {
  const r = { prueba: 'presenciae2e', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const A = { name: 'A', native: new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })) };
  const B = { name: 'B', native: new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' })) };
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  await boot(A); await boot(B);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('PRESENCIAE2E ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  radio.block(A.native, B.native);
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000); await closeChat(A);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2000); await closeChat(B);
  const netA = A.win.bleInterface.net, netB = B.win.bleInterface.net;
  const upAB = () => { netA.tick(); const p = netA.peers.get(idB); return !!(p && p.up); };
  r.E1_llaves_s = await waitFor(() => !!(netA.state.peerPres && netA.state.peerPres[idB] && netB.state.peerPres && netB.state.peerPres[idA]), 30000);
  r.E1_en_linea = await waitFor(upAB, 30000) !== null;
  // E2: B se va
  B.setVis('hidden');
  r.E2_ido_s = await waitFor(() => !upAB(), 15000);
  // E2b (P4·F4): el «me voy» firmado de B + su token del toque: A lo sigue alcanzando por buzón/FCM (canReach sigue false)
  const biA = A.win.bleInterface, pB2 = netA.peers.get(idB) || {};
  pB2.fcmToken = pB2.fcmToken || ('F'.repeat(40));
  const vistaA = () => biA.linkOf(idB, true);
  r.E2b_firmado = pB2.presSig === true;
  r.E2b_canReach_false = netA.canReach(idB) === false;
  r.E2b_alcanza = typeof netA.alcanza === 'function' && netA.alcanza(idB) === true;
  const hB = biA._rutaHechos(idB);
  r.E2b_hechos = hB.net === false && hB.buzon === true;
  r.E2b_cabecera_internet = vistaA() === 'internet';
  const mbx0 = netA.mailboxOk; netA.mailboxOk = () => false; const tok0 = pB2.fcmToken; pB2.fcmToken = '';
  r.E2b_sin_token_ni_buzon = netA.alcanza(idB) === false && vistaA() === 'none' && !biA._rutaHechos(idB).buzon;
  netA.mailboxOk = mbx0; pB2.fcmToken = tok0;
  const sig0 = pB2.presSig; pB2.presSig = false; r.E2b_sin_firma_no_cuenta = netA.alcanza(idB) === false; pB2.presSig = sig0;
  // E3: B vuelve; ningún saludo suyo (clase «saludo» en su cuenta de sobres) desde aquí
  const nB0 = ((netB._pubStats && netB._pubStats.t) || []).length;
  B.setVis('visible');
  const vaiven = []; const tV = Date.now();
  while (Date.now() - tV < 6000 && !upAB()) { vaiven.push(vistaA()); await sleep(200); }
  r.E3_vuelve_s = await waitFor(upAB, 10000);
  vaiven.push(vistaA());
  r.E2b_sin_vaiven = vaiven.every((x) => x === 'internet');
  await sleep(1500);
  const deB = ((netB._pubStats && netB._pubStats.t) || []).slice(nB0).map((x) => x[1]);
  r.E3_sobres_de_B = Array.from(new Set(deB));
  r.E3_sin_saludos = !deB.some((c) => c === 'saludo') && deB.some((c) => c === 'presencia');
  // E4: A abre el chat de B (aviso reciente): ningún saludo
  const pA = netA.peers.get(idB) || {}; pA.helloAt = 0; pA.lastRx = Date.now() - 60000;
  r.E4_no_saluda = netA.probe(idB, 'Al abrir el chat') === false;
  // E5 (SEG-2, 07-12): otro contacto de B (tiene su llave de presencia, que es una para todos) FALSIFICA un aviso «de B» ante A con otro
  // token del toque y otra dirección de Tor. A no debe creerlo: el aviso de verdad lleva la firma de la identidad de B (base: lo cree).
  const D = path.join(__dirname, '.deps/node_modules/@noble');
  const { schnorr } = await import(path.join(D, 'curves/secp256k1.js'));
  const { hmac } = await import(path.join(D, 'hashes/hmac.js'));
  const { sha256 } = await import(path.join(D, 'hashes/sha2.js'));
  const hx = (b) => Buffer.from(b).toString('hex');
  const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  const rawB = Buffer.from(netA.state.peerPres[idB], 'base64');
  const now5 = Date.now(), w5 = Math.floor(now5 / (6 * 3600000));
  const sk5 = Buffer.from((BigInt('0x' + hx(hmac(sha256, rawB, Buffer.from('pres|' + w5)))) % (N - 1n) + 1n).toString(16).padStart(64, '0'), 'hex');
  const pub5 = hx(schnorr.getPublicKey(sk5));
  const FORJADO = 'FORJADO-por-otro-contacto-' + 'z'.repeat(20);
  const body5 = { t: now5 + 5000, v: 1, pv: 1, w: 0, f: FORJADO, o: 'a'.repeat(56) + '.onion', op: 80 };
  const key5 = await crypto.subtle.importKey('raw', rawB, 'AES-GCM', false, ['encrypt']);
  const iv5 = crypto.getRandomValues(new Uint8Array(12));
  const ct5 = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv5, additionalData: Buffer.from('NEXO-PRES|' + w5) }, key5, Buffer.from(JSON.stringify(body5))));
  const ev5 = { id: 'e5', pubkey: pub5, kind: 30078, created_at: Math.floor(now5 / 1000), tags: [['d', 'nx']], content: Buffer.concat([Buffer.from(iv5), Buffer.from(ct5)]).toString('base64') };
  netA._presAuthors(netA._netContacts());
  r.E5_firmante_reconocido = (netA.presAuth && netA.presAuth.get(pub5)) === idB;
  const pB5 = netA.peers.get(idB) || {};
  const tokAntes = pB5.fcmToken;
  await netA._onPres(ev5);
  await sleep(300);
  r.E5_falso_rechazado = r.E5_firmante_reconocido && (netA.peers.get(idB) || {}).fcmToken === tokAntes && (netA.peers.get(idB) || {}).onion !== body5.o;
  // E6 (prueba destructiva 3248, F2-V7): tras reiniciar (la memoria del último aviso se pierde), un aviso VIEJO de B repetido ya no se
  // acepta: el último aceptado queda guardado (base: se acepta)
  const evB = [].concat(r1.events, r2.events).filter((ev) => ev.kind === 30078 && netA.presAuth && netA.presAuth.get(ev.pubkey) === idB).sort((a, b) => a.created_at - b.created_at);
  const pB6 = netA.peers.get(idB) || {};
  r.E6_hay_aviso = evB.length > 1 && !!(netA.state.peerPresT && netA.state.peerPresT[idB]);
  pB6.presT = 0; // como tras reiniciar la app
  if (evB.length) await netA._onPres(evB[0]);
  await sleep(200);
  r.E6_viejo_descartado = r.E6_hay_aviso && !((netA.peers.get(idB) || {}).presT > 0);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.E1_llaves_s !== null && r.E1_en_linea && r.E2_ido_s !== null && r.E2b_firmado && r.E2b_canReach_false && r.E2b_alcanza && r.E2b_hechos && r.E2b_cabecera_internet && r.E2b_sin_token_ni_buzon && r.E2b_sin_firma_no_cuenta && r.E2b_sin_vaiven && r.E3_vuelve_s !== null && r.E3_sin_saludos && r.E4_no_saluda && r.E5_falso_rechazado && r.E6_viejo_descartado && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PRESENCIAE2E ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_presenciae2e.txt'), logs.join('\n'));
  await Promise.all(relays.map((x) => x.stop()));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PRESENCIAE2E ' + JSON.stringify({ prueba: 'presenciae2e', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
