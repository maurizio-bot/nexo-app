// F-73b (22-12): lo recibido con la app dormida o cerrada que en la app solo estaba en MEMORIA se daba por guardado, el nativo lo borraba, y si la
// app moría se perdía.
//  M (internet): el nativo guardó medio envío en trozos; la app lo recoge y muere; llega el resto con la app dormida → al abrirla (sin relés
//    ni A) está entero. Y mientras falta el resto, el nativo no borra su mitad.
//  H (Bluetooth, app cerrada): un mensaje retenido porque la clave de A cambió: tras cerrar y abrir la app dos veces, al aceptar la clave
//    aparece, una sola vez; tras aceptar no queda nada en el archivo de retenidos. J: otro retenido, clave RECHAZADA: se borra y no aparece.
//  K: 53 retenidos (en memoria caben 50): al aceptar aparecen todos. F: la 1.ª lectura del disco falla al arrancar. L: retenido y se borra el contacto:
//    no queda en el disco. F también (T-MEDIO, 25-12): A reacciona (acción oculta, sin nada que leer) antes de escribir, con la app de B cerrada: se
//    retienen las dos cosas y el aviso del chat cuenta UN mensaje. Pasaba solo a veces, con lo de fondo (sincronía, renovación) retenido de más.
//  N (F-125, diag. real 3740): con medio envío, dos textos ya guardados en la misma tanda: el nativo quita los textos y se queda SOLO con la mitad
//    (antes no quitaba nada en 24 h: se llenaba y, lleno, dejaba de recibir). Con el resto se completa; nada sale dos veces.
// Uso: node mediorecogido.js <dir_build> [M|N|H|J|K|F|L|S]  (sin caso: todos a la vez, un proceso cada uno)
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const CASO = process.argv[3];
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
function instrument(native, pl, who) {
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  if (who !== 'A') return;
  const oS = pl.saveToFile;
  pl.saveToFile = (a) => { const len = String((a && a.content) || '').length; return oS(a); };
}
// La app muere en un punto exacto: desde ahí nada de lo que pida al nativo se hace (ni guardar ni confirmar)
function mortal(native, pl) {
  const vida = native.vida = { muerta: false, alGuardar: native.moriraAlGuardar };
  Object.keys(pl).forEach((k) => {
    if (typeof pl[k] !== 'function') return;
    const f = pl[k];
    pl[k] = (...a) => {
      if (vida.muerta) return new Promise(() => {});
      if (k === 'saveToFile' && vida.alGuardar && vida.alGuardar(String((a[0] || {}).filename), String((a[0] || {}).content))) { vida.muerta = true; return new Promise(() => {}); }
      if (k === 'loadFromFile' && native.fallaLeer > 0 && (a[0] || {}).filename === 'nexo_retenidos.json') { native.fallaLeer--; return Promise.reject(new Error('disco ocupado')); }
      const r = f(...a);
      if (k === 'netBgDrain' && vida.alRecoger) vida.muerta = true; // ya se lo dieron; aún no guardó nada
      return r;
    };
  });
}
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin(); instrument(native, pl, name); mortal(native, pl);
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
function pickFile(p, name, b) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]'));
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
}
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
function setVisible(p, vis) {
  const d = p.win.document; p._vis = vis ? 'visible' : 'hidden';
  if (!p._visDef) { Object.defineProperty(d, 'visibilityState', { configurable: true, get: () => p._vis }); Object.defineProperty(d, 'hidden', { configurable: true, get: () => p._vis === 'hidden' }); p._visDef = true; }
  d.dispatchEvent(new p.win.Event('visibilitychange'));
}
function shutdown(p) { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} }
async function freshB(B) { const net = B.win.bleInterface.net; net._closeAll(); await sleep(300); net.relays.forEach((rl) => { rl.retryAt = 0; }); await net.tick(); return waitFor(() => net._openCount() === RELAYS.length, 20000); }

