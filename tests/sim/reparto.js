// SEG-3 (07-12, sesión de seguridad): REPARTO DE ETIQUETAS entre relés (src/core/ruta/reparto.js). Antes, cada relé recibía en una sola
// suscripción TODAS mis etiquetas y, si pedía identificarse (NIP-42), una firma con cada clave: el relé ligaba todo a mi IP. Dos teléfonos
// de la build nueva, solo por internet, con 4 relés de prueba (uno pide identificarse):
//  R0  el vector común con el nativo (tests/vectores/reparto.json) da lo mismo aquí;
//  R1  cada uno confirma al otro que publica repartido (tk) y, desde ahí, cada etiqueta de A en B se escucha en EXACTAMENTE 2 relés (su par),
//      ningún relé tiene todas las de A, y el relé que pide identificarse solo recibe firmas de las claves que escucha en él;
//  R2  entrega: 10 textos de A a B y 10 de B a A llegan todos (se mide el tiempo; con --sin, la build sin reparto para comparar);
//  R4  (F-32, batería) quieto, dos repasos de los relés no vuelven a sacar el reparto (un SHA-256 por etiqueta, relé de la lista y relé abierto);
//  R3  cae uno de los dos relés del par de la etiqueta de hoy: lo que A manda a B sigue llegando (B vuelve a escucharla en todos).
// Contraprueba: la build anterior (o --sin) escucha cada etiqueta en los 4 relés (R1 en rojo).
// Uso: node reparto.js <dir_build> [--sin]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const SIN = process.argv.includes('--sin');
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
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
      if (SIN) win.NEXO_SIN_REPARTO = true;
      const TE = win.TextEncoder; p.repartos = 0; // R4: cada vez que se saca el orden de una etiqueta en un relé
      win.TextEncoder = class extends TE { encode(t) { if (String(t).indexOf('nexo-rep1|') === 0 && String(t).split('|').length === 3) p.repartos++; return super.encode(t); } };
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => 'visible' });
      win.Capacitor = { Plugins: { NexoBLE: p.native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      const Real = win.WebSocket;
      const tagged = (u) => { try { const x = new URL(String(u)); if (x.hostname === '127.0.0.1') { x.searchParams.set('p', p.name + '_'); return x.toString(); } } catch (e) {} return u; };
      const WS = function (u, pr) { return pr ? new Real(tagged(u), pr) : new Real(tagged(u)); };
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
const recibidos = async (p, chat, pref) => (await p.win.vaultLoadMessages(chat)).filter((m) => !m._own && vis(m.content).indexOf(pref) === 0).length;

// Lo que el relé tiene suscrito / identificado de las conexiones de un teléfono
function subsOf(relay, who) {
  const p = new Set(), authed = new Set();
  relay.wss.clients.forEach((c) => {
    if ((c.tag || '').indexOf('p=' + who + '_') < 0) return;
    (c.subs || new Map()).forEach((filters) => filters.forEach((f) => (f['#p'] || []).forEach((t) => p.add(t))));
    (c.authed || new Set()).forEach((k) => authed.add(k));
  });
  return { p, authed };
}

(async () => {
  const r = { prueba: 'reparto', build: path.basename(buildDir), sin: SIN };
  const D = path.join(__dirname, '.deps/node_modules/@noble');
  const { sha256 } = await import(path.join(D, 'hashes/sha2.js'));
  const { bytesToHex } = await import(path.join(D, 'hashes/utils.js'));
  const enc = (s) => new TextEncoder().encode(s);
  const rep = (tag, u) => u.map((url) => ({ url, h: bytesToHex(sha256(enc('nexo-rep1|' + tag + '|' + url))) })).sort((a, b) => a.h < b.h ? 1 : a.h > b.h ? -1 : (a.url < b.url ? -1 : 1)).slice(0, 2).map((x) => x.url);
  // R0: el vector común
  const vec = JSON.parse(fs.readFileSync(path.join(__dirname, '../vectores/reparto.json'), 'utf8'));
  r.R0_vector = bytesToHex(sha256(enc('nexo-rep1|' + vec.u.join(',')))).slice(0, 8) === vec.huella && vec.reparto.every((x) => JSON.stringify(rep(x[0], vec.u)) === JSON.stringify(x[1]));
  // 07-12: y escuchaEn (la usa también el nativo con la app cerrada: RelayPolicy.escuchaEn, NetBg.pubsFor)
  const { escuchaEn } = await import(require('url').pathToFileURL(path.join(buildDir, 'src/core/ruta/reparto.js')).href);
  r.R0_escucha = (vec.escuchaEn || []).length >= 6 && vec.escuchaEn.every((x) => escuchaEn(x[0], vec.u, x[1], x[2], x[3]) === x[4]);
  if (!r.R0_escucha) r.R0_vector = false;
  // 09-12 (a0, diag. S24 c283 3251 05:06: S23 y Katy en círculo, sin ✓): quien manda publicaba SOLO en el par de la etiqueta; con el par
  // caído o en pausa desde MI red el texto no salía, aunque el contacto leyera también una reserva fuera de la lista común (ahí escucha todo).
  //  R0d  vector común destinosReparto (el mismo que RelayPolicyRepartoTest);
  //  R0p  la cadena real de net_publish (destinosReparto → destinos): par en pausa desde mi lado + su reserva abierta → sale por la reserva
  //       (roja antes: «en_pausa», nada sale); con el par libre sale por el par y la reserva, nunca por un común fuera del par.
  const { destinosReparto, repartoDe } = await import(require('url').pathToFileURL(path.join(buildDir, 'src/core/ruta/reparto.js')).href);
  const { destinos } = await import(require('url').pathToFileURL(path.join(buildDir, 'src/core/ruta/politica_reles.js')).href);
  r.R0_destinos = (vec.destinos || []).length >= 5 && vec.destinos.every((x) => JSON.stringify(destinosReparto(x[0], vec.u, x[1])) === JSON.stringify(x[2]));
  {
    const tag = 'a'.repeat(64), par = repartoDe(tag, vec.u), RES = 'wss://reserva.relay', now = Date.now();
    const lee = destinosReparto(tag, vec.u, vec.u.concat([RES]));
    const vista = (pausa) => vec.u.concat([RES]).map((url) => ({ url, abierto: true, hasta: pausa && par.indexOf(url) >= 0 ? now + 600000 : 0 }));
    const caido = destinos(vista(true), lee, now, false), sano = destinos(vista(false), lee, now, false);
    r.R0p_par_en_pausa = caido.publicar; r.R0p_par_libre = sano.publicar;
    r.R0_par_en_pausa = JSON.stringify(caido.publicar) === JSON.stringify([RES]) &&
      sano.publicar.length === 3 && par.every((u) => sano.publicar.indexOf(u) >= 0) && sano.publicar.indexOf(RES) >= 0;
  }
  if (!r.R0_destinos || !r.R0_par_en_pausa) r.R0_vector = false;

  const relays = [new NostrRelay(), new NostrRelay(), new NostrRelay(), new NostrRelay({ authRequired: true })];
  RELAYS = [];
  for (const x of relays) RELAYS.push(await x.start());
  const radio = new Radio();
  const A = { name: 'A', native: new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })) };
  const B = { name: 'B', native: new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' })) };
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  await boot(A); await boot(B);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('REPARTO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  radio.block(A.native, B.native);
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2500); await closeChat(A);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2500); await closeChat(B);
  const netA = A.win.bleInterface.net, netB = B.win.bleInterface.net;
  // R1: se confirman el reparto (tk) y B escucha cada etiqueta de A solo en su par
  r.R1_tk_s = await waitFor(() => !!(netB.state.peerTk && netB.state.peerTk[idA] && netA.state.peerTk && netA.state.peerTk[idB]), 30000);
  netA.tick(); netB.tick(); await sleep(2500);
  const tagsA = Array.from((netB.inTags || new Map()).entries()).filter((e) => e[1] === idA).map((e) => e[0]);
  const vistas = relays.map((x) => subsOf(x, 'B'));
  r.R1_etiquetas_de_A = tagsA.length;
  // F-152 (24-12): la de AYER no se pide otra vez en un relé que ya la oyó hace menos de 1 h (el que pide identificarse abre una conexión nueva al
  // confirmarse el reparto): según qué par tocara, salía en 1 relé y esta prueba caía a veces (rev/3b4c0da, rev/de06d87). La de hoy, siempre en los 2.
  const oida = (t, u) => { const x = Array.from(netB.relays.values()).find((q) => q.url === u), at = x && x.oido && x.oido.get(t); return !!(netB.tagAyer && netB.tagAyer.has(t) && at && Date.now() - at < 3600000); };
  r.R1_hoy = tagsA.filter((t) => !(netB.tagAyer && netB.tagAyer.has(t))).length;
  r.R1_relés_por_etiqueta = tagsA.map((t) => vistas.filter((v) => v.p.has(t)).length);
  r.R1_par_correcto = tagsA.every((t) => { const par = rep(t, RELAYS); return RELAYS.every((u, i) => vistas[i].p.has(t) === (par.indexOf(u) >= 0) || (par.indexOf(u) >= 0 && oida(t, u))); });
  r.R1_ninguno_con_todas = tagsA.length > 0 && vistas.every((v) => !tagsA.every((t) => v.p.has(t)));
  const v4 = vistas[3];
  r.R1_auth_solo_las_suyas = v4.authed.size > 0 && Array.from(v4.authed).every((k) => v4.p.has(k)) && tagsA.every((t) => v4.p.has(t) || !v4.authed.has(t));
  r.R1 = r.R1_tk_s !== null && r.R1_relés_por_etiqueta.length > 0 && r.R1_hoy >= 1 && tagsA.every((t, i) => r.R1_relés_por_etiqueta[i] === 2 || (netB.tagAyer && netB.tagAyer.has(t) && r.R1_relés_por_etiqueta[i] < 2)) && r.R1_par_correcto && r.R1_auth_solo_las_suyas;
  // R2: entrega en los dos sentidos
  const t2 = Date.now();
  await openChatWith(A, ['B', 'A']); for (let i = 0; i < 10; i++) { sendText(A, 'AB-' + i); await sleep(150); } await closeChat(A);
  await openChatWith(B, ['A', 'B']); for (let i = 0; i < 10; i++) { sendText(B, 'BA-' + i); await sleep(150); } await closeChat(B);
  r.R2_AB_s = await waitFor(async () => (await recibidos(B, idA, 'AB-')) >= 10, 60000);
  r.R2_BA_s = await waitFor(async () => (await recibidos(A, idB, 'BA-')) >= 10, 60000);
  r.R2_total_s = Math.round((Date.now() - t2) / 100) / 10;
  r.R2 = r.R2_AB_s !== null && r.R2_BA_s !== null;
  // R4: con todo asentado, dos repasos seguidos
  await netB.tick(); r.R4_al_principio = B.repartos; await netB.tick(); await netB.tick();
  r.R4_en_dos_repasos = B.repartos - r.R4_al_principio;
  r.R4 = r.R4_al_principio > 0 && r.R4_en_dos_repasos === 0;
  // R3: cae uno de los relés del par de la etiqueta de hoy de A→B
  const hoy = tagsA[0] && Array.from(netB.inTags.keys()).find((t) => netB.inTags.get(t) === idA); // la primera es la de hoy (día 0)
  const caido = hoy ? RELAYS.indexOf(rep(hoy, RELAYS)[0]) : -1;
  if (caido >= 0) await relays[caido].stop();
  await sleep(1500);
  await openChatWith(A, ['B', 'A']); for (let i = 0; i < 3; i++) { sendText(A, 'R3-' + i); await sleep(200); } await closeChat(A);
  r.R3_caido = caido >= 0 ? RELAYS[caido] : null;
  r.R3_llega_s = await waitFor(async () => (await recibidos(B, idA, 'R3-')) >= 3, 90000);
  r.R3 = r.R3_llega_s !== null;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.R0_vector && (SIN ? true : r.R1 && r.R4) && r.R2 && r.R3 && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('REPARTO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_reparto.txt'), logs.join('\n'));
  await Promise.all(relays.map((x, i) => (i === caido ? null : x.stop())));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('REPARTO ' + JSON.stringify({ prueba: 'reparto', resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_reparto.txt'), logs.join('\n')); process.exit(1); });
