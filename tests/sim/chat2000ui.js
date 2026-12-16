// PLAN_CAPACIDAD_27-11 §1 (06-12): un chat de 5000 mensajes EN LA PANTALLA (jsdom, A y B emparejados por Bluetooth).
//  U1  tras reiniciar la app, abrir el chat pinta lo último rápido y pocas burbujas (la última página, no los 5000);
//  U2  el historial entero queda listo para subir (los 4940 anteriores) y subir carga la tanda anterior;
//  U3  BUSCAR en todo el chat: una palabra que solo está en el mensaje #10 (muy arriba, sin pintar) sale en el contador como
//      «más arriba» y con Intro se llega a él (se carga lo anterior hasta él). Antes la búsqueda solo miraba lo pintado y saltar a un
//      mensaje paraba a las 60 tandas (3600 mensajes: «ya no está»);
//  U4  saltar a un DESTACADO muy viejo (chat_star.jumpToMessage, también lo usa la franja de fijados) llega.
//  U5b UN solo recorrido de layout en todo el salto;  U6 si el chat cambia a mitad del salto se aborta sin errores y el chat nuevo se recorre (hold suelto).
//  U5  (L6 F30, 16-12) ese salto pinta por TANDAS: ningún bloque síncrono mete más de ~2 páginas de nodos (antes, miles de un golpe).
// Imprime CHAT2000UI {json}. Uso: node chat2000ui.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 10, asymmetric: true, noTor: true, wifi: null };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
      win.localStorage.setItem('nexo_welcome_done', '1');
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
const $$ = (p, sel) => Array.from(p.win.document.querySelectorAll(sel));
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function addFound(p, name) {
  let add = null;
  if (p.win.bleInterface.isScanning) { click(p.win, p.win.document.getElementById('ble-scan-btn')); await sleep(400); }
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(50); } return null; }
const bubble = (p, id) => $(p, '#messages-container .message[data-msg-id="' + id + '"]');