const TXT = (l) => l.filter((m) => !m._own).map((m) => String(m.content).trim());
if (CASO) caso(); else todos();
function caso() {
(async () => {
  const r = { prueba: 'mediorecogido', caso: CASO, build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) throw new Error('no empareja');
  const chat = async () => TXT(await B.win.vaultLoadMessages(idA));
  const estan = (ts) => async () => { const l = await chat(); return ts.every((t) => l.includes(t)); };
  const muere = () => { nB.vida.muerta = true; B.win.close(); nB.retained = new Map(); };
  const clona = () => { const f = new Map(); nB.files.forEach((v, k) => f.set(k, v)); return f; };
  const reabre = async () => { nB.load(); B = await boot('B', nB); };
  const mata = async () => { muere(); nB.destroyActivity(); await sleep(300); };
  await openChatWith(A, 'B'); sendText(A, 'hola B'); r.hola_s = await waitFor(estan(['hola B']), 30000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);

  if (CASO === 'M' || CASO === 'N' || CASO === 'P') {
  // M: por internet, en trozos. B lo recibe entero una vez solo para que A saque todos sus trozos; su disco vuelve a como estaba antes
  radio.block(nA, nB);
  [A, B].forEach((p) => { p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); p.win.bleInterface.net.tick(); });
  r.internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  sendText(A, 'antes'); r.antes_s = await waitFor(estan(['antes']), 30000);
  await sleep(3000);
  const disco = clona(), k1 = r1.events.length, k2 = r2.events.length;
  const largo = 'L' + Array.from({ length: 45000 }, (_, i) => 'abcdefghijklmnopqrstuvwxyz0123456789'[((i * 7919) ^ (i >> 3)) % 36]).join('');
  if (CASO === 'N') { sendText(A, 'suelto uno'); await sleep(300); sendText(A, 'suelto dos'); r.N_sueltos_s = await waitFor(estan(['suelto uno', 'suelto dos']), 30000); }
  if (CASO === 'P') { // el primer trozo (200 letras) sale en el mismo sobre que otro texto: lo que A junta espera a tener los dos
    const nt = A.win.bleInterface.net, vacia = nt._joinFlush.bind(nt), t0 = Date.now();
    nt._joinFlush = (nx) => { const g = nt._joinQ && nt._joinQ.get(nx); if (g && g.items.length < 2 && Date.now() - t0 < 15000) { clearTimeout(g.timer); g.timer = setTimeout(() => nt._joinFlush(nx), 100); return; } vacia(nx); };
    sendText(A, 'pegado');
  }
  sendText(A, largo);
  r.M_sale_s = await waitFor(estan([largo]), 60000);
  const vistos = new Set(), evs = [], aB = B.win.bleInterface.net;
  r1.events.slice(k1).concat(r2.events.slice(k2)).forEach((e) => { if (e && !vistos.has(e.id)) { vistos.add(e.id); evs.push(e); } });
  // los trozos de A, por lo que B abre de cada sobre
  const trozos = [], sueltos = [];
  // Un sobre puede traer varios paquetes juntos (o.pp): con carga, el primer trozo sale pegado a otro y contar solo o.p lo dejaba fuera
  for (const e of evs) {
    const o = await aB._open(idA, e.content).catch(() => null), ps = !o ? [] : Array.isArray(o.pp) ? o.pp.map((x) => x && x.p) : [o.p];
    const tr = ps.filter((p) => typeof p === 'string' && /"t":"[cf]"/.test(p)).map((p) => JSON.parse(p));
    if (ps.length > 1 && tr.length) r.juntos = (r.juntos || 0) + 1;
    if (tr.length) tr.forEach((t) => trozos.push({ i: t.i, n: t.n, ev: JSON.stringify(e) }));
    else if (ps.some((p) => /"type":"chat"/.test(p || ''))) sueltos.push(JSON.stringify(e));
  }
  trozos.sort((a, b) => a.i - b.i);
  r.M_trozos = new Set(trozos.map((t) => t.i)).size; r.M_total = trozos.length ? trozos[0].n : 0;
  shutdown(A); await r1.stop(); await r2.stop();
  await mata(); nB.files = disco;
  const mitad = Math.floor(r.M_total / 2);
  const evsDe = (f) => Array.from(new Set(trozos.filter(f).map((t) => t.ev))), prim = evsDe((t) => t.i < mitad);
  nB.netBgInbox = prim.slice(); nB._netBase = 0;
  if (CASO !== 'M') nB.netBgInbox = sueltos.concat(nB.netBgInbox);
  const deMitad = () => (nB.netBgInbox || []).length === prim.length && nB.netBgInbox.every((e) => !sueltos.includes(e));
  await reabre();
  if (CASO === 'N') {
    r.N_sueltos = sueltos.length;
    r.N_estan_s = await waitFor(estan(['suelto uno', 'suelto dos']), 20000);
    r.N_solo_la_mitad_s = await waitFor(deMitad, 25000);
    await mata(); await reabre(); await sleep(5000); // se le da otra vez la mitad: sigue ahí
    r.N_sigue_la_mitad = deMitad();
  } else await sleep(6000);
  r.M_mitad_en_nativo = (nB.netBgInbox || []).length > 0;
  await mata();
  nB.netBgInbox = (nB.netBgInbox || []).concat(evsDe((t) => t.i >= mitad).filter((e) => !prim.includes(e)));
  await reabre();
  r.M_esta_s = await waitFor(estan([largo]), 20000);
  r.M_vacio_s = await waitFor(() => (nB.netBgInbox || []).length === 0, 25000);
  { const l = await chat(); r.N_veces = (CASO === 'P' ? ['pegado', largo] : ['suelto uno', 'suelto dos', largo]).map((t) => l.filter((x) => x === t).length).join(); }

  }
  const otraClave = async () => { const cs = B.win.vaultLoadContacts(), c = cs.find((x) => String(x.nexoId).toLowerCase() === idA); const kp = await B.win.crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    c.publicKey = Buffer.from(await B.win.crypto.subtle.exportKey('spki', kp.publicKey)).toString('base64'); delete c.pendingKey; B.win.vaultSaveContacts(cs); await sleep(1500); };
  const enDisco = () => { const f = nB.files.get('nexo_retenidos.json'); return f === undefined || f === '{}'; };
  const enBuzon = (l) => new Set(l.map((x) => (/"msgId":"([^"]+)"/.exec(x.c) || [])[1]));
  const retiene = async (textos, antes, despues) => {
    await r1.stop(); await r2.stop(); // solo por Bluetooth
    radio.unblock(nA, nB);
    const enl = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'bluetooth', 90000);
    await otraClave();
    B.win.close(); nB.destroyActivity(); await sleep(1500);
    const n0 = (nB.bgInbox || []).length;
    const chats = () => (nB.bgInbox || []).slice(n0).filter((x) => /"type":"chat"/.test(x.c)), varios = textos.length > 2;
    if (antes) await antes(() => chats());
    // Con varios, los dos primeros ✓✓ de B se pierden y A los repite: en el buzón hay más paquetes que mensajes. Los dos últimos se escriben ya con
    // los repetidos dentro (F-116: pasaba solo con la máquina lenta, se contaban paquetes y el Bluetooth se cortaba con esos dos sin salir)
    let pierde = varios ? 2 : 0; const da = nB._sendDeliveredAck;
    nB._sendDeliveredAck = function (...a) { if (pierde > 0) { pierde--; return; } return da.apply(this, a); };
    for (const [i, t] of textos.entries()) {
      if (varios && i === textos.length - 2) r.K_repetidos_s = await waitFor(() => chats().length >= textos.length, 60000);
      sendText(A, t); await sleep(varios && i < textos.length - 2 ? 400 : 0);
    }
    // Los textos por su id: no paquetes (repetidos) ni lo que A manda de fondo (sincronía, renovación), que también llega y se retiene
    const suyos = async () => (await A.win.vaultLoadMessages(idB)).filter((m) => m._own && textos.includes(m.content)).map((m) => m.msgId);
    const buz = await waitFor(async () => { const ms = await suyos(), en = enBuzon(chats()); return ms.length === textos.length && ms.every((m) => en.has(m)); }, 60000 + textos.length * 1500);
    const mios = await suyos();
    if (despues) await despues(chats);
    radio.block(nA, nB);
    await reabre();
    const ret = await waitFor(() => { const d = Object.values(JSON.parse(nB.files.get('nexo_retenidos.json') || '{}')).map((e) => e.id); return d.length && (!textos.length || B.win.bleInterface.heldCount(idA) > 0) && mios.every((m) => d.includes(m)); }, 20000);
    await sleep(4000);
    return enl !== null && buz !== null && ret !== null && !enDisco();
  };
  // A reacciona a «hola A» con doble toque: una acción oculta, sin nada que leer
  const reacciona = async (chats) => {
    const n = enBuzon(chats()).size, m = (await A.win.vaultLoadMessages(idB)).find((x) => x.content === 'hola A');
    const el = m && A.win.document.querySelector('[data-msg-id="' + m.msgId + '"]');
    const toca = () => ['pointerdown', 'pointerup'].forEach((t) => el.dispatchEvent(new A.win.MouseEvent(t, { bubbles: true, clientX: 120, clientY: 300 })));
    // Los dos toques seguidos, sin espera: con la máquina cargada, una espera de 60 ms pasaba de los 320 ms de un doble toque y no había reacción
    if (el) { toca(); toca(); }
    r.reaccion_puesta = (await waitFor(async () => ((await A.win.vaultLoadMessages(idB)).find((x) => m && x.msgId === m.msgId) || {}).reactions, 5000)) !== null;
    r.reaccion_s = await waitFor(() => enBuzon(chats()).size > n, 15000);
  };
  // H: retenido por cambio de clave
  if (CASO === 'H') {
  r.H_retenido = await retiene(['retenida']);
  for (let i = 0; i < 2; i++) { await mata(); await reabre(); await sleep(5000); }
  r.H_sigue_retenido = B.win.bleInterface.heldCount(idA);
  r.H_no_se_ve = !(await chat()).includes('retenida');
  r.H_buzon_vacio_s = await waitFor(() => (nB.bgInbox || []).length === 0, 10000);
  r.H_acepta = B.win.bleInterface.acceptContactKey(idA) === true;
  r.H_esta_s = await waitFor(estan(['retenida']), 15000);
  r.H_limpio_s = await waitFor(enDisco, 15000);
  await mata(); await reabre(); await sleep(4000);
  r.H_veces = (await chat()).filter((t) => t === 'retenida').length;
  }
  if (CASO === 'J') {
  r.J_retenido = await retiene(['rechazada']);
  await mata(); await reabre(); await sleep(4000);
  r.J_rechaza = B.win.bleInterface.rejectContactKey(idA) === true;
  r.J_limpio_s = await waitFor(enDisco, 15000);
  await mata(); await reabre(); await sleep(4000);
  r.J_no_se_ve = !(await chat()).includes('rechazada') && B.win.bleInterface.heldCount(idA) === 0;
  }
  if (CASO === 'K') {
  const ks = Array.from({ length: 53 }, (_, i) => 'retenida ' + i);
  r.K_retenidos = await retiene(ks, null, reacciona); // la reacción, la última: no le quita el sitio a un mensaje
  r.K_cuenta = B.win.bleInterface.heldCount(idA);
  r.K_en_A = (await A.win.vaultLoadMessages(idB)).filter((m) => m._own && /^retenida/.test(m.content || '') && !/delivered|read/.test(m.status)).map((m) => m.content + ':' + m.status);
  r.K_buzon_vacio_s = await waitFor(() => (nB.bgInbox || []).length === 0, 30000);
  r.K_acepta = B.win.bleInterface.acceptContactKey(idA) === true;
  r.K_estan_s = await waitFor(estan(ks), 20000);
  { const l = await chat(); r.K_faltan = ks.filter((t) => !l.includes(t)); }
  r.K_limpio_s = await waitFor(enDisco, 15000);
  }
  if (CASO === 'F') {
  r.F_retenido = await retiene(['tras fallo'], reacciona);
  r.F_en_vivo = B.win.bleInterface.heldCount(idA); // antes de reiniciar
  await mata(); nB.fallaLeer = 1; await reabre();
  r.F_vuelve_s = await waitFor(() => B.win.bleInterface.heldCount(idA) === 1, 20000);
  r.F_en_disco = Object.keys(JSON.parse(nB.files.get('nexo_retenidos.json') || '{}')).length; // las dos cosas
  await openChatWith(B, 'A');
  const avisa = () => (/(\d+) mensajes? retenidos?/.exec((B.win.document.querySelector('.e2e-text') || {}).textContent || '') || [])[1] || null;
  r.F_aviso_s = await waitFor(avisa, 15000); r.F_aviso = avisa();
  r.F_acepta = B.win.bleInterface.acceptContactKey(idA) === true;
  r.F_esta_s = await waitFor(estan(['tras fallo']), 15000);
  r.F_reaccion_puesta_s = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola A' && m.reactions && m.reactions[idA]), 15000);
  }
  // R: A no recibió el ✓✓ de «hola B» y lo repite cuando B ya ve su clave cambiada: B ya lo tiene en el chat, así que no es un mensaje retenido más
  if (CASO === 'R') {
  const rep = async (chats) => { const m = (await A.win.vaultLoadMessages(idB)).find((x) => x._own && x.content === 'hola B');
    // cuando ya no lo tiene en marcha: así lo cifra otra vez (el mismo sobre repetido B ni lo abre)
    r.R_libre_s = await waitFor(() => !A.win.bleInterface.ackSystem.pendingAcks.has(m.msgId), 60000);
    A.win.bleInterface.sendChatMessage(idB, 'hola B', m.msgId, m.seq).catch(() => {}); r.R_repite_s = await waitFor(() => enBuzon(chats()).has(m.msgId), 20000); r._id = m.msgId; };
  r.R_retenido = await retiene(['de verdad'], rep);
  r.R_en_disco = Object.values(JSON.parse(nB.files.get('nexo_retenidos.json') || '{}')).some((e) => e.id === r._id);
  r.R_en_vivo = B.win.bleInterface.heldCount(idA);
  await mata(); await reabre(); await sleep(5000);
  r.R_al_volver = B.win.bleInterface.heldCount(idA);
  r.R_acepta = B.win.bleInterface.acceptContactKey(idA) === true;
  r.R_esta_s = await waitFor(estan(['de verdad']), 15000); r.R_limpio_s = await waitFor(enDisco, 15000);
  { const l = await chat(); r.R_veces = ['hola B', 'de verdad'].map((t) => l.filter((x) => x === t).length).join(); }
  }
  if (CASO === 'S') { // solo una acción oculta: ni cuenta ni sale «Mensaje retenido» en la lista de chats
  r.S_retenido = await retiene([], reacciona);
  r.S_cuenta = B.win.bleInterface.heldCount(idA);
  r.S_lista = Array.from(B.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).map((x) => x.textContent).join('|');
  }
  if (CASO === 'L') {
  r.L_retenido = await retiene(['de un borrado']);
  B.win.bleInterface.removeContact(idA, 'prueba');
  r.L_limpio_s = await waitFor(enDisco, 15000);
  }
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const ok = Object.keys(r).filter((k) => /_s$/.test(k)).every((k) => r[k] !== null) && r.reaccion_puesta !== false && ({
    M: () => r.M_total > 1 && r.M_trozos === r.M_total && r.M_mitad_en_nativo && 'M_esta_s' in r,
    P: () => r.juntos > 0 && r.M_trozos === r.M_total && r.M_mitad_en_nativo && r.N_veces === '1,1',
    N: () => r.M_total > 1 && r.M_trozos === r.M_total && r.N_sueltos >= 2 && r.N_sigue_la_mitad && r.N_veces === '1,1,1' && 'M_esta_s' in r,
    H: () => r.H_retenido && r.H_sigue_retenido === 1 && r.H_no_se_ve && r.H_acepta && r.H_veces === 1,
    K: () => r.K_cuenta === 50 && r.K_repetidos_s !== null && r.K_retenidos && r.K_acepta && r.K_faltan.length === 0,
    F: () => r.F_retenido && r.F_en_vivo === 1 && r.F_en_disco >= 2 && r.F_aviso === '1' && r.F_acepta,
    R: () => r.R_retenido && r.R_en_disco && r.R_en_vivo === 1 && r.R_al_volver === 1 && r.R_acepta && r.R_veces === '1,1',
    L: () => r.L_retenido,
    S: () => r.S_retenido && r.S_cuenta === 0 && r.S_lista.length > 0 && !/retenido/i.test(r.S_lista),
    J: () => r.J_retenido && r.J_rechaza && r.J_no_se_ve,
  })[CASO]() && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('MEDIORECOGIDO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_mediorecogido_' + CASO + '.txt'), logs.concat('RES ' + JSON.stringify(r)).join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('MEDIORECOGIDO ' + JSON.stringify({ prueba: 'mediorecogido', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_mediorecogido_' + CASO + '.txt'), logs.join('\n')); process.exit(1); });
}
function todos() {
  const { spawn } = require('child_process');
  const tanda = (cs) => Promise.all(cs.map((c) => new Promise((res) => {
    let sal = ''; const p = spawn(process.execPath, [__filename, buildDir, c], { stdio: ['ignore', 'pipe', 'inherit'] });
    p.stdout.on('data', (d) => { sal += d; });
    p.on('close', (code) => { const l = sal.split('\n').find((x) => x.startsWith('MEDIORECOGIDO ')); let o = null; try { o = JSON.parse(l.slice(14)); } catch (e) {} res(Object.assign({ caso: c, error: o ? undefined : 'sin resultado' }, o, { ok: code === 0 })); });
  })));
  // de cinco en cinco: diez parejas de teléfonos a la vez cargaban la máquina hasta falsear los tiempos
  tanda(['K', 'M', 'P', 'H', 'L']).then((a) => tanda(['N', 'R', 'J', 'F', 'S']).then((b) => a.concat(b))).then((casos) => {
    const ok = casos.every((c) => c.ok);
    console.log('MEDIORECOGIDO ' + JSON.stringify({ prueba: 'mediorecogido', build: path.basename(buildDir), casos, resultado: ok ? 'OK' : 'FALLO' }));
    process.exit(ok ? 0 : 1);
  });
}
