// F-79 (dueño, diagnósticos de la 3693, 22-12): contacto nuevo o vuelto a agregar que se queda sin clave. Causa: la solicitud POR INTERNET
// de una cuenta vieja (su Nexbeat ID, al azar, no sale de su clave) no se puede comprobar y el otro la descarta (regla S8: correcta, no se
// toca). Quien agregaba veía «Solicitud enviada» y esperaba para siempre. Ahora se le dice que se acerque y, al abrir los dos «Agregar» de
// cerca, la solicitud sale sola por ese camino, que sí llega a la bandeja. A = cuenta vieja; B y C = cuentas nuevas; por la pantalla real.
//  V1 A (vieja) agrega a B por su ID: la nota dice que puede no llegarle y que se acerque; a B no le llega (la regla sigue en pie);
//  V2 A y B se acercan y abren «Agregar»: la solicitud entra SOLA en la bandeja de B, B la acepta y los dos quedan con la clave del otro;
//  V3 el enlace de C traía OTRA clave que la del teléfono que dice ser C: de cerca no se le manda nada y no queda agregado;
//  V4 el chat de A con un contacto sin clave dice que hay que acercarse; control: en una cuenta nueva (C) nota y chat son los de siempre.
//  V5 (lectura en frío) un teléfono cercano que dice ser la persona agregada, con OTRA clave, y contesta «sí» por internet sin firma
//     válida: no queda agregado (la solicitud que pasa sola a «de cerca» no se fía de una clave que no da ese ID).
// Uso: node cuentavieja.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onNotificationOpened'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, nearAutoAccept: false };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native, relays) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = relays; win.NEXO_FORCE_LANG = 'es'; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, bi: win.bleInterface };
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(100); } return null; }
const contacto = (p, id) => p.bi.getBLEContacts().find((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === id) || null;
const enBandeja = (p, id) => p.bi.pendingRequests().find((x) => x.id === id) || null;
// «Agregar» como el usuario: escribe y toca el botón; devuelve la nota que queda a la vista
async function agregar(p, texto) {
  const d = p.win.document, note = d.getElementById('ble-addid-note');
  d.getElementById('ble-addid-input').value = texto; note.textContent = '';
  d.getElementById('ble-addid-btn').click();
  await waitFor(() => d.querySelector('#nx-id-sale .nx-bg-manda'), 15000); // F-222: antes de mandar nada se ve quién es (o que aún no contesta)
  const m = d.querySelector('#nx-id-sale .nx-bg-manda'); if (m) m.click();
  await waitFor(() => note.textContent && !/Enviando|Buscando/.test(note.textContent), 15000);
  return note.textContent;
}
// lo que la nota pide: los dos se acercan y abren «Agregar»
function seAcercan(radio, p, q) { radio.unblock(p.native, q.native); [p, q].forEach((x) => { if (!x.win.document.getElementById('ble-panel').classList.contains('active')) x.bi.togglePanel(); }); }
async function avisoChat(p, id) {
  try { await p.bi.openChat(id); } catch (e) {}
  await waitFor(() => (p.win.document.querySelector('#e2e-banner .e2e-text') || {}).textContent, 6000);
  await sleep(600); // (la cuenta vieja se mira una vez, en segundo plano, y el aviso se repinta)
  return (p.win.document.querySelector('#e2e-banner .e2e-text') || {}).textContent || '';
}

(async () => {
  const r = { prueba: 'cuentavieja', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), RELAYS = [await r1.start()];
  const radio = new Radio();
  const VIEJO = 'NX7K3M9Q2W';
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' })), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', Object.assign({}, base, { wifi: 'bar' }));
  nA.files.set('nexo_advertising_id.json', JSON.stringify({ nexoId: VIEJO, createdAt: Date.now() - 86400000 * 60 }));
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  radio.block(nA, nB); radio.block(nA, nC); radio.block(nB, nC); // lejos: solo por internet
  const A = await boot('A', nA, RELAYS), B = await boot('B', nB, RELAYS), C = await boot('C', nC, RELAYS);
  const idA = A.bi.localNexoId.toLowerCase(), idB = B.bi.localNexoId.toLowerCase(), idC = C.bi.localNexoId.toLowerCase();
  r.A_es_vieja = idA === VIEJO.toLowerCase();
  r.en_internet = await waitFor(() => [A, B, C].every((p) => p.bi.net.online()), 20000) !== null;

  // V1
  r.V1_nota = await agregar(A, idB.toUpperCase());
  r.V1_dice_acercate = /ac[eé]rca/i.test(r.V1_nota) && !/^No se pudo/.test(r.V1_nota);
  r.V1_descartada = await waitFor(() => logs.some((l) => /\[B\] warn: \[REQ\]/.test(l) && l.indexOf(idA) >= 0 && /descartada/.test(l)), 15000) !== null;
  r.V1_regla_en_pie = !enBandeja(B, idA);
  r.V1_ok = r.V1_dice_acercate && r.V1_descartada && r.V1_regla_en_pie;

  // V4 (control en cuenta nueva y aviso del chat): antes de acercarse
  r.V4_nota_nueva = await agregar(C, idB.toUpperCase());
  r.V4_nueva_llega = await waitFor(() => enBandeja(B, idC), 15000) !== null;
  const SIN = 'NX1A2B3C4D';
  [A, C].forEach((p) => p.bi.addSharedContacts([{ nexoId: SIN, name: 'Lejos' }], null, { quiet: true }));
  r.V4_chat_vieja = await avisoChat(A, SIN.toLowerCase());
  r.V4_chat_nueva = await avisoChat(C, SIN.toLowerCase());
  r.V4_ok = /^Solicitud enviada a (?!NX)/.test(r.V4_nota_nueva) && !/ac[eé]rca/i.test(r.V4_nota_nueva) && r.V4_nueva_llega && /ac[eé]rca/i.test(r.V4_chat_vieja) && !!r.V4_chat_nueva && !/ac[eé]rca/i.test(r.V4_chat_nueva);

  // V3: A entra con un enlace «de C» que lleva la clave de OTRO y luego ve de cerca a C
  const kO = await require('crypto').webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const pkO = Buffer.from(await require('crypto').webcrypto.subtle.exportKey('raw', kO.publicKey)).toString('base64');
  const inv = A.win.__nexoInvite, x = inv.pkDigits(pkO) + '.' + '7'.repeat(39);
  r.V3_x_vale = !!inv.extra(x);
  A.bi._invX = { id: idC.toUpperCase(), code: 'ABCDEFGH', x };
  await agregar(A, idC.toUpperCase() + '-ABCDEFGH');
  r.V3_con_clave = (A.bi._reqStore('nexo_req_out').find((o) => o.id === idC) || {}).k === inv.extra(x).pk;
  seAcercan(radio, A, C);
  r.V3_se_vieron = await waitFor(() => A.bi._kxPeers && A.bi._kxPeers.get(idC) && A.bi._kxPeers.get(idC).pk, 40000);
  await sleep(4000);
  r.V3_ok = r.V3_x_vale && r.V3_con_clave && r.V3_se_vieron !== null && !enBandeja(C, idA) && !contacto(A, idC);
  radio.block(nA, nC);

  // V5: A agrega a D (lejos); X, cerca, dice ser D con su propia clave y manda un «sí» por internet
  const { NetLink } = await importSrc('net/net_link.js');
  if (!global.window) global.window = { crypto: globalThis.crypto };
  const e2e = await importSrc('vault/e2e_crypto.js'); await e2e.initE2E();
  const { nexoIdFromPk } = await importSrc('ui/ble_helpers.js');
  const pkX = e2e.e2eMyPublicKey(), idD = String(await nexoIdFromPk(pkO)).toLowerCase();
  await agregar(A, idD.toUpperCase());
  A.bi._prePayload({ deviceId: 'EE:EE:EE:EE:EE:09', content: JSON.stringify({ v: 1, type: 'kx', j: 1, rp: 1, from: idD, pk: pkX, nm: 'Falso' }) });
  r.V5_dicho = await waitFor(() => (A.bi._kxPeers.get(idD) || {}).pk === pkX, 5000) !== null;
  await sleep(1500);
  const falso = new NetLink({ localNexoId: idD }); falso.online = () => true;
  let evX = null; falso._publish = (e) => { evX = e; return Promise.resolve(); };
  await falso.sendRequest(idA, 'acc', 'Falso', { sealTo: (C.bi._kxPeers.get(idA) || {}).pk }); // (la clave de A la dice A de cerca: C ya la oyó en V3)
  nA.netBgInbox = [JSON.stringify(evX)];
  await A.bi.net._drainBg();
  await sleep(2500);
  r.V5_descartada = logs.some((l) => /\[A\] warn: \[REQ\]/.test(l) && l.indexOf(idD) >= 0 && /descartada/.test(l));
  r.V5_ok = r.V5_dicho && r.V5_descartada && !contacto(A, idD);

  // V2: A y B se acercan
  A.bi.togglePanel(); // (lo cierra y lo vuelve a abrir ya con B)
  seAcercan(radio, A, B);
  r.V2_en_bandeja_s = await waitFor(() => enBandeja(B, idA), 60000);
  if (r.V2_en_bandeja_s !== null) await B.bi.acceptRequest(idA);
  r.V2_con_clave_s = await waitFor(() => (contacto(A, idB) || {}).publicKey && (contacto(B, idA) || {}).publicKey, 40000);
  r.V2_ok = r.V2_en_bandeja_s !== null && r.V2_con_clave_s !== null;

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const ok = r.A_es_vieja && r.en_internet && r.V1_ok && r.V2_ok && r.V3_ok && r.V4_ok && r.V5_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('CUENTAVIEJA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_cuentavieja.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('CUENTAVIEJA ' + JSON.stringify({ prueba: 'cuentavieja', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_cuentavieja.txt'), logs.join('\n')); process.exit(1); });