(async () => {
  const r = { prueba: 'chat2000ui', build: path.basename(buildDir) };
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('CHAT2000UI ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_chat2000ui.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) { r.error = 'no empareja'; fin(false); }
  const N = Number((process.argv.find((a) => a.startsWith('--n=')) || '--n=5000').slice(4)), T0 = Date.now() - N * 60000;
  const list = [];
  for (let i = 1; i <= N; i++) list.push({ msgId: 'msg' + (T0 + i * 60000), text: i === 10 ? 'el aguacate de la abuela' : 'mensaje ' + i, content: i === 10 ? 'el aguacate de la abuela' : 'mensaje ' + i, timestamp: T0 + i * 60000, _own: i % 2 === 0, status: 'read', senderNexoId: i % 2 ? idB : '', starred: i === 25 ? 1 : undefined });
  r.guardado = await A.win.vaultSaveMessages(idB, list);
  A.win.close(); await sleep(300);

  // U1: reiniciar la app y abrir el chat
  const A2 = await boot('A2', nA);
  const tA = Date.now();
  A2.win.bleInterface.openChat(idB).catch(() => {});
  const last = list[N - 1].msgId;
  r.ms_ultimo_pintado = await waitFor(() => !!bubble(A2, last), 8000);
  r.burbujas_al_abrir = $$(A2, '#messages-container .message').length;
  // U2: el historial entero queda listo para subir
  await sleep(1500);
  r.ms_abrir = Date.now() - tA;
  r.burbujas_tras_cargar = $$(A2, '#messages-container .message').length;

  // U3: buscar «aguacate» (solo en el #10, sin pintar)
  click(A2.win, $(A2, '.attach-menu-item[data-type="search"]')); await sleep(200);
  const inp = $(A2, '#nexo-search-input');
  if (!inp) { r.error = 'sin barra de búsqueda'; fin(false); }
  inp.value = 'aguacate'; inp.dispatchEvent(new A2.win.Event('input', { bubbles: true })); await sleep(200);
  r.contador = ($(A2, '#nexo-search-count') || {}).textContent || '';
  inp.dispatchEvent(new A2.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  r.ms_llegar_busqueda = await waitFor(() => !!bubble(A2, list[9].msgId), 30000);
  const b10 = bubble(A2, list[9].msgId);
  r.m10_visible = !!b10 && !b10.classList.contains('msg-search-hidden') && b10.classList.contains('msg-search-hit');
  r.burbujas_tras_buscar = $$(A2, '#messages-container .message').length;
  click(A2.win, $(A2, '#nexo-search-close')); await sleep(200);

  // U4: saltar a un destacado viejo (reabrir el chat: vuelve a la última página)
  await closeChat(A2);
  A2.win.bleInterface.openChat(idB).catch(() => {});
  await waitFor(() => !!bubble(A2, last), 8000); await sleep(1500);
  r.m25_pintado_antes = !!bubble(A2, list[24].msgId);
  r.u6_control_separadores = $$(A2, '#messages-container .nx-day-sep').length; // sin salto previo: cuántos separadores hay al abrir
  click(A2.win, $(A2, '#chat-contact-name')); await sleep(250);
  click(A2.win, $(A2, '.nx-panel .nx-info-opt.chat-starred'));
  await waitFor(() => !!$(A2, '#nexo-starred-sheet .nx-starred-row'), 5000);
  const row = $(A2, '#nexo-starred-sheet .nx-starred-row[data-msg-id="' + list[24].msgId + '"]');
  r.destacado_en_lista = !!row;
  // U5: cuántos nodos entran al contenedor en un mismo bloque síncrono (los MutationObserver avisan una vez por tarea)
  let maxNodos = 0, totNodos = 0;
  const moU5 = new A2.win.MutationObserver((recs) => { let n = 0; recs.forEach((x) => { n += x.addedNodes.length; }); totNodos += n; if (n > maxNodos) maxNodos = n; });
  moU5.observe($(A2, '#messages-container'), { childList: true });
  const runs0 = A2.win.__nxLayoutRuns || 0;
  if (row) click(A2.win, row);
  r.ms_llegar_destacado = await waitFor(() => !!bubble(A2, list[24].msgId), 30000);
  await sleep(300); moU5.disconnect();
  r.nodos_total_salto = totNodos; r.nodos_max_por_bloque = maxNodos;
  // U5b: UN solo recorrido de layout para todo el salto (quitar chatLayoutHold lo vuelve uno por tanda)
  r.recorridos_layout_salto = (A2.win.__nxLayoutRuns || 0) - runs0;
  // U6: el chat cambia a mitad del salto → se aborta sin errores, el hold se suelta y el chat nuevo se recorre (separadores de día)
  await closeChat(A2);
  A2.win.bleInterface.openChat(idB).catch(() => {});
  await waitFor(() => !!bubble(A2, last), 8000); await sleep(1500);
  click(A2.win, $(A2, '#chat-contact-name')); await sleep(250);
  click(A2.win, $(A2, '.nx-panel .nx-info-opt.chat-starred'));
  await waitFor(() => !!$(A2, '#nexo-starred-sheet .nx-starred-row[data-msg-id="' + list[24].msgId + '"]'), 5000);
  // (observador armado ANTES del toque) el cambio de chat llega A MITAD: ya entraron nodos del salto (> 100) y aún no todos (< total del salto de arriba)
  let nU6 = 0; const moU6 = new A2.win.MutationObserver((recs) => { recs.forEach((x) => { nU6 += x.addedNodes.length; }); });
  moU6.observe($(A2, '#messages-container'), { childList: true });
  click(A2.win, $(A2, '#nexo-starred-sheet .nx-starred-row[data-msg-id="' + list[24].msgId + '"]'));
  r.u6_a_mitad = (await waitFor(() => nU6 > 100, 8000)) != null && nU6 < r.nodos_total_salto;
  const runsU6 = A2.win.__nxLayoutRuns || 0; const antes = $$(A2, '#messages-container .message').length;
  A2.win.NEXO.app.activeContact = null; // (como al volver atrás en chat_nav.js: el chat activo cambia)
  await closeChat(A2); moU6.disconnect();
  const trasCierre = $$(A2, '#messages-container .message').length; await sleep(700);
  r.u6_no_entra_del_viejo = $$(A2, '#messages-container .message').length <= Math.max(trasCierre, 0) && trasCierre <= antes + 60; // tras el cambio no se pintan más burbujas
  r.u6_hold_suelto_rapido = (A2.win.__nxLayoutRuns || 0) > runsU6;                                                                  // el abort soltó el hold: hubo recorrido
  A2.win.bleInterface.openChat(idB).catch(() => {});
  await waitFor(() => !!bubble(A2, last), 8000);
  r.u6_ms_separadores = await waitFor(() => $$(A2, '#messages-container .nx-day-sep').length > 0, 1500); // el chat nuevo se recorre enseguida (hold suelto), no tras el salto viejo
  r.u6_separadores_chat_nuevo = $$(A2, '#messages-container .nx-day-sep').length;

  r.errores = logs.filter((l) => /TypeError|undefined is not|ReferenceError/.test(l)).slice(0, 4);
  const ok = r.guardado === true && r.ms_ultimo_pintado != null && r.burbujas_al_abrir <= 130 && r.burbujas_tras_cargar <= 130 &&
    /aguacate|1/.test(r.contador) && /↑/.test(r.contador) && r.ms_llegar_busqueda != null && r.m10_visible &&
    !r.m25_pintado_antes && r.destacado_en_lista && r.ms_llegar_destacado != null && r.nodos_total_salto > 1000 && r.nodos_max_por_bloque <= 260 && r.recorridos_layout_salto === 1 && r.u6_a_mitad && r.u6_no_entra_del_viejo && r.u6_hold_suelto_rapido && r.u6_ms_separadores != null && r.u6_separadores_chat_nuevo > 0 && r.u6_control_separadores > 0 && !r.errores.length;
  fin(ok);
})().catch((e) => { console.log('CHAT2000UI ' + JSON.stringify({ prueba: 'chat2000ui', resultado: 'FALLO', error: String(e && e.stack || e) })); fs.writeFileSync(path.join(__dirname, 'last_logs_chat2000ui.txt'), logs.join('\n')); process.exit(1); });
