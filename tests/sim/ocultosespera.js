// F-22 tope y espera (22-12): lo OCULTO (eliminar para todos, editar, reaccionar) no caduca a las 24 h (ocultos24h.js), pero hay teléfonos con
// ~10 contactos ausentes desde hace semanas: sin tope ni espera se reintentaría en cada vuelta, para siempre. Desde 24 h, cada vuelta que no
// lo saca lo deja esperando 10 min → 1 h → 6 h → 24 h (guardado en el propio mensaje: sobrevive a cerrar la app); a los 3 días (dueño 25-12: «a 30 días no quiero nada») deja de salir
// solo. Si el contacto da señal de vida la espera se salta.
// Camino real (el de ocultos24h.js): A y B se conocen en persona, se corta el Bluetooth y hablan por internet (relés Nostr locales). B se va
// (sin red). A, sin red, elimina M1 para todos (reloj 25 h atrás), reacciona a M3 (reloj 4 días atrás). A reabre la app y
// vuelve la red; B sigue ausente. Cada vuelta de reenvío se espera a que TERMINE (hecho) y se cuenta con cuántos pendientes fue.
//  P1  la acción de 25 h entra en pocas vueltas (≤ 2) aunque haya muchas;   P2  tras cerrar y reabrir A, sigue esperando (0 vueltas con ella)
//  P3  mientras espera no cuenta como pendiente;   P4  cumplida la espera entra UNA vez más, y la siguiente espera es de 1 h
//  P5  una hora guardada muy en el futuro (reloj cambiado) se ignora: vuelve a intentarse
//  P6  B vuelve con la acción EN ESPERA: le llega en segundos desde que A lo ve en línea
//  P7  la de 4 días no sale ni con B presente, sigue guardada en A y se anota en el registro una vez por sesión
// Uso: node ocultosespera.js <dir_build>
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
async function boot(p) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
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
const TAG = 'OCULTOSESPERA';
const LOGF = path.join(__dirname, 'last_logs_ocultosespera.txt');
const PTAG = (p) => 'p=' + p.name + '_';
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((x) => x.muteTag(PTAG(p))); }
function online(p) { p.noNet = false; relays.forEach((x) => x.wakeTag(PTAG(p))); p.native.setNetwork('cell'); }
const HORAS25 = 25 * 3600 * 1000, DIAS4 = 4 * 24 * 3600 * 1000, MIN = 60 * 1000;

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
  const r = { prueba: 'ocultosespera', build: path.basename(buildDir) };
  const fin = async (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log(TAG + ' ' + JSON.stringify(r)); fs.writeFileSync(LOGF, logs.join('\n')); try { await r1.stop(); await r2.stop(); } catch (e) {} process.exit(ok ? 0 : 1); };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.error = 'no empareja'; return fin(false); }
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2000);
  radio.block(A.native, B.native);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  r.en_linea_por_internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  await sleep(500);
  const M1 = 'M1 secreto que se borra', M3 = 'M3 para reaccionar', NUEVO = 'NUEVO de ahora';
  const vB = () => B.win.vaultLoadMessages(idA), vA = () => A.win.vaultLoadMessages(idB);
  const enB = async (t) => (await vB()).find((m) => !m._own && m.content === t) || null;
  const idDe = (m) => m && (m.msgId || m.messageId);
  for (const t of [M1, M3]) { sendText(A, t); await waitFor(async () => !!(await enB(t)), 30000); }
  const b1 = await enB(M1), b3 = await enB(M3);
  if (!(b1 && b3)) { r.error = 'B no recibe los mensajes de partida'; return fin(false); }
  const id1 = idDe(b1), id3 = idDe(b3);
  await waitFor(async () => (await vA()).filter((m) => m._own && (idDe(m) === id1 || idDe(m) === id3) && /delivered|read/.test(m.status)).length === 2, 20000);
  // B se va (sin red) y A también se queda sin red mientras actúa
  offline(B); offline(A); await sleep(3000);
  const menu = async (id, sel) => {
    const el = A.win.document.querySelector('#messages-container .message[data-msg-id="' + id + '"]'); if (!el) return null;
    (el.querySelector('.msg-content') || el).dispatchEvent(new A.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    let it = null; await waitFor(() => !!(it = A.win.document.querySelector('#nexo-msg-menu ' + sel)), 3000); return it;
  };
  const accion = async (act, id) => (await vA()).find((m) => m._own && m.hidden === true && String(m.content).indexOf('"act":"' + act + '"') >= 0 && m.content.indexOf('"id":"' + id + '"') >= 0) || null;
  const conReloj = async (atras, fn) => { const real = A.win.Date.now; A.win.Date.now = function () { return real.call(A.win.Date) - atras; }; try { return await fn(); } finally { A.win.Date.now = real; } };
  await conReloj(HORAS25, async () => { click(A.win, await menu(id1, '.mm-del-all')); await waitFor(() => accion('del', id1), 8000); });
  await conReloj(DIAS4, async () => { click(A.win, await menu(id3, '.mm-react')); await waitFor(() => accion('react', id3), 8000); });
  await sleep(1500);
  const horas = (m) => { const x = /^msg_?(\d{13})/.exec(String(idDe(m))); return x ? Math.round((Date.now() - Number(x[1])) / 3600000) : 0; };
  const d0 = await accion('del', id1), re0 = await accion('react', id3);
  r.edades_h = [horas(d0), horas(re0)];
  if (!(d0 && re0 && r.edades_h[0] === 25 && r.edades_h[1] === 4 * 24)) { r.error = 'A no guardó las dos acciones ocultas con su edad'; return fin(false); }
  const idDel = idDe(d0), idReact = idDe(re0);
  // Vueltas de reenvío de A hacia B que encontraron algo pendiente y ningún camino: con cuántos pendientes iba cada una
  const vueltas = () => logs.map((l) => new RegExp('\\[A\\] log: \\[BLEInterface\\] (\\d+) pending para ' + idB + ': sin enlace ni ruta').exec(l)).filter(Boolean).map((m) => Number(m[1]));
  // Una vuelta más por la entrada que usan los avisos de la app (deslizar para actualizar, volver la red…): se espera a que EMPIECE y TERMINE.
  // Devuelve cuántos pendientes llevaba (0 = no intentó nada); null = no hubo vuelta
  let sinVuelta = 0;
  const vuelta = async () => {
    const run = () => { const m = A.win.bleInterface._resendRun; return !!(m && m.has(idB)); };
    await waitFor(() => !run(), 20000); await sleep(500); await waitFor(() => !run(), 20000);
    const n = vueltas().length; A.win.bleInterface._avisar(idB, 'tirar_refrescar');
    if (!run()) { sinVuelta++; return null; }
    if (await waitFor(() => !run(), 20000) === null) { sinVuelta++; return null; }
    await sleep(300); const v = vueltas().slice(n); return v.length ? Math.max.apply(null, v) : 0;
  };
  const reabrir = async () => { A.win.close(); A.native.destroyActivity(); await sleep(1500); A.native.load(); await boot(A); await openChatWith(A, ['B', 'A']); };
  // B lleva horas ausente de verdad: lo último que A le oyó por internet queda 1 h atrás (la app lo da por oído durante 5 min, y eso es señal de vida)
  const ausente = () => waitFor(() => { const n = A.win.bleInterface.net, p = n.peers.get(idB), h = Date.now() - 60 * MIN; if (p && p.lastRx > h) p.lastRx = h; return !n.oidoAhora(idB); }, 10000);
  await reabrir();
  relays.forEach((x) => { x.events.length = 0; }); // el aviso de presencia de B ya caducó en los relés (lleva horas fuera)
  online(A);
  r.A_con_red_s = await waitFor(() => A.win.bleInterface.net.online(), 60000);
  r.primera_vuelta_s = await waitFor(() => vueltas().length > 0, 30000);
  await ausente();
  r.vueltas_antes = vueltas(); r.vueltas_1 = [];
  for (let i = 0; i < 5; i++) r.vueltas_1.push(await vuelta());
  if (sinVuelta || r.A_con_red_s === null) { r.error = 'no hubo vueltas de reenvío que contar'; return fin(false); }
  const conOculto = (l) => l.filter((n) => n > 0).length;
  r.P1_pocos_intentos = conOculto(vueltas()) >= 1 && conOculto(vueltas()) <= 2;
  await sleep(1500);
  const n1 = vueltas().length;
  await reabrir();
  await waitFor(() => A.win.bleInterface.net.online(), 60000);
  await ausente();
  const v2 = []; for (let i = 0; i < 3; i++) v2.push(await vuelta());
  r.vueltas_2 = v2; r.vueltas_2_con_algo = vueltas().slice(n1);
  r.P2_espera_sobrevive_a_reabrir = !sinVuelta && conOculto(r.vueltas_2_con_algo) === 0;
  // El paso del tiempo: la hora del último intento guardada en el mensaje se lleva atrás (o muy adelante)
  const haceMin = (min) => A.win.vaultPatchMessage(idB, idDel, { ocultoT0: Date.now() - min * MIN });
  await haceMin(11); r.a_los_11_min = [await vuelta(), await vuelta()];
  await haceMin(50); r.a_los_50_min = await vuelta();
  r.P4_espera_crece = r.a_los_11_min[0] === 1 && r.a_los_11_min[1] === 0 && r.a_los_50_min === 0;
  await haceMin(-3 * 24 * 60); r.hora_en_el_futuro = [await vuelta(), await vuelta()];
  r.P5_hora_futura_se_ignora = r.hora_en_el_futuro[0] === 1 && r.hora_en_el_futuro[1] === 0;
  // ¿Se busca a B cada 30 s por lo pendiente (ble_relay._periodic)?
  const bi = A.win.bleInterface;
  const seBusca = async () => { bi._lostPeers.add(idB); return (await bi._lostPeersWithPending()).indexOf(idB) >= 0; };
  r.se_busca_en_espera = await seBusca();
  const t0 = (await accion('del', id1)).ocultoT0;
  await haceMin(25 * 60); r.se_busca_cumplida = await seBusca();
  await A.win.vaultPatchMessage(idB, idDel, { ocultoT0: t0 || 0 });
  r.P3_en_espera_no_es_pendiente = !r.se_busca_en_espera && r.se_busca_cumplida;
  // B vuelve con la acción en espera
  const borrado = async () => { const m = (await vB()).find((x) => idDe(x) === id1); return !!(m && m.deleted === true && m.content !== M1); };
  r.B_antes_borrado = await borrado();
  online(B);
  r.A_ve_a_B_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet', 90000);
  r.P6_borrado_llega_s = await waitFor(borrado, 20000);
  r.P6_al_volver_llega_en_segundos = r.A_ve_a_B_s !== null && !r.B_antes_borrado && r.P6_borrado_llega_s !== null;
  // con B presente y el camino probado (NUEVO llega), otra vuelta más: la de 4 días no sale
  sendText(A, NUEVO);
  r.nuevo_llega_s = await waitFor(async () => !!(await enB(NUEVO)), 30000);
  A.win.bleInterface._avisar(idB, 'tirar_refrescar'); await waitFor(() => !A.win.bleInterface._resendRun.has(idB), 20000); await sleep(1500);
  const m3 = (await vB()).find((x) => idDe(x) === id3), re1 = await accion('react', id3);
  const avisos = logs.filter((l) => l.indexOf(idReact) >= 0 && /3 días/.test(l));
  r.avisos_30_dias = avisos.length;
  r.P7_31_dias_no_sale = r.nuevo_llega_s !== null && !(m3 && m3.reactions && m3.reactions[idA]) && !!re1 && !/sent|delivered|read/.test(re1.status) && avisos.length === 2; // dos sesiones de A
  const conds = ['P1_pocos_intentos', 'P2_espera_sobrevive_a_reabrir', 'P3_en_espera_no_es_pendiente', 'P4_espera_crece', 'P5_hora_futura_se_ignora', 'P6_al_volver_llega_en_segundos', 'P7_31_dias_no_sale'];
  conds.forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k));
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
  return fin(r.en_linea_por_internet_s !== null && conds.every((k) => r[k] === true));
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
