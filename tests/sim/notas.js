// D-2 (dueño 22-12): NOTAS PARA TI, el chat contigo mismo. Solo en el teléfono, sin tráfico; entra en el respaldo Fénix.
//  N1  Perfil → «Notas para ti» abre el chat (sin llamar ni videollamar); la fila de la lista sale al haber una nota, no antes;
//  N2  texto y foto: se ven, se guardan y suben la fila; NADA sale del teléfono (ni la parte nativa ni los relés) aunque haya internet y un
//      contacto cerca; ninguna queda «pendiente»;
//  N3  responder, editar y borrar valen aquí; no se ofrece «Eliminar para todos», bloquear, silenciar ni mensajes temporales;
//  N4  tras reiniciar siguen, con su fila y su último texto; borrar la última cambia la fila;
//  N5  reenviar un mensaje de otro chat a las notas: sale la primera en la lista, llega a las notas y al otro no le llega nada;
//  N6  entra en el respaldo Fénix, con los demás chats, y vuelve al suyo;
//  N7  un mensaje de fuera que dice ser mío no entra; los textos en los 18 idiomas.
// Uso: node notas.js <dir_build>. Imprime NOTAS {json} y escribe last_logs_notas.txt
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
let RELAYS = [];
const salidas = []; // lo que la app le pide a la parte nativa, salvo guardar y leer

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
const vis = {};
const VOSEO = /(^|[^a-záéíóúüñ])(mirá|tocá|podés|tenés|querés|activá|silenciá|elegí|vos)(?![a-záéíóúüñ])/i;
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin(); win.Capacitor = { Plugins: { NexoBLE: new Proxy(pl, { get(o, k) { const f = o[k]; if (typeof f !== 'function' || /File|addListener|removeAll/.test(String(k))) return f;
        return function (a) { try { salidas.push([name, String(k), JSON.stringify(a || {})]); } catch (e) {} return f.apply(o, arguments); }; } }) } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] || 'visible' });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => (vis[name] || 'visible') === 'hidden' });
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
function setVisible(p, on) { vis[p.name] = on ? 'visible' : 'hidden'; p.native.setAppActive(on); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
async function openChat(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(600); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function typeSend(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
const has = async (p, cid, txt) => (await msgsOf(p, cid)).some((m) => !m.hidden && String(m.content).indexOf(txt) >= 0);
const unreadOf = (p, cid) => { try { const u = (p.win.bleInterface.unreadSummary() || []).find((x) => String(x.chatId).toLowerCase() === cid); return u ? u.count : 0; } catch (e) { return -1; } };
// avisos de mensaje (no de llamada) de un chat desde la marca n0
const msgNotifs = (n, chat, n0) => n.notifLog.slice(n0).filter((x) => x.chatId === chat && !x.call && !x.callEnd && !x.update);

const menu = async (p, id) => { const el = $(p, '.message[data-msg-id="' + id + '"] .msg-content'); if (!el) return []; el.dispatchEvent(new p.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await sleep(400); return Array.from(p.win.document.querySelectorAll('#nexo-msg-menu .mm-item')); };
const cierraMenu = (p) => { const m = $(p, '#nexo-msg-menu'); if (m) m.remove(); };
const fila = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => /Notas para ti/.test((x.querySelector('.ble-contact-name') || {}).textContent || '')) || null;
const pinta = async (p) => { p.win.bleInterface.renderContactsList(); await sleep(250); };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

(async () => {
  const r = { prueba: 'notas', build: path.basename(buildDir) };
  const relay = new NostrRelay(); RELAYS = [await relay.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); const B = await boot('B', nB);
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('NOTAS ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_notas.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) { r.error = 'no empareja'; fin(false); }
  await openChat(A, idB); typeSend(A, 'hola B'); r.par_s = await waitFor(() => has(B, idA, 'hola B'), 30000); await closeChat(A);
  await sleep(3000);

  // ---------- N1: la entrada ----------
  await pinta(A); r.N1_fila_antes = !!fila(A);
  click(A.win, A.win.document.getElementById('nexo-profile-btn')); await sleep(500);
  const ent = $(A, '#nexo-open-notas'); r.N1_entrada = !!ent && /Notas para ti/.test(ent.textContent);
  click(A.win, ent); await sleep(700);
  r.N1_nombre = ($(A, '#chat-contact-name') || {}).value; r.N1_sub = ($(A, '#chat-contact-subtitle') || {}).textContent;
  r.N1_llamar = ['nexo-call-btn', 'nexo-video-btn', 'nexo-gcall-btn', 'nexo-gvideo-btn'].map((x) => A.win.document.getElementById(x)).filter((b) => b && b.style.display !== 'none').length;
  r.N1_marca = A.win.document.body.classList.contains('nx-notas');
  r.N1_ok = !r.N1_fila_antes && r.N1_entrada && r.N1_nombre === 'Notas para ti' && r.N1_llamar === 0 && r.N1_marca;

  // ---------- N2: nada sale ----------
  const s0 = salidas.length, e0 = relay.stats.published || 0, bPay = (await msgsOf(B, idA)).length;
  typeSend(A, 'comprar pan [N2]'); await sleep(400);
  r.N2_foto_id = A.win.NEXO_sendAttachment('image', PNG, { mime: 'image/png' });
  typeSend(A, 'nota larga ' + 'x'.repeat(400) + ' [N2b]');
  await sleep(6000);
  const mios = await msgsOf(A, idA), ids = mios.map((m) => m.msgId);
  r.N2_guardadas = mios.length; r.N2_estados = mios.map((m) => m.status);
  r.N2_visibles = A.win.document.querySelectorAll('.message.own').length;
  r.N2_nativo = salidas.slice(s0).filter((x) => x[0] === 'A' && (ids.some((i) => i && x[2].indexOf(i) >= 0) || new RegExp('"(to|nx|nexoId|deviceId|chatId)":"' + idA, 'i').test(x[2])) && !/setActiveChat|clearChatNotification|markMsgsSeen/.test(x[1])).map((x) => x[1] + ' ' + x[2].slice(0, 120));
  r.N2_reles = relay.events.filter((e) => ids.some((i) => i && JSON.stringify(e).indexOf(i) >= 0)).length;
  r.N2_a_B = (await msgsOf(B, idA)).length - bPay;
  r.N2_cifrados = logs.filter((l) => /\[A\]/.test(l) && ids.some((i) => i && l.indexOf(i) >= 0) && /cola|enviad|envío|sobre|pendiente/i.test(l)).slice(0, 4);
  await closeChat(A); await pinta(A);
  r.N2_fila = fila(A) ? (fila(A).querySelector('.ble-contact-msg') || {}).textContent : null;
  r.N2_ok = r.N2_guardadas === 3 && r.N2_visibles === 3 && r.N2_estados.every((x) => x === 'sent' || x === 'read') && !r.N2_nativo.length && r.N2_reles === 0 && r.N2_a_B === 0 && !r.N2_cifrados.length && /nota larga/.test(r.N2_fila || '');

  // ---------- N3: responder, editar, borrar ----------
  click(A.win, fila(A)); await sleep(800);
  const pan = mios.find((m) => /\[N2\]/.test(m.content));
  let it = await menu(A, pan.msgId); const cls = it.map((x) => x.className).join(' ');
  r.N3_menu = cls.replace(/mm-item/g, '').replace(/\s+/g, ' ').trim();
  click(A.win, it.find((x) => /mm-edit/.test(x.className))); await sleep(300); typeSend(A, 'comprar pan y leche [N3]'); await sleep(700);
  r.N3_editado = (await msgsOf(A, idA)).some((m) => m.msgId === pan.msgId && /leche/.test(m.content));
  it = await menu(A, pan.msgId); click(A.win, it.find((x) => /mm-reply/.test(x.className))); await sleep(300); typeSend(A, 'ya está [N3b]'); await sleep(700);
  const resp = (await msgsOf(A, idA)).find((m) => /\[N3b\]/.test(m.content)); r.N3_cita = !!(resp && /"rp"/.test(resp.content));
  r.N3_ocultas = (await msgsOf(A, idA)).filter((m) => m.hidden).length;
  click(A.win, $(A, '#chat-contact-info')); await sleep(400);
  r.N3_opciones = Array.from(A.win.document.querySelectorAll('.nx-info-opt, #nexo-chat-menu .mm-item')).map((b) => b.className.replace(/.*?(chat-[a-z]+|mm-cancel).*/, '$1'));
  A.win.document.querySelectorAll('.nx-panel, #nexo-chat-menu').forEach((x) => x.remove());
  r.N3_ok = /mm-edit/.test(cls) && /mm-reply/.test(cls) && /mm-del-me/.test(cls) && !/mm-del-all/.test(cls) && r.N3_editado && r.N3_cita && r.N3_ocultas === 0 &&
    r.N3_opciones.indexOf('chat-search') >= 0 && !r.N3_opciones.some((x) => /block|mute|disappear/.test(x));

  // ---------- N5: reenviar aquí ----------
  await closeChat(A); await openChat(A, idB); await sleep(500);
  const nB0 = (await msgsOf(B, idA)).length, hola = (await msgsOf(A, idB)).find((m) => /hola B/.test(m.content));
  it = await menu(A, hola.msgId); click(A.win, it.find((x) => /mm-forward|mm-fwd/.test(x.className))); await sleep(400);
  const f1 = $(A, '#nexo-forward-sheet .fw-row'); r.N5_primera = f1 ? (f1.querySelector('.fw-name') || {}).textContent : null; r.N5_iniciales = f1 ? !!f1.querySelector('[data-ini]') : null; // el icono, sin iniciales debajo
  if (f1) { const cb = f1.querySelector('input'); cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); click(A.win, $(A, '#nexo-forward-sheet .fw-send')); }
  r.N5_llega_s = await waitFor(async () => (await msgsOf(A, idA)).some((m) => /hola B/.test(m.content)), 8000);
  await sleep(2500); r.N5_a_B = (await msgsOf(B, idA)).length - nB0;
  r.N5_ok = r.N5_iniciales === false && /Notas para ti/.test(r.N5_primera || '') && r.N5_llega_s !== null && r.N5_a_B === 0;

  // ---------- N6: el respaldo Fénix ----------
  const fx = A.win.bleInterface.fenix, partes = [];
  if (fx) {
    const ns = fx._newSeg, nm = fx._newMed, st = fx.state; fx._newSeg = async (p) => { partes.push(...p); }; fx._newMed = async () => false;
    fx.state = Object.assign({}, st || {}, { k: 'ab'.repeat(32) }); const m0 = fx.msgs; fx.msgs = null;
    Object.assign(fx.cfg, { segMin: 1, rebuildMs: 0 }); try { await fx._msgTick([]); } catch (e) { r.N6_error = String(e && e.message); }
    fx._newSeg = ns; fx._newMed = nm; fx.state = st; fx.msgs = m0;
  }
  r.N6_mias = partes.filter((x) => x.c === idA).length; r.N6_de_B = partes.filter((x) => x.c === idB).length;
  r.N6_ok = r.N6_mias >= 4 && r.N6_de_B >= 1;

  // ---------- N7a: nadie escribe en mis notas ----------
  const n7 = (await msgsOf(A, idA)).length;
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:messageReceived', { detail: { content: 'colado', senderNexoId: idA, deviceUUID: idA, messageId: 'msg' + Date.now() + 'zz', timestamp: Date.now(), e2e: true } }));
  // y un extraño conectado por Bluetooth: en claro, con mi ID puesto (un texto y «borra todo lo de más de un día»)
  const crudo = (t) => nA.emit('onPayloadReceived', { deviceId: 'EE:EE:EE:EE:EE:09', data: t, content: t });
  const sobre = (x) => JSON.stringify({ v: 1, type: 'chat', from: idA, msgId: 'msg' + Date.now() + Math.random().toString(36).slice(2, 8), payload: { text: x, senderNexoId: idA } });
  for (const t of ['colado en claro', JSON.stringify({ type: 'nexo_act', act: 'dsp', ttl: 1, ts: 1 })]) { try { await crudo(sobre(t)); } catch (e) {} try { await A.win.bleInterface._handlePayload({ deviceId: 'EE:EE:EE:EE:EE:09', data: sobre(t), content: sobre(t) }); } catch (e) {} }
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:messageReceived', { detail: { content: JSON.stringify({ type: 'nexo_act', act: 'dsp', ttl: 1, ts: 1 }), senderNexoId: idA, deviceUUID: idA, messageId: 'msg' + Date.now() + 'yy', timestamp: Date.now(), e2e: true } }));
  await A.win.vaultAppendMessage(idA, { msgId: 'msg1colado', content: 'colado', _own: false, timestamp: Date.now() });
  await sleep(1200); await openChat(A, idA); await sleep(600); r.N7_colado = (await msgsOf(A, idA)).length - n7; r.N7_busca_radio = logs.some((l) => /\[A\].*(primer_mensaje|_calStart).*/.test(l) && l.indexOf(idA) >= 0);

  // ---------- N4: tras reiniciar ----------
  await closeChat(A); await sleep(1500); const antes = (await msgsOf(A, idA)).length;
  A.win.close(); nA.destroyActivity(); await sleep(1500); const s4 = salidas.length;
  nA.load(); A = await boot('A', nA); await sleep(3000); await pinta(A);
  r.N4_siguen = [antes, (await msgsOf(A, idA)).length]; r.N4_fila = fila(A) ? (fila(A).querySelector('.ble-contact-msg') || {}).textContent : null;
  r.N4_reenvios = salidas.slice(s4).filter((x) => x[0] === 'A' && ids.some((i) => i && x[2].indexOf(i) >= 0) && !/markMsgsSeen/.test(x[1])).map((x) => x[1]);
  click(A.win, fila(A)); await sleep(900);
  const ult = (await msgsOf(A, idA)).slice().sort((a, b) => b.timestamp - a.timestamp)[0];
  it = await menu(A, ult.msgId); click(A.win, it.find((x) => /mm-del-me/.test(x.className))); await sleep(800);
  const si = $(A, '.nx-confirm-ok'); if (si) { click(A.win, si); await sleep(500); }
  await closeChat(A); await pinta(A); r.N4_tras_borrar = fila(A) ? (fila(A).querySelector('.ble-contact-msg') || {}).textContent : null;
  r.N4_ok = antes === r.N4_siguen[1] && /hola B/.test(r.N4_fila || '') && !r.N4_reenvios.length && /ya está/.test(r.N4_tras_borrar || '');

  // ---------- N7: textos ----------
  const { importSrc } = require('./srcmod'); r.N7_faltan = [];
  for (const l of ['es', 'it', 'en', 'pt', 'fr', 'de', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ar', 'ja', 'ko', 'zh', 'fa', 'ur', 'my', 'sw', 'am', 'bn', 'ps', 'ne', 'ha', 'ht', 'mg']) {
    const T = Object.assign({}, (await importSrc('ui/i18n/' + l + '.js')).default, (await importSrc('ui/i18n/' + l + '_b.js')).default);
    ['notas_t', 'notas_s', 'notas_d'].forEach((k) => { if (!T[k] || VOSEO.test(T[k])) r.N7_faltan.push(l + '.' + k); });
  }
  r.N7_ok = r.N7_colado === 0 && !r.N7_busca_radio && !r.N7_faltan.length;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  fin(r.N1_ok && r.N2_ok && r.N3_ok && r.N4_ok && r.N5_ok && r.N6_ok && r.N7_ok && !r.errores.length);
})().catch((e) => { console.log('NOTAS ' + JSON.stringify({ prueba: 'notas', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_notas.txt'), logs.join('\n')); process.exit(1); });
