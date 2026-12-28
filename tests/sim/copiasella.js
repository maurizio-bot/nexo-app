// F-159 (dueño 25-12, aprobado: textos, 4 copias, 30 min, 200 ajenos): dejar un texto cerrado a quien se cruza, para que lo lleve al destinatario.
// Con la app de verdad, sin internet: A y B son contactos; C (contacto de D, que no está) no conoce a ninguno. A y B nunca se ven mientras tanto.
//  P1 A escribe a B, que no está; se cruza con C y le deja la copia; C, ya lejos de A, se cruza con B y B lo recibe, una vez
//  P2 en C (disco y registro) no queda ni el texto ni el NEXO ID de A o de B · P3 C lo borra al entregarlo
//  P4 A y B se vuelven a ver: ✓✓ y sigue habiendo uno · P5 una foto no deja copia
//  Con C de verdad y mensajes hechos a mano: S1 lo no pedido no entra · S2 «listo» sin la prueba no borra · S3 «es mía» sin el código no se da
//  S4 caduca a los 30 min · S5 con 200 ajenas no entra otra del mismo enlace, y la cola del puente y lo propio siguen · S6 nadie reparte más de 4
//  S7 batería baja: no recoge
//  Lectura en frío (28-12): P7 tampoco AL ENTREGAR le llega a C el NEXO ID de A ni el de B (el ✓✓ salía por él) · P8 A, avisado de que ya llegó, no
//  vuelve a dejar otras 4 · S8 lleno de ajenas, lo propio se ofrece primero · S9 a quien no la recoge no se le llama sin parar
// Uso: node copiasella.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true, noLan: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = []; const guardaT = setInterval(() => { try { fs.writeFileSync(path.join(__dirname, 'last_logs_copiasella.txt'), logs.join('\n')); } catch (e) {} }, 5000); guardaT.unref();
async function boot(name, native) {
  native.listeners = new Map(); const vc = new VirtualConsole(), p = { name, native, salto: 0 };
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { const D = win.Date, n0 = D.now; D.now = () => n0.call(D) + p.salto; win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = p.win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800); return p;
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) { let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); } click(p.win, row); await sleep(600); return !!row; }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { const t0 = Date.now(); for (let i = 0; i < s * 5; i++) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; };

