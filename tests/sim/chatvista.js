// 28-11 (dueño): la VISTA de un chat (solo pantalla; no cambia cómo se envía). A y B por Bluetooth, en jsdom.
//  V1  separadores de día entre los mensajes: el de hace 3 días con día, mes y año («25 de noviembre de 2026»), «Ayer» y «Hoy», en ese
//      orden, sin repetir y cada uno justo antes del primer mensaje de su día;
//  V2  burbujas juntas: textos seguidos del MISMO remitente con ≤ 5 s entre uno y otro = un bloque (primera/medio/última línea), la
//      hora y las palomitas solo en la última, y sus palomitas = las del MÁS atrasado; > 5 s, otro remitente, una foto, una respuesta
//      citada, un reenviado, un eliminado o el separador de día cortan el bloque; en vivo (A manda 3 textos seguidos) también se juntan;
//  V3  deslizar de derecha a izquierda = «Reenviar a…» (propio y recibido); de izquierda a derecha sigue siendo responder;
//  V4  mantener presionado = el mensaje queda marcado directo, con la barra abajo (✕, «1 seleccionado» y las acciones que aplican) y
//      las reacciones arriba; un toque marca otro (también una línea de un bloque: solo esa) → «2 seleccionados» con las acciones de
//      varios y sin reacciones; desmarcar vuelve a 1; una reacción reacciona a ESE mensaje y cierra; destacar y eliminar varios;
//      un eliminado solo ofrece «Eliminar para mí»; el gesto atrás y ✕ la cierran;
//  V5  los textos nuevos en los 5 idiomas (es, it, en, pt, fr);
//  V6  (01-12, captura del dueño; 07-12 envio) varias líneas atascadas en un bloque: UN solo envio al final que reintenta todas.
// Imprime CHATVISTA {json}. Uso: node chatvista.js <dir_build>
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
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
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
async function openChat(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(900); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function typeSend(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  if (p.win.bleInterface.isScanning) { click(p.win, p.win.document.getElementById('ble-scan-btn')); await sleep(400); }
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
const bubble = (p, id) => $(p, '#messages-container .message[data-msg-id="' + id + '"]');
async function longPress(p, id) { const el = bubble(p, id); if (!el) return false; (el.querySelector('.msg-content') || el).dispatchEvent(new p.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await sleep(500); return true; }
async function tap(p, id) { const el = bubble(p, id); if (!el) return false; click(p.win, el.querySelector('.msg-content') || el); await sleep(400); return true; }
function swipe(p, id, x0, x1) {
  const el = bubble(p, id); if (!el) return false;
  const pe = (type, x) => el.dispatchEvent(new p.win.MouseEvent(type, { bubbles: true, clientX: x, clientY: 300 }));
  pe('pointerdown', x0); pe('pointermove', x0 + (x1 - x0) / 2); pe('pointermove', x1); pe('pointerup', x1);
  return true;
}
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
const plain = (c) => { try { const o = JSON.parse(c); if (o && o.type === 'nexo_txt') return o.t; } catch (e) {} return String(c || ''); };
const cls = (el) => (!el ? 'none' : el.classList.contains('nx-blk-first') ? 'first' : el.classList.contains('nx-blk-mid') ? 'mid' : el.classList.contains('nx-blk-last') ? 'last' : 'solo');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

(async () => {
  const r = { prueba: 'chatvista', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('CHATVISTA ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_chatvista.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  if (!okB) { r.error = 'no empareja'; fin(false); }
  await openChat(A, idB); typeSend(A, 'hola B'); await sleep(2000); await closeChat(A);
  await openChat(B, idA); typeSend(B, 'hola A'); await sleep(2000); await closeChat(B);
  await sleep(1500);

  // ---- Historial sembrado en A (con horas de otros días) ----
  const now = new Date();
  const mid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();   // hoy a las 00:00
  const d3 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 10, 0, 0).getTime();
  const yd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 18, 0, 0).getTime();
  const T = Math.max(mid + 3600000, Date.now() - 20 * 60000);                         // hoy, hace un rato (y después de la 01:00)
  const own = (id, t, txt, st, extra) => Object.assign({ msgId: id, messageId: id, content: txt, timestamp: t, _own: true, status: st || 'read' }, extra || {});
  const oth = (id, t, txt, extra) => Object.assign({ msgId: id, messageId: id, content: txt, timestamp: t, _own: false, senderNexoId: idB, status: 'read' }, extra || {});
  const seed = [
    own('cv_d3', d3, 'hace tres días'),
    oth('cv_y1', yd, 'ayer 1'), oth('cv_y2', yd + 2000, 'ayer 2'),
    own('cv_n1', mid - 2000, 'antes de medianoche'), own('cv_n2', mid + 1000, 'después de medianoche'),   // 3 s: el día los separa
    own('cv_b1', T, 'línea uno', 'read'), own('cv_b2', T + 2000, 'línea dos', 'sent'), own('cv_b3', T + 4000, 'línea tres', 'delivered'),
    own('cv_gap', T + 10000, 'más de 5 s después'),
    own('cv_t1', T + 20000, 'antes de la foto'),
    own('cv_img', T + 21000, '', 'read', { attachmentType: 'image', attachmentPayload: PNG, attachmentMeta: { format: 'png' } }),
    own('cv_t2', T + 22000, 'después de la foto'),
    oth('cv_r1', T + 30000, 'de B uno'), oth('cv_r2', T + 31000, 'de B dos'),
    oth('cv_rp', T + 32000, JSON.stringify({ type: 'nexo_txt', t: 'respuesta citada', rp: { id: 'cv_b1', a: idA, s: 'línea uno', k: 'text' } })),
    oth('cv_fw', T + 33000, JSON.stringify({ type: 'nexo_txt', t: 'reenviado de B', fw: 1 })),
    own('cv_x1', T + 40000, 'propio antes del eliminado'), own('cv_del', T + 41000, 'se eliminará para todos'),
    own('cv_s1', T + 50000, 'para destacar uno'), own('cv_s2', T + 60000, 'para destacar dos'),
    // 29-11 (dueño): yo mando, el otro contesta y yo mando otro en < 5 s → NO se juntan (mi segundo va después de su respuesta)
    own('cv_o1', T + 80000, 'mío uno'), oth('cv_or', T + 81500, 'su respuesta'), own('cv_o2', T + 83000, 'mío dos'),
    // …y lo mismo si el reloj del otro va unos segundos atrasado y su respuesta queda dibujada ANTES de mi primero
    oth('cv_kr', T + 89000, 'respuesta con reloj atrasado'), own('cv_k1', T + 90000, 'mío uno bis'), own('cv_k2', T + 92000, 'mío dos bis'),
  ];
  for (const m of seed) { await A.win.vaultAppendMessage(idB, m); }
  await sleep(500);
  await openChat(A, idB); await sleep(1200);
  // «Eliminar para todos» de verdad (desde la barra): la burbuja se vuelve a dibujar como eliminada y sale del bloque
  r.V2_antes_de_eliminar = cls(bubble(A, 'cv_x1')) + ',' + cls(bubble(A, 'cv_del'));
  await longPress(A, 'cv_del'); click(A.win, $(A, '#nexo-msg-menu .mm-del-all')); await sleep(1500);
  r.V2_eliminado_dibujado = !!(bubble(A, 'cv_del') && bubble(A, 'cv_del').querySelector('.msg-deleted'));

  // ---- V1: separadores de día ----
  const seps = $$(A, '#messages-container .nx-day-sep');
  r.V1_textos = seps.map((s) => s.textContent);
  const wantD3 = new Date(d3).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
  r.V1_fecha_esperada = wantD3;
  r.V1_orden = r.V1_textos.length === 3 && r.V1_textos[0] === wantD3 && /\d{4}$/.test(wantD3) && / de /.test(wantD3) && r.V1_textos[1] === 'Ayer' && r.V1_textos[2] === 'Hoy';
  const nextMsg = (s) => { let n = s.nextElementSibling; while (n && !n.classList.contains('message')) n = n.nextElementSibling; return n && n.dataset.msgId; };
  r.V1_antes_del_primero = seps.map(nextMsg);
  // El primero de hoy en el contenedor: «después de medianoche» (o el «hola B» de antes, si quedó después) — el de ayer va antes que «Hoy»
  const order = $$(A, '#messages-container > *').map((e) => e.classList.contains('nx-day-sep') ? 'SEP:' + e.textContent : (e.dataset.msgId || '?'));
  r.V1_secuencia = order.slice(0, 8);
  r.V1_ok = r.V1_orden && r.V1_antes_del_primero[0] === 'cv_d3' && r.V1_antes_del_primero[1] === 'cv_y1' && order.indexOf('SEP:Hoy') > order.indexOf('cv_n1') && order.indexOf('SEP:Hoy') < order.indexOf('cv_n2') &&
    seps.every((s) => !s.classList.contains('message') && !s.dataset.msgId);

  // ---- V2: burbujas juntas ----
  const shape = (ids) => ids.map((id) => cls(bubble(A, id)));
  r.V2_bloque = shape(['cv_b1', 'cv_b2', 'cv_b3']).join(',');
  r.V2_ayer = shape(['cv_y1', 'cv_y2']).join(',');
  r.V2_medianoche = shape(['cv_n1', 'cv_n2']).join(',');
  r.V2_gap = cls(bubble(A, 'cv_gap'));
  r.V2_foto = shape(['cv_t1', 'cv_img', 'cv_t2']).join(',');
  r.V2_recibidos = shape(['cv_r1', 'cv_r2']).join(',');
  r.V2_cita_reenvio = shape(['cv_rp', 'cv_fw']).join(',');
  r.V2_eliminado = shape(['cv_x1', 'cv_del']).join(',');
  r.V2_respuesta_en_medio = shape(['cv_o1', 'cv_or', 'cv_o2']).join(',');
  r.V2_respuesta_reloj_atrasado = shape(['cv_kr', 'cv_k1', 'cv_k2']).join(',');
  const b3 = bubble(A, 'cv_b3'), b1 = bubble(A, 'cv_b1');
  const bst = b3 && b3.querySelector('.msg-meta .nx-blk-status');
  r.V2_palomitas_bloque = bst ? bst.dataset.st + ' ' + bst.textContent : null;            // la más atrasada: «sent ✓»
  r.V2_una_sola_marca = $$(A, '#messages-container .nx-blk-status').filter((e) => ['cv_b1', 'cv_b2', 'cv_b3'].indexOf(e.closest('.message').dataset.msgId) >= 0).length === 1 && !b1.querySelector('.nx-blk-status');
  // La hora y las palomitas de las líneas de arriba se ocultan con CSS: se comprueba la regla en la hoja (jsdom no aplica :has)
  const css = Array.from(A.win.document.querySelectorAll('style')).map((s) => s.textContent).join('\n');
  r.V2_css = /\.message\.nx-blk:not\(\.nx-blk-last\) \.msg-meta > \.msg-time/.test(css) && /\.message\.nx-blk-last \.msg-meta > \.msg-status \{ display: none/.test(css) && /\.nx-day-sep/.test(css);
  r.V2_cada_linea_su_mensaje = ['cv_b1', 'cv_b2', 'cv_b3'].every((id) => !!bubble(A, id) && bubble(A, id).querySelector('.msg-status[data-msg-id="' + id + '"]'));
  r.V2_ok = r.V2_bloque === 'first,mid,last' && r.V2_respuesta_en_medio === 'solo,solo,solo' && r.V2_respuesta_reloj_atrasado === 'solo,solo,solo' && r.V2_ayer === 'first,last' && r.V2_medianoche === 'solo,solo' && r.V2_gap === 'solo' &&
    r.V2_foto === 'solo,solo,solo' && r.V2_recibidos === 'first,last' && r.V2_cita_reenvio === 'solo,solo' && r.V2_antes_de_eliminar === 'first,last' && r.V2_eliminado_dibujado && r.V2_eliminado === 'solo,solo' &&
    r.V2_palomitas_bloque === 'sent ✓' && r.V2_una_sola_marca && r.V2_css && r.V2_cada_linea_su_mensaje;
  // ---- V6 (01-12, captura del dueño → 07-12 envio): varias líneas atascadas en un bloque = UN solo envio al final; tocarlo y su
  //      «Intentar ya» reintenta todas (envio_estado.js; el de cada línea, oculto por CSS) ----
  {
    const pulsados = [];
    ['cv_b1', 'cv_b2'].forEach((id) => { const m = bubble(A, id); m.classList.add('nx-stuck'); m._nxCid = 'x'; m._nxRetryNow = () => pulsados.push(id); });
    A.win.__nexoChatLayout();
    const blk = $$(A, '#messages-container .nx-blk-env');
    r.V6_uno_al_final = blk.length === 1 && blk[0].closest('.message').dataset.msgId === 'cv_b3' && !!blk[0].querySelector('svg');
    if (blk[0]) blk[0].click();
    const now = bubble(A, 'cv_b3').querySelector('.nx-env-info .nx-env-now');
    if (now) now.click();
    r.V6_reintenta_todas = pulsados.sort().join(',') === 'cv_b1,cv_b2';
    ['cv_b1', 'cv_b2'].forEach((id) => { bubble(A, id).classList.remove('nx-stuck'); });
    A.win.__nexoChatLayout();
    r.V6_se_quita = $$(A, '#messages-container .nx-blk-env').length === 0 && !$$(A, '#messages-container .nx-blk-retry, #messages-container .msg-retry').length;
    r.V6_css = /\.message\.nx-blk \.msg-meta > \.nx-envio \{ display: none/.test(css) && /\.message\.nx-blk-stuck \.msg-meta > \.nx-blk-status \{ display: none/.test(css);
    r.V6_ok = r.V6_uno_al_final && r.V6_reintenta_todas && r.V6_se_quita && r.V6_css;
  }
  // En vivo: A manda 3 textos seguidos → un bloque; al final todos llegan y las palomitas del bloque suben con el más atrasado
  typeSend(A, 'vivo 1'); await sleep(300); typeSend(A, 'vivo 2'); await sleep(300); typeSend(A, 'vivo 3'); await sleep(300);
  const liveIds = () => $$(A, '#messages-container .message.own').filter((e) => /^vivo \d$/.test((e.querySelector('.msg-content') || {}).textContent || '')).map((e) => e.dataset.msgId);
  await sleep(400);
  r.V2_vivo_forma = shape(liveIds()).join(',');
  const liveSt = () => { const ids = liveIds(); const last = bubble(A, ids[ids.length - 1]); const s = last && last.querySelector('.nx-blk-status'); return s ? s.dataset.st : null; };
  r.V2_vivo_llega_s = await waitFor(async () => { const m = await msgsOf(B, idA); return ['vivo 1', 'vivo 2', 'vivo 3'].every((t) => m.some((x) => plain(x.content) === t)); }, 20000);
  await waitFor(() => ['delivered', 'read'].indexOf(liveSt()) >= 0, 8000);
  const rank = { failed: 0, pending: 1, queued: 1, sending: 1, sent: 2, delivered: 3, read: 4 };
  const realSt = liveIds().map((id) => { const s = A.win.document.querySelector('.msg-status[data-msg-id="' + id + '"]'); const m = s && s.className.match(/status-(\w+)/); return m ? m[1] : '?'; });
  r.V2_vivo_estados = realSt.join(',') + ' → ' + liveSt();
  const worst = realSt.reduce((a, b) => (rank[b] < rank[a] ? b : a), 'read');
  r.V2_vivo_ok = r.V2_vivo_forma === 'first,mid,last' && r.V2_vivo_llega_s !== null && liveSt() === worst && rank[worst] >= 2;

  // ---- V3: deslizar ----
  swipe(A, 'cv_gap', 220, 120); await sleep(600);           // de derecha a izquierda = reenviar
  r.V3_izq_reenvia = !!$(A, '#nexo-forward-sheet') && !$(A, '#reply-bar');
  const fs1 = $(A, '#nexo-forward-sheet'); if (fs1) fs1.remove();
  swipe(A, 'cv_r1', 220, 120); await sleep(600);            // un recibido también
  r.V3_izq_recibido = !!$(A, '#nexo-forward-sheet');
  const fs2 = $(A, '#nexo-forward-sheet'); if (fs2) fs2.remove();
  swipe(A, 'cv_r1', 100, 190); await sleep(600);            // de izquierda a derecha = responder (como siempre)
  r.V3_der_responde = !!$(A, '#reply-bar') && !$(A, '#nexo-forward-sheet');
  const rc = $(A, '#reply-bar .reply-cancel'); if (rc) click(A.win, rc); await sleep(200);
  swipe(A, 'cv_del', 220, 120); await sleep(600);           // un eliminado no se reenvía
  r.V3_eliminado_no = !$(A, '#nexo-forward-sheet');
  r.V3_ok = r.V3_izq_reenvia && r.V3_izq_recibido && r.V3_der_responde && r.V3_eliminado_no;

  // ---- V4: mantener presionado = seleccionado directo ----
  const marked = () => $$(A, '#messages-container .message.msg-selected').map((e) => e.dataset.msgId);
  const items = () => $$(A, '#nexo-select-bar #nexo-msg-menu .mm-item').map((b) => (b.className.split(/\s+/).find((c) => /^mm-/.test(c) && c !== 'mm-item') || ''));
  const count = () => ($(A, '#nexo-select-count') || {}).textContent || null;
  await longPress(A, 'cv_b2');
  r.V4_uno = { marcado: marked().join(','), cuenta: count(), acciones: items(), reacciones: $$(A, '#nexo-react-strip .mm-react').length, barra_abajo: !!$(A, '#nexo-select-bar.nx-sel-bar') && !$(A, '#nexo-select-bar').closest('#chat-header') };
  r.V4_uno_ok = r.V4_uno.marcado === 'cv_b2' && r.V4_uno.cuenta === '1 seleccionado' && r.V4_uno.reacciones === 6 && r.V4_uno.barra_abajo &&
    ['mm-reply', 'mm-forward', 'mm-copy', 'mm-star', 'mm-pin', 'mm-del-me'].every((c) => r.V4_uno.acciones.indexOf(c) >= 0) && !!$(A, '#nexo-msg-menu') && !!$(A, '#nexo-select-bar #nexo-msg-menu');
  // V4 tira (dueño 20-12, 3555): al marcar, la fila de reacciones tapaba las acciones de la barra de abajo. Va en <body> (un ancestro
  // con transform/filtro no la ancla a la barra) y nunca encima de la barra: mensaje alto bajo la cabecera (arriba no cabe, debajo cae
  // sobre la barra) -> la fila queda por encima de la barra.
  {
    const d = A.win.document, st = d.getElementById('nexo-react-strip'), bar = d.getElementById('nexo-select-bar'), hd = d.getElementById('chat-header');
    const bub = $$(A, '#messages-container .message[data-msg-id]').find((e) => e.dataset.msgId === 'cv_b2');
    const R = (top, bottom) => () => ({ top, bottom, left: 10, right: 250, width: 240, height: bottom - top, x: 10, y: top });
    const sv = [[bub, bub && bub.getBoundingClientRect], [bar, bar && bar.getBoundingClientRect], [hd, hd && hd.getBoundingClientRect]];
    if (bub) bub.getBoundingClientRect = R(70, 600); if (bar) bar.getBoundingClientRect = R(560, 700); if (hd) hd.getBoundingClientRect = R(0, 60);
    const mc = d.getElementById('messages-container'); if (mc) mc.dispatchEvent(new A.win.Event('scroll'));
    const top = st ? parseInt(st.style.top, 10) : NaN;
    // 3555 (rojo tren rev/95898c7): la fila es hija directa de #nexo-msg-menu (se va con el menú; fuera del div animado) y nunca
    // queda encima de las acciones de la barra: lo que manda es dónde se pinta (top), no en qué nodo cuelga
    r.V4_tira = { en_menu: !!st && !!st.parentNode && st.parentNode.id === 'nexo-msg-menu', top };
    r.V4_tira_ok = r.V4_tira.en_menu && top + 50 <= 560 && top >= 66;
    sv.forEach(([e, f]) => { if (e) { if (f) e.getBoundingClientRect = f; else delete e.getBoundingClientRect; } });
  }
  await tap(A, 'cv_b3');   // una línea del mismo bloque: solo esa
  r.V4_dos = { marcado: marked().join(','), cuenta: count(), menu_uno: !!$(A, '#nexo-msg-menu'), reacciones: $$(A, '#nexo-react-strip .mm-react').length,
    varios: $$(A, '#nexo-select-actions button').map((b) => b.id) };
  r.V4_dos_ok = r.V4_dos.marcado === 'cv_b2,cv_b3' && r.V4_dos.cuenta === '2 seleccionados' && !r.V4_dos.menu_uno && r.V4_dos.reacciones === 0 &&
    ['nexo-select-copy', 'nexo-select-forward', 'nexo-select-star', 'nexo-select-delete'].every((x) => r.V4_dos.varios.indexOf(x) >= 0);
  await tap(A, 'cv_b3');   // desmarcar → vuelve a 1 con sus acciones y reacciones
  r.V4_vuelve_a_uno = marked().join(',') === 'cv_b2' && count() === '1 seleccionado' && !!$(A, '#nexo-msg-menu') && $$(A, '#nexo-react-strip .mm-react').length === 6;
  const laugh = $$(A, '#nexo-react-strip .mm-react').find((b) => b.textContent === '😂');
  click(A.win, laugh); await sleep(900);
  const mb2 = (await msgsOf(A, idB)).find((m) => m.msgId === 'cv_b2');
  r.V4_reaccion = !!(mb2 && mb2.reactions && mb2.reactions[idA] === '😂') && !$(A, '#nexo-select-bar') && !$(A, '#nexo-react-strip') && marked().length === 0;
  r.V4_reaccion_corta_bloque = cls(bubble(A, 'cv_b2')) === 'solo' && cls(bubble(A, 'cv_b1')) === 'solo';
  // Varios: destacar los dos y luego eliminarlos para mí
  await longPress(A, 'cv_s1'); await tap(A, 'cv_s2');
  click(A.win, $(A, '#nexo-select-star')); await sleep(1200);
  const ms = await msgsOf(A, idB);
  r.V4_destacar_varios = ['cv_s1', 'cv_s2'].every((id) => (ms.find((m) => m.msgId === id) || {}).starred === true) && !$(A, '#nexo-select-bar');
  await longPress(A, 'cv_s1'); await tap(A, 'cv_s2');
  r.V4_quitar_destacado = /Quitar/.test(($(A, '#nexo-select-star') || {}).textContent || '');
  click(A.win, $(A, '#nexo-select-delete')); await sleep(1200);
  const md = await msgsOf(A, idB);
  r.V4_eliminar_varios = !md.some((m) => m.msgId === 'cv_s1' || m.msgId === 'cv_s2') && !bubble(A, 'cv_s1') && !bubble(A, 'cv_s2');
  // Un eliminado: solo «Eliminar para mí», sin reacciones
  await longPress(A, 'cv_del');
  r.V4_eliminado = { acciones: items(), reacciones: $$(A, '#nexo-react-strip .mm-react').length };
  r.V4_eliminado_ok = r.V4_eliminado.acciones.join(',') === 'mm-del-me' && r.V4_eliminado.reacciones === 0;
  // La foto: sin «Copiar»
  click(A.win, $(A, '#nexo-select-close')); await sleep(300);
  r.V4_cierra_x = !$(A, '#nexo-select-bar') && marked().length === 0;
  await longPress(A, 'cv_img');
  r.V4_foto_sin_copiar = items().length > 0 && items().indexOf('mm-copy') < 0 && items().indexOf('mm-forward') >= 0;
  r.V4_atras = A.win.__nexoHandleBack() === true && !$(A, '#nexo-select-bar') && !$(A, '#nexo-msg-menu') && marked().length === 0;
  // Tras cerrar, un toque normal ya no marca
  await tap(A, 'cv_gap');
  r.V4_toque_normal = !$(A, '#nexo-select-bar') && marked().length === 0;
  r.V4_ok = r.V4_uno_ok && r.V4_tira_ok && r.V4_dos_ok && r.V4_vuelve_a_uno && r.V4_reaccion && r.V4_reaccion_corta_bloque && r.V4_destacar_varios && r.V4_quitar_destacado &&
    r.V4_eliminar_varios && r.V4_eliminado_ok && r.V4_cierra_x && r.V4_foto_sin_copiar && r.V4_atras && r.V4_toque_normal;

  // ---- V5: idiomas ----
  const srcDir = path.join(__dirname, '..', '..', 'src', 'ui', 'i18n');
  const keys = ['chat_reply', 'chat_day_today', 'chat_day_yesterday'];
  r.V5_idiomas = ['es', 'it', 'en', 'pt', 'fr'].every((l) => { const s = fs.readFileSync(path.join(srcDir, l + '_b.js'), 'utf8'); return keys.every((k) => new RegExp('\\n  ' + k + ': "').test(s)); });

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  r.avisos_layout = logs.filter((l) => /chat_layout/.test(l)).slice(0, 3);
  fin(r.V1_ok && r.V2_ok && r.V6_ok && r.V2_vivo_ok && r.V3_ok && r.V4_ok && r.V5_idiomas && !r.errores.length && !r.avisos_layout.length);
})().catch((e) => { console.log('CHATVISTA ' + JSON.stringify({ prueba: 'chatvista', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_chatvista.txt'), logs.join('\n')); process.exit(1); });
