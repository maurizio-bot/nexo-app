// F-GRANDE (decisión del dueño): el aviso «Es grande: saldrá cuando abras Nexbeat, no con la app cerrada» sale SOLO al mandar el
// mensaje (una vez por mensaje), nunca al abrir la app por algo escrito antes; y un texto largo pendiente de MÁS de 3 días (F-80b, regla 6; antes 24 h) desde que se
// escribió (hora del msgId, F-11c) no se REANUDA solo desde su transferencia guardada: queda con la ✕ («No entregado» + «Intentar ya»).
// Camino real: A y B se conocen en persona por Bluetooth; A no tiene internet en toda la prueba (solo Bluetooth).
//  1) A escribe VIEJO (texto largo de 9 000 caracteres, con su reloj 73 h atrás solo al escribirlo: como si llevara 73 h en cola) y B
//     se va de alcance justo cuando empieza a salir («[ChatStream] START»): queda la transferencia saliente guardada.
//  2) Sin camino hacia B, A manda CORTO y GRANDE (> 12 000 caracteres, de ahora) con el chat de B abierto:
//     G2  sale exactamente 1 aviso; ocultar y volver a mostrar la app (la bandeja se pone al día) no lo repite.
//  3) A cierra y vuelve a abrir la app (mismo almacén), todavía sin camino:
//     G1  la bandeja se pone al día al arrancar (el teléfono tenía lo suyo) y al ocultar la app, y NO sale ningún aviso.
//  4) B vuelve a estar cerca (Bluetooth): CORTO y GRANDE (de hoy) salen solos;
//     G3  VIEJO no arranca ningún «[ChatStream] START», no llega a B y en A sigue con la ✕ quieta;
//     G3_intentar_ya  al tocar la ✕ y «Intentar ya», VIEJO sí sale y llega a B.
// Los avisos se quitan solos a los 3,5 s: se cuentan las APARICIONES (MutationObserver puesto antes de cargar la página).
// Uso: node grande.js <dir_build>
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
const AVISO_RE = /Es grande: saldrá cuando abras/;
let alVerStart = null; // lo que pasa en el mundo en cuanto A empieza a mandar un texto largo (B se va de alcance)
async function boot(p) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => {
    const line = a.map(String).join(' ').substring(0, 260);
    logs.push(`${ts()} [${p.name}] ${l}: ` + line);
    if (p.name === 'A' && alVerStart && line.indexOf('[ChatStream] START msgId=') >= 0) { const f = alVerStart; alVerStart = null; setImmediate(f); }
  }));
  let vis = 'visible';
  const avisos = []; // cada aparición de un aviso corto (.nx-aviso) en ESTA sesión de la app
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: p.native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
      new win.MutationObserver((muts) => muts.forEach((m) => Array.from(m.addedNodes || []).forEach((n) => {
        if (n && n.nodeType === 1 && n.classList && n.classList.contains('nx-aviso')) avisos.push({ t: ts().trim(), texto: String(n.textContent || '') });
      }))).observe(win.document, { childList: true, subtree: true });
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
  p.win = win; p.avisos = avisos;
  p.grandes = () => avisos.filter((x) => AVISO_RE.test(x.texto)).length;
  p.setActive = (active) => { vis = active ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); p.native.setAppActive(active); };
  // Solo se MIRA cada puesta al día de la bandeja (quién la pidió y si terminó); la llama la app, no la prueba
  const bi = win.bleInterface, sync0 = bi._outboxSync, vueltas = [];
  bi._outboxSync = function (why) {
    const v = { why: String(why || ''), ocupada: !!this._outboxBusy, hecha: false }; vueltas.push(v);
    const pr = sync0.apply(this, arguments);
    Promise.resolve(pr).then(() => { v.hecha = true; }, () => { v.hecha = true; });
    return pr;
  };
  p.vueltas = vueltas;
  p.vueltasHechas = (re) => vueltas.filter((v) => v.hecha && !v.ocupada && (!re || re.test(v.why))).length;
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => [].concat(name).indexOf((r.querySelector('.ble-contact-name') || {}).textContent) >= 0); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(200); } return null; }
const TAG = 'GRANDE';
const LOGF = path.join(__dirname, 'last_logs_grande.txt');
const HORAS73 = 73 * 3600 * 1000;
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((x) => x.muteTag('p=' + p.name + '_')); }
// Ocultar la app y volver: dispara la puesta al día de la bandeja («la app se oculta»); se espera a que esa vuelta TERMINE (hecho)
async function ocultarYVolver(p) {
  const n0 = p.vueltasHechas(/se oculta/);
  p.setActive(false);
  const s = await waitFor(() => p.vueltasHechas(/se oculta/) > n0 && !p.win.bleInterface._outboxBusy, 20000);
  await sleep(600); // el aviso se pinta dentro de esa misma vuelta; margen para el observador (microtareas)
  p.setActive(true);
  await sleep(300);
  return s;
}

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
  const r = { prueba: 'grande', build: path.basename(buildDir) };
  const fin = async (okAll) => {
    r.resultado = okAll ? 'OK' : 'FALLO';
    console.log(TAG + ' ' + JSON.stringify(r));
    fs.writeFileSync(LOGF, logs.join('\n'));
    try { await r1.stop(); await r2.stop(); } catch (e) {}
    process.exit(okAll ? 0 : 1);
  };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.error = 'no empareja'; return fin(false); }
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B');
  await openChatWith(B, ['A', 'B']);
  const enB = async (t) => (await B.win.vaultLoadMessages(idA)).find((m) => !m._own && m.content === t) || null;
  const enA = async (t) => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.content === t) || null;
  r.base_llega_s = await waitFor(async () => !!(await enB('hola B')), 30000);
  sendText(B, 'hola A'); await sleep(2000);
  offline(A); await sleep(1500); // A solo tiene Bluetooth en toda la prueba

  // ===== 1) VIEJO: texto largo escrito «hace 73 h»; B se va de alcance en cuanto empieza a salir → transferencia guardada =====
  const VIEJO = 'VIEJO de hace 73 horas ' + 'abcdefghij'.repeat(900);   // 9 023 caracteres: va por ChatStream y NO es «grande» para el aviso
  const CORTO = 'CORTO de ahora';
  const GRANDE = 'GRANDE de ahora ' + 'klmnopqrst'.repeat(1250);        // 12 516 caracteres: «grande» (> 12 000)
  alVerStart = () => radio.block(A.native, B.native);
  const realNow = A.win.Date.now;
  A.win.Date.now = function () { return realNow.call(A.win.Date) - HORAS73; };
  try { sendText(A, VIEJO); } finally { A.win.Date.now = realNow; }
  r.v_empieza_y_B_se_va_s = await waitFor(() => alVerStart === null && !A.win.bleInterface._bleReadyFor(idB), 30000);
  alVerStart = null;
  if (r.v_empieza_y_B_se_va_s === null) radio.block(A.native, B.native);
  const mV = await enA(VIEJO);
  const idV = mV && (mV.msgId || mV.messageId || mV.id);
  r.v_id = idV || null;
  r.v_id_de_hace_73h = !!idV && /^msg_?\d{13}/.test(idV) && Date.now() - Number(/^msg_?(\d{13})/.exec(idV)[1]) > 72 * 3600 * 1000;
  const txV = async () => ((await A.win.vaultGetPendingOutgoingTransfers(idB)) || []).filter((t) => t.transferId === idV).length;
  r.v_transferencia_guardada_s = await waitFor(async () => (await txV()) === 1, 15000);
  await sleep(2000);
  r.v_no_llego_a_B = !(await enB(VIEJO));
  const startsV = (desde) => logs.slice(desde).filter((l) => l.indexOf('[A]') >= 0 && l.indexOf('[ChatStream] START msgId=' + idV + ' ') >= 0).length;
  r.v_starts_sesion1 = startsV(0);

  // ===== 2) G2: sin camino hacia B, con su chat abierto, A manda CORTO y GRANDE → 1 aviso; ocultar/mostrar no lo repite =====
  r.g2_avisos_antes = A.grandes();
  sendText(A, CORTO); await sleep(600);
  sendText(A, GRANDE);
  r.g2_aviso_sale_s = await waitFor(() => A.grandes() >= 1, 20000);
  const mG = await enA(GRANDE);
  r.g2_estado_grande = mG ? mG.status : null;
  r.g2_vuelta_al_ocultar_s = await ocultarYVolver(A);
  r.g2_vuelta_al_ocultar_2_s = await ocultarYVolver(A);
  r.g2_avisos = A.grandes();
  r.G2_aviso_al_mandar = r.g2_avisos_antes === 0 && r.g2_aviso_sale_s !== null && r.g2_vuelta_al_ocultar_s !== null && r.g2_vuelta_al_ocultar_2_s !== null && r.g2_avisos === 1;
  r.g2_bandeja_nativa = ((A.native.outbox && A.native.outbox.items) || []).length;

  // ===== 3) G1: A cierra y abre la app (mismo almacén), aún sin camino: la bandeja se pone al día y NO sale el aviso =====
  await sleep(1500); // lo guardado llega al disco
  A.win.close(); A.native.destroyActivity(); await sleep(1500); A.native.load();
  const L2 = logs.length;
  await boot(A);
  r.A_reabre = true;
  const mG2 = await enA(GRANDE);
  r.g1_grande_sigue_pendiente = !!mG2 && (mG2.status === 'pending' || mG2.status === 'sending');
  // hecho 1: el teléfono tenía lo suyo de antes → la app repasa esos chats («al arrancar»); hecho 2: se oculta la app → otra vuelta
  r.g1_vuelta_al_arrancar_s = await waitFor(() => A.vueltasHechas(/al arrancar/) >= 1, 25000);
  await sleep(600);
  r.g1_avisos_al_arrancar = A.grandes();
  r.g1_vuelta_al_ocultar_s = await ocultarYVolver(A);
  r.g1_avisos = A.grandes();
  r.g1_vueltas = A.vueltas.map((v) => v.why + (v.ocupada ? ' (ocupada)' : '') + (v.hecha ? '' : ' (sin terminar)'));
  r.g1_sincronia_corrio = r.g1_vuelta_al_arrancar_s !== null && r.g1_vuelta_al_ocultar_s !== null;
  r.G1_sin_aviso_al_arrancar = r.g1_grande_sigue_pendiente && r.g1_sincronia_corrio && r.g1_avisos === 0;

  // ===== 4) G3: B vuelve a estar cerca; lo de hoy sale solo, VIEJO (73 h) no se reanuda =====
  await openChatWith(A, ['B', 'A']); await sleep(1000);
  const bubblesA = () => Array.from(A.win.document.querySelectorAll('#messages-container .message:not(.progress-placeholder)'));
  const bA = () => bubblesA().find((m) => m.textContent.indexOf('VIEJO de hace 73 horas') >= 0) || null;
  const cruz = () => !!(bA() && bA().classList.contains('nx-env-dead'));
  r.g3_cruz_antes_del_enlace = cruz();
  r.g3_transferencia_sigue_guardada = (await txV()) === 1;
  radio.unblock(A.native, B.native);
  r.g3_bt_de_nuevo_s = await waitFor(() => !!A.win.bleInterface._bleReadyFor(idB), 60000);
  if (r.g3_bt_de_nuevo_s === null) { A.win.bleInterface.togglePanel(); await addFound(A, 'B'); A.win.bleInterface.togglePanel(); r.g3_bt_de_nuevo_s = await waitFor(() => !!A.win.bleInterface._bleReadyFor(idB), 45000); }
  // hechos: lo de hoy (CORTO y GRANDE) llega solo a B; para entonces el reenvío y la reanudación de este enlace ya corrieron
  r.g3_corto_llega_s = await waitFor(async () => !!(await enB(CORTO)), 120000);
  r.g3_grande_llega_s = await waitFor(async () => !!(await enB(GRANDE)), 240000);
  await sleep(8000); // «no ocurre»: 8 s más tras llegar lo de hoy (la reanudación se agrupa como mucho unos segundos tras el enlace)
  r.g3_starts_de_viejo = startsV(L2);
  r.g3_resume_logs = logs.slice(L2).filter((l) => l.indexOf('[A]') >= 0 && l.indexOf('[BleAckSystem] Resume:') >= 0).length;
  r.g3_viejo_llego_solo_a_B = !!(await enB(VIEJO));
  r.g3_cruz_despues = cruz();
  r.G3_viejo_no_se_reanuda = r.v_id_de_hace_73h && r.v_transferencia_guardada_s !== null && r.v_no_llego_a_B && r.g3_bt_de_nuevo_s !== null && r.g3_corto_llega_s !== null && r.g3_grande_llega_s !== null &&
    r.g3_starts_de_viejo === 0 && !r.g3_viejo_llego_solo_a_B && r.g3_cruz_antes_del_enlace && r.g3_cruz_despues;

  // ===== G3_intentar_ya: al tocar la ✕ y «Intentar ya», VIEJO sale y llega =====
  if (r.g3_viejo_llego_solo_a_B) {
    r.g3_intentar_ya_nota = 'VIEJO ya llegó solo: no queda ✕ que tocar';
    r.G3_intentar_ya = false;
  } else {
    const boton = () => { const b = bA(); return b ? Array.from(b.querySelectorAll('.nx-env-fail button')).find((x) => /Intentar ya/.test(x.textContent)) || null : null; };
    click(A.win, bA() && bA().querySelector('.nx-envio')); await sleep(300);
    r.g3_no_entregado_al_tocar = !!(bA() && /No entregado/.test(bA().textContent) && boton());
    const L3 = logs.length;
    click(A.win, boton());
    r.g3_intentar_llega_s = await waitFor(async () => !!(await enB(VIEJO)), 120000);
    r.g3_starts_tras_intentar = startsV(L3);
    r.G3_intentar_ya = r.g3_no_entregado_al_tocar && r.g3_intentar_llega_s !== null;
  }
  const enBn = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && m.content === t).length;
  r.copias_en_B = { viejo: await enBn(VIEJO), corto: await enBn(CORTO), grande: await enBn(GRANDE) };
  r.una_copia_en_B = r.copias_en_B.viejo <= 1 && r.copias_en_B.corto === 1 && r.copias_en_B.grande === 1;

  const conds = ['G2_aviso_al_mandar', 'G1_sin_aviso_al_arrancar', 'G3_viejo_no_se_reanuda', 'G3_intentar_ya', 'una_copia_en_B'];
  conds.forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k));
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
  r.fallan = conds.filter((k) => r[k] !== true);
  await fin(r.fallan.length === 0);
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
