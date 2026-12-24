// F-124 (EDC): sin internet y con solo desconocidos alrededor, nadie prestaba el suyo: el puente a internet dejaba fuera los enlaces «de paso»
// (F-120). A y C son contactos; A no tiene internet y C está lejos, con internet. Cerca de A solo está B, que tiene internet y no la conoce.
//  D1  A escribe a C → llega por el internet de B y A recibe el ✓✓;  D2  C contesta y le llega a A;
//  D3  B no gana contactos ni lee nada;  D4  por ese enlace no sale el NEXO ID, la clave ni el nombre de A, ni los de B;
//  D5  lo que A le pide al relé por B no lleva nada que salga de su NEXO ID, ni toques;
//  D6  una solicitud de A a otro no sale por B (su buzón sale del NEXO ID del otro) y A se entera de que no salió;
//  D9  la primera llamada de vuelta cae: se le vuelve a llamar enseguida, no al minuto
//  D7  B pregunta por radio quién es A con el puente en marcha: A no lo dice;  D8 el enlace se corta un momento: sigue sin decirse y se rehace.
// Uso: node prestadopaso.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2]);
let RELAYS = [];
// Sin antena: ningún relé contesta
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({}); }, 30); } send() { throw new Error('sin red'); } close() {} }
const opts = { noTor: true, readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], asymmetric: true };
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
async function boot(name, native, noNet) {
  const dir = buildDir;
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(dir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(dir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = RELAYS; if (noNet) win.WebSocket = NoNetWS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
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
  const r = { prueba: 'prestadopaso' }, mal = [];
  const ok = (k, v, info) => { r[k] = v === true ? true : (info === undefined ? v : info); if (v !== true) mal.push(k); };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio(), names = ['A', 'B', 'C', 'D'], nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, [n + n, n + n, n + n, n + n, n + n, '0' + (i + 1)].join(':'), Object.assign({}, opts)); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n], n === 'A')))).forEach((p) => { P[p.name] = p; });
  const ble = (n) => P[n].win.bleInterface, id = (n) => ble(n).localNexoId.toLowerCase();
  const solo = (pares) => names.forEach((x, i) => names.slice(i + 1).forEach((y) => { if (pares.includes(x + y)) radio.unblock(nat[x], nat[y]); else radio.block(nat[x], nat[y]); }));
  solo(['AC', 'BD']);   // cada pareja se agrega lejos de la otra
  const pareja = async (x, y) => {
    ble(x).togglePanel(); await addFound(P[x], y); if (P[x].win.document.getElementById('ble-panel').classList.contains('active')) ble(x).togglePanel(); await sleep(500);
    await openChatWith(P[x], y); await sendText(P[x], 'hola ' + y);
    const clave = (a, b2) => !!(P[a].win.vaultLoadContacts().find((c) => c.name === b2) || {}).publicKey;
    await waitFor(() => clave(x, y) && clave(y, x), 20000); await sleep(1500); await closeChat(P[x]);
    return clave(x, y) && clave(y, x);
  };
  ok('emparejan', (await Promise.all([pareja('A', 'C'), pareja('B', 'D')])).every(Boolean));
  ok('de_verdad_anonimos', await waitFor(() => names.every((n) => !ble(n)._isVisible()), 5000) !== null);
  // Lo que lee la app de cada uno (paquetes enteros)
  const lee = { A: [], B: [] };
  ['A', 'B'].forEach((n) => { const bi = ble(n), o = bi._prePayload.bind(bi); bi._prePayload = (d) => { lee[n].push(String((d && (d.content || d.data)) || '')); return o(d); }; });
  names.forEach((n) => { air[n] = []; });
  solo(['AB']);   // C y D lejos; de A solo queda cerca B
  ok('B_y_C_con_internet', await waitFor(() => ['B', 'C'].every((n) => ble(n).net.online()), 30000) !== null);
  ok('A_sin_internet', ble('A').net._realOpenCount() === 0);
  await waitFor(() => ble('A').relay.anon.size > 0, 40000);
  await openChatWith(P.A, 'C'); await sendText(P.A, 'SECRETO-corto');
  r.llega_s = await waitFor(async () => (await P.C.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'SECRETO-corto'), 90000); ok('D1_llega', r.llega_s !== null);
  r.check_s = r.llega_s === null ? null : await waitFor(() => ['delivered', 'read'].includes(status(P.A, 'SECRETO-corto')), 30000); ok('D1_doble_palomita', r.check_s !== null);
  // C tiene quien lo despierte: su toque no sale por un desconocido
  const nA = ble('A').net, pc = nA.peers.get(id('C')); r.toque_pedido = !!pc && nA.gwOnly() && !!nA.senderUrl();
  if (pc) { pc.fcmToken = 's1.TOQUEDEC' + 'x'.repeat(40); pc._wakeAt = 0; nA._wake(id('C'), false, 'prueba'); }
  await openChatWith(P.C, 'A'); await sendText(P.C, 'SECRETO-vuelta');
  r.vuelta_s = await waitFor(async () => (await P.A.win.vaultLoadMessages(id('C'))).some((m) => m.content === 'SECRETO-vuelta'), 60000); ok('D2_contesta', r.vuelta_s !== null);
  ok('D2_sigue_prestando', await (async () => { await sleep(66000); await sendText(P.A, 'SECRETO-luego'); return await waitFor(async () => (await P.C.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'SECRETO-luego'), 20000) !== null; })());
  const { _reqTagPub, _day } = await importSrc('net/net_link_shared.js'), X = 'nxnadienad';
  ok('D6_sin_salir', await ble('A').net.sendRequest(X, 'req', 'A').then(() => 'salió', () => true));
  const yoB = { v: 1, type: 'kx', from: id('B'), pk: (P.D.win.vaultLoadContacts().find((c) => c.name === 'B') || {}).publicKey, rq: 1 };
  const conA = () => Array.from(ble('B')._deviceStates.keys()).filter((d) => ble('B').relay._isReady(d) && [nat.A.address, nat.A.initAddress].some((m) => m.replace(/:/g, '').toLowerCase() === d.replace(/[:-]/g, '').toLowerCase()));
  r.pregunto = conA().length; for (const d of conA()) await nat.B.plugin().sendMessage({ deviceId: d, message: JSON.stringify(yoB) }).catch((e) => { r.pregunto = String(e); });
  await sleep(4000); ok('D7_llego_la_pregunta', lee.A.some((t) => t.includes(id('B')) && /"rq":1/.test(t)));
  const dichoA = [id('A')].filter((q) => lee.B.concat(air.B.map((x) => x.t).join('')).some((t) => t.toLowerCase().includes(q))); ok('D7_A_no_lo_dice', dichoA.length === 0, dichoA);
  const dichoB = lee.A.filter((t) => t.includes(id('B'))).length; lee.A = lee.A.filter((t) => !t.includes('"rq":1')); air.A = []; r.dichoB = dichoB;
  // Desde aquí, solo lo del puente: B ya dijo quién es, y al reconectar A lo saluda como a cualquiera que se haya presentado (F-120)
  const corte = { A: lee.A.length, B: lee.B.length }, airAntes = { A: air.A.slice(), B: air.B.slice() };
  radio.block(nat.A, nat.B); await sleep(300); radio.unblock(nat.A, nat.B); ble('A').relay._connectAnon(nat.B.address, true);
  for (let i = 0; i < 12; i++) { await sleep(500); if (i === 2) sendText(P.A, 'SECRETO-corte'); if (i === 4) sendText(P.C, 'SECRETO-corte-c'); }
  r.rehace_s = await waitFor(async () => (await P.C.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'SECRETO-corte'), 120000);
  // El enlace sirvió: que se corte no es un intento fallido, y no hay que esperar el minuto de castigo para volver a llamarlo
  ok('D8_se_rehace', r.rehace_s !== null && r.rehace_s < 45, r.rehace_s); ok('D8_sin_castigo', !logs.some((l) => /\[A\].*Conexión de paso con bb[08]2 sin éxito/.test(l)));
  // D9 (inestable en el CI, rev/86a589c: 77 s): la PRIMERA llamada de vuelta a quien acababa de prestar cae de verdad: el nativo la marcó y la soltó sin
  // conectar. Solo entonces vuelve a estar cerca (si no, esa misma llamada acaba conectando y no se prueba nada). Se le llama enseguida, no al minuto
  { const b = ble('A'), rel = b.relay, dev = nat.B.address, sirvio = rel._isReady(dev); radio.block(nat.A, nat.B); await sleep(1500);
    // Una petición de paso de hace menos de 15 s sobre esa dirección se da por en curso (_connectAnon) y no se vuelve a pedir: con la máquina rápida la de D8
    // tenía 12,8 s y el nativo no marcaba nada (rev/f2452f7, 24-12: marco=null). Se pone siempre en ese caso y se espera a que venza
    const enCurso = () => [...rel.transient.values()].find((x) => x.deviceId === dev); { const x = enCurso(); if (x) x.since = Math.max(x.since, Date.now() - 12800); }
    if (!process.env.D9_SIN_ESPERA) await waitFor(() => { const x = enCurso(); return !x || Date.now() - x.since > 15100; }, 20000);
    const t0 = Date.now(); r.d9_pedida = rel._connectAnon(dev, true);
    const marco = await waitFor(() => b.linkPassMarcado(dev, t0), 15000), solto = marco === null ? null : await waitFor(() => Date.now() - t0 > 15200 && !b.linkPassVivo(dev), 40000);
    r.D9_info = { sirvio, marco, solto, cuenta: [...(rel._passFail || new Map())].map(([k, f]) => [k.slice(-4), f.n, !!f.last]) }; ok('D9_cayo_la_primera', sirvio && marco !== null && solto !== null, r.D9_info); radio.unblock(nat.A, nat.B); await sendText(P.A, 'SECRETO-otravez'); }
  r.otra_vez_s = await waitFor(async () => (await P.C.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'SECRETO-otravez'), 120000); ok('D9_vuelve_enseguida', r.otra_vez_s !== null && r.otra_vez_s < 35, r.otra_vez_s);
  const pk = (n) => { const o = P[{ A: 'C', B: 'D' }[n]].win.vaultLoadContacts().find((c) => c.name === n); return (o && o.publicKey) || ''; };
  const dice = (en, de) => { const l = lee[en].filter((t, i) => i < corte[en] || /"type":"ig"/.test(t)).concat(airAntes[en].map((x) => x.t).join('')); return l.filter((t) => [id(de), pk(de).slice(0, 24)].some((q) => q && t.toLowerCase().includes(q.toLowerCase()))).map((t) => t.slice(0, 160)).slice(0, 3); };
  const ig = lee.B.filter((t) => /"type":"ig"/.test(t)); r.pedidos = ig.length;
  ok('D3_B_no_lo_lee', !lee.B.some((t) => /SECRETO/.test(t)));
  ok('D3_B_sin_contactos_nuevos', P.B.win.vaultLoadContacts().map((c) => c.name).join() === 'D' && P.A.win.vaultLoadContacts().map((c) => c.name).join() === 'C');
  ok('D4_se_oyo', ig.length > 3);
  ok('D4_A_no_dice_quien_es', dice('B', 'A').length === 0, dice('B', 'A').join(' || '));
  ok('D4_B_no_dice_quien_es', dice('A', 'B').length === 0, dice('A', 'B').join(' || '));
  await ble('A').net._refreshTags();
  const suya = [0, -1].map((o) => _reqTagPub(X, _day(o))); ok('D6_B_no_ve_a_quien', !lee.B.some((t) => suya.some((q) => t.includes(q))));
  const mias = Array.from(ble('A').net.reqTags.keys()); r.etiquetas = mias.length;
  ok('D5_nada_de_mi_id', mias.length > 0 && !ig.some((t) => mias.some((m) => t.includes(m))));
  ok('D5_sin_toques', r.toque_pedido && !ig.some((t) => /TOQUEDEC|"op":"w"/.test(t)));
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5); if (r.errores.length) mal.push('errores');
  r.resultado = mal.length ? 'FALLO' : 'OK'; r.mal = mal;
  console.log('PRESTADOPASO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_prestadopaso.txt'), logs.join('\n'));
  names.forEach((n) => { try { ble(n).net._closeAll(); } catch (e) {} });
  await r1.stop(); await r2.stop();
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_prestadopaso.txt'), logs.join('\n')); process.exit(1); });