(async () => {
  const r = { prueba: 'copiasella' }, mal = [], ok = (k, v, i) => { r[k] = !!v; if (!v) mal.push(k + (i !== undefined ? ' ' + JSON.stringify(i).slice(0, 200) : '')); };
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', opts), nD = new NativePhone('D', 'DD:DD:DD:DD:DD:04', opts);
  [nA, nB, nC, nD].forEach((n) => { radio.add(n); n.load(); }); [[nA, nC], [nB, nC], [nA, nD], [nB, nD]].forEach((x) => radio.block(x[0], x[1]));
  const [A, B, C, D] = await Promise.all([boot('A', nA), boot('B', nB), boot('C', nC), boot('D', nD)]), id = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = id(A), idB = id(B), rel = (p) => p.win.bleInterface.relay;
  const agrega = async (X, Y) => {
    X.win.bleInterface.togglePanel(); let add = null;
    for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = X.win.document.querySelector('#ble-new-device > div button'); if (!add && !X.win.bleInterface.isScanning) click(X.win, X.win.document.getElementById('ble-scan-btn')); }
    click(X.win, add); await sleep(2000); if (X.win.document.getElementById('ble-panel').classList.contains('active')) X.win.bleInterface.togglePanel();
    await Promise.resolve(Y.win.bleInterface.acceptRequest(id(X))).catch(() => {}); await sleep(500);
  };
  await Promise.all([agrega(A, B), agrega(C, D)]);
  await openChatWith(A, 'B'); sendText(A, 'hola');
  const deA = async (t) => (await A.win.vaultLoadMessages(idB)).find((m) => m.content === t) || {}, enB = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => m.content === t).length;
  r.contactos_s = await wait(async () => /delivered|read/.test((await deA('hola')).status), 40);
  // «Agregar» se cierra solo a los minutos: aquí ya, para que nadie diga quién es
  [A, B, C, D].forEach((p) => { p.win.bleInterface.setVisible(false); });
  // lo que las copias mandan por radio, por teléfono: [paquetes, bytes]
  const cuenta = [A, B, C].map((p) => { const c = [0, 0], b = p.win.bleInterface, s0 = b._sendMessageNative.bind(b); b._sendMessageNative = (d, t, ...x) => { if (typeof t === 'string' && t.includes('"cp":"')) { c[0]++; c[1] += t.length; } return s0(d, t, ...x); }; return c; });
  const oyeC = [], emC = nC.emit; nC.emit = function (ev, d) { if (ev === 'onPayloadReceived') oyeC.push(JSON.stringify(d).toLowerCase()); return emC.apply(this, arguments); };
  radio.block(nA, nB); radio.block(nC, nD); await sleep(3000); oyeC.length = 0; r.anuncian = [nA, nB, nC].map((n) => String(n.advertisingId).slice(0, 2));
  const T = 'nos vemos en la puerta norte';
  sendText(A, T); await sleep(1500);
  A.win.NEXO_sendAttachment('image', Buffer.alloc(3000, 7).toString('base64'), { format: 'jpg', mime: 'image/jpeg' }, { contactId: idB });
  await sleep(1500); radio.unblock(nA, nC);
  const lleva = () => (rel(C)._cpE ? Array.from(rel(C)._cpE.l.values()) : []);
  r.recoge_s = await wait(() => lleva().length > 0, 75); await sleep(4000);
  if (r.recoge_s === null) logs.push('=== ' + JSON.stringify({ st: (await A.win.vaultLoadMessages(idB)).map((m) => [m.status, m.hidden, m.attachmentType, m.timestamp, m.msgId]), perdidos: [...(A.win.bleInterface._lostPeers || [])], bandeja: [...(A.win.bleInterface._outboxNx || [])], cp: rel(A)._cpE && [...rel(A)._cpE.l.keys()], ss: !!A.win.bleInterface._sealKeyFor(idB), hop: rel(A).nextHop && rel(A).nextHop(idB), listos: [...A.win.bleInterface._deviceStates].map((x) => [x[0], x[1].state]) }));
  ok('P1a_C_recoge_la_copia', r.recoge_s !== null); ok('P5_la_foto_no', lleva().length === 1, lleva().length);
  const todoC = () => JSON.stringify([...nC.files.entries()]) + JSON.stringify(Object.assign({}, C.win.localStorage)) + logs.filter((l) => l.includes('[C]')).join(), copia = JSON.stringify(lleva()) + (nC.files.get('nexo_relay_copias.json') || '');
  // (ni en la copia, ni en su disco, ni en su registro)
  ok('P2_C_no_sabe_de_quien_ni_que', lleva().length > 0 && !copia.toLowerCase().includes(idA) && !todoC().toLowerCase().includes(idA) && !copia.includes('mid') && !todoC().toLowerCase().includes(idB) && !todoC().includes(T), logs.filter((l) => l.includes('[C]') && (l.toLowerCase().includes(idA) || l.toLowerCase().includes(idB))).slice(0, 2));
  radio.block(nA, nC); await sleep(2000);
  ok('P1b_B_aun_no_lo_tiene', (await enB(T)) === 0); radio.unblock(nB, nC); await sleep(12000); rel(C)._lastScanAt = 0; // su escaneo toca en el próximo repaso, sin esperar los 2 min
  r.llega_s = await wait(async () => (await enB(T)) > 0, 100); ok('P1c_B_lo_recibe', r.llega_s !== null);
  if (r.llega_s === null) logs.push('=== ' + JSON.stringify({ copia: lleva().map((c) => [c.d, c.de, c.n, c.ex - Date.now()]), ve: [...rel(C).anon.values()].map((x) => [x.tok, x.deviceId, Date.now() - x.ts]), B: nB.advertisingId, suyos: await rel(B)._cpMios(), paso: [...rel(C).transient.keys()], falla: [...(rel(C)._passFail || [])], listos: [...C.win.bleInterface._deviceStates].map((x) => [x[0], x[1].state]), ofreci: [...rel(C)._cp().ofreci.keys()], dicho: [...rel(C)._cp().dicho.keys()] }));
  r.borra_s = await wait(() => lleva().length === 0, 15); ok('P3_C_la_borra', r.llega_s !== null && r.borra_s !== null);
  await sleep(15000); const deB = oyeC.filter((x) => x.includes('"bb:bb')), chiva = deB.filter((x) => x.includes(idA) || x.includes(idB)); ok('P7_al_entregar_C_no_se_entera', chiva.length === 0 && deB.length > 0, // (A sí le dice a quién busca, con su 'rq' de siempre)
    chiva.map((x) => (x.includes(idA) ? 'A ' : '') + (x.includes(idB) ? 'B ' : '') + x.slice(0, 140)).slice(0, 2));
  ok('P7b_B_no_toma_a_C_por_A', ![...B.win.bleInterface._macToNexoId.entries()].some((x) => x[1] === idA && x[0].startsWith('cc')) && !rel(B).nextHop(idA));
  radio.block(nB, nC); await sleep(1000); radio.unblock(nA, nC); rel(A)._cp().cruce.clear(); rel(A)._lastScanAt = 0;
  r.avisada_s = await wait(() => rel(A)._cp().n.entregadas > 0, 100); await sleep(34000); ok('P8_no_deja_otras', r.avisada_s !== null && rel(A)._cp().n.dadas === 1 && lleva().length === 0, [r.avisada_s, rel(A)._cp().n, lleva().length]);
  radio.block(nA, nC); await sleep(1000); radio.unblock(nA, nB);
  r.visto_s = await wait(async () => /delivered|read/.test((await deA(T)).status), 60); await sleep(3000);
  ok('P4_visto_y_una_sola_vez', r.visto_s !== null && (await enB(T)) === 1, [r.visto_s, await enB(T)]);
  r.radio = JSON.parse(JSON.stringify(cuenta)); r.escaneos_del_puente = ['A', 'B', 'C'].map((k) => logs.filter((l) => l.includes('[' + k + '] ') && l.includes('Auto-scan pedido (puente)')).length); r.dejadas = rel(A)._cpE && rel(A)._cpE.n.dadas; ok('P6_una_sola_copia_en_C', r.dejadas === 1, r.dejadas);
  // ── a mano, contra C ──
  const R = rel(C);
  if (typeof R._cp === 'function') {
    const e = R._cp(), sale = [], bi = C.win.bleInterface, hx = (n) => Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
    R._isReady = () => true; bi._sendMessageNative = (d, s) => { sale.push([d, JSON.parse(s)]); return Promise.resolve(); }; R.copiasMira = () => {}; R.pasoMarca = () => null; e.l.clear();
    const X = 'EE:EE:EE:EE:EE:01', Y = 'EE:EE:EE:EE:EE:02', manda = async (p, d) => { R.intercept(Object.assign({ v: 1, type: 'rp' }, p), '', d || X); await sleep(60); };
    const cop = (i, o) => Object.assign({ cp: 'copia', id: i, n: 2, m: 30, d: ['Rabcdefghi'], h: hx(64), x: { c: 'QUJD', i: 'sx' + hx(18), sh: '' } }, o);
    const ofrece = (ids, d) => manda({ cp: 'tengo', l: ids.map((i) => [i, hx(12), 1]) }, d);
    let i1 = hx(16); await manda(cop(i1)); ok('S1_lo_no_pedido_no_entra', e.l.size === 0);
    await ofrece([i1]); const pidio = sale.some((s) => s[1].cp === 'dame' && s[1].l.includes(i1)); await manda(cop(i1, { n: 99, m: 9999 }));
    ok('S1b_lo_pedido_si', pidio && e.l.has(i1)); const c1 = e.l.get(i1) || {}; ok('S6_como_mucho_2_para_repartir', c1.n === 2, c1.n); ok('S4a_30_min_como_mucho', c1.ex <= Date.now() + 30 * 60000 + 50);
    await manda({ cp: 'listo', id: i1, p: hx(64) }); ok('S2_listo_falso_no_borra', e.l.has(i1));
    sale.length = 0; e.ofreci.set(X.replace(/:/g, '').toLowerCase() + '|' + i1, { at: Date.now() }); await manda({ cp: 'mio', l: [[i1, 'Rzzzzzzzzz']] }); ok('S3_sin_el_codigo_no', !sale.some((s) => s[1].cp === 'copia'));
    await manda({ cp: 'mio', l: [[i1, 'Rabcdefghi']] }); ok('S3b_con_el_codigo_si_y_no_se_borra', sale.some((s) => s[1].cp === 'copia') && e.l.has(i1));
    for (let k = 0; k < 13; k++) { const ids = Array.from({ length: 20 }, () => hx(16)); await ofrece(ids); for (const x of ids) R.intercept(Object.assign({ v: 1, type: 'rp' }, cop(x)), '', X); await sleep(120); }
    const cola0 = R.queue.length; ok('S5a_tope_200', e.l.size === 200, e.l.size); const i2 = hx(16); await ofrece([i2], Y); await manda(cop(i2), Y); ok('S5b_otro_enlace_si_cabe', e.l.has(i2) && e.l.size === 200, e.l.size); ok('S5c_la_cola_del_puente_igual', R.queue.length === cola0);
    R.power = { level: 10, charging: false, powerSave: false, ts: Date.now() }; sale.length = 0; const i3 = hx(16); await ofrece([i3], Y); ok('S7_bateria_baja_no_recoge', !sale.some((s) => s[1].cp === 'dame'));
    sale.length = 0; const propia = hx(16); e.l.set(propia, { id: propia, nx: id(D), mid: 'm', n: 5, ex: Date.now() + 60000, d: ['Rabcdefghi'], v: hx(64), x: {} }); e.dicho.clear(); await R._cpOfrece('EE:EE:EE:EE:EE:03');
    const of = sale.find((s) => s[1].cp === 'tengo'); ok('S8_lo_propio_primero', !!of && of[1].l.length === 60 && of[1].l[0][0] === propia); e.l.delete(propia);
    let llama = 0; R._connectAnon = () => { llama++; return true; }; for (let k = 0; k < 6; k++) R.copiasVe('EE:EE:EE:EE:EE:04', 'Rabcdefghi', ''); C.salto = 5 * 60000; R.copiasVe('EE:EE:EE:EE:EE:04', 'Rabcdefghi', ''); ok('S9_no_se_le_llama_sin_parar', llama === 2, llama);
    C.salto = 31 * 60000; R._cpCaduca(); ok('S4b_caducan', e.l.size === 0, e.l.size);
  } else ok('S_sin_copias', false);
  // lo que cuesta: paquetes 'cp' y letras por teléfono en todo el paseo
  r.gasto = [A, B, C].map((p) => (rel(p)._cpE || {}).n); r.escaneos = [nA, nB, nC].map((n) => n.stats.scans || n.stats.startScan || 0);
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; logs.push('RESUMEN ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_copiasella.txt'), logs.join('\n')); console.log('COPIASELLA ' + JSON.stringify(r)); process.exit(0);
})().catch((e) => { fs.writeFileSync(path.join(__dirname, 'last_logs_copiasella.txt'), logs.join('\n')); console.log('COPIASELLA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(0); });
