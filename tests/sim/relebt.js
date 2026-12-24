// 13-12 (orden del coordinador 15:05, diagnóstico 13:46 nx1e50c95d; diseño APROBADO 15:33): msg1796356543487o90v78xcv a …c283 —
// «[ChatStream] Texto ya guardado en un relé: no reenvío»— 46 h sin ✓✓ aunque había Bluetooth listo con ese contacto. Causa raíz: un
// texto con solo el ✓ del relé queda 'sent'; la cola de pendientes (_isResendable / vaultGetPendingMessages) excluye 'sent' y el flujo
// por internet se rinde sin republicar; pasarlo al camino directo que aparece dependía SOLO de la sincronía del otro (ss/sr por seq
// salta huecos si el otro ya tiene un seq mayor; S1 pide su app despierta, versión y firma). Como Briar/Bramble (reofrece lo no
// confirmado en cada conexión nueva por cualquier transporte, con retroceso), al quedar listo un enlace DIRECTO lo propio en 'sent'
// sin ✓✓ sale una vez por él (callado, mapa _syncResent, nunca a relés).
// R1: hueco — A tiene M1 'sent' (✓ del relé) y M2 entregado con seq mayor; B tiene M2 y no M1; B sin S1 (versión vieja) → al volver el
//     Bluetooth, M1 llega a B y A ve ✓✓, sin sobres nuevos a relés.
// R2: B YA tenía M3 (por el relé) pero su ✓✓ se perdió → tras el enlace, A ve ✓✓ y B guarda una sola copia.
// R3 (5.ª condición, coordinador 15:40): lo editado sale como está HOY en el almacén (B recibe el texto nuevo, no el de antes).
// R4 (caso (d) de amedias.js, condición 3; contraprueba): un archivo propio 'sending' que quedó a medias (ya no está en vuelo: app
//     reiniciada) se reanuda desde el GANCHO de enlace listo (capa de envío), sin que nadie arme el informe de diagnóstico: llega a B y A ve ✓✓.
// C1 (contraprueba): un mensaje ya con ✓✓ en A no sale otra vez.
// C5 (5.ª condición): 'sent' sin ✓✓ borrado para todos, o temporal vencido → 0 envíos al subir el Bluetooth.
// R5 (F-1): lo que no llegó a salir (el enlace se cortó) no gasta la espera entre reenvíos: sale al volver el enlace.
// Uso: node relebt.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(400); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const idOf = (m) => m.msgId || m.messageId;

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const biA = A.win.bleInterface, biB = B.win.bleInterface;
  const idA = biA.localNexoId.toLowerCase(), idB = biB.localNexoId.toLowerCase();
  const r = { prueba: 'relebt', build: path.basename(buildDir) };

  // Emparejar por Bluetooth y fijar la sesión con un texto en cada sentido
  biA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) { console.log('RELEBT ' + JSON.stringify({ prueba: 'relebt', resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) biA.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B');
  r.emparejados = (await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000)) !== null;
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2500);
  const base = (await A.win.vaultLoadMessages(idB)).find((m) => m.content === 'hola B');
  const baseB = (await B.win.vaultLoadMessages(idA)).find((m) => m.content === 'hola B');
  r.base_entregada = !!base && !!baseB;

  // B fuera de alcance de Bluetooth (y sin internet: este simulacro no tiene relés)
  radio.block(nA, nB);
  await waitFor(() => !biA._bleReadyFor(idB), 15000);
  r.B_fuera = !biA._bleReadyFor(idB);
  // B «versión vieja»: sin la sincronía por tramos S1 (la única que hoy compara huellas)
  try { biB.ackSystem._syncStart = function () {}; biA.ackSystem._syncStart = function () {}; } catch (e) {}

  const now = Date.now(), s0 = (typeof base.seq === 'number' ? base.seq : 0);
  const mk = (id, txt, st, seq, ts0) => Object.assign({}, base, { msgId: id, messageId: id, id: id, content: txt, text: txt, status: st, seq: seq, timestamp: ts0, _own: true });
  const M1 = 'msg' + (now - 300000) + 'relebt1', M2 = 'msg' + (now - 240000) + 'relebt2', M3 = 'msg' + (now - 200000) + 'relebt3', M4 = 'msg' + (now - 180000) + 'relebt4';
  // A: M1 con solo el ✓ del relé; M2 entregado (seq mayor); M3 con ✓ del relé que B YA tiene; M4 ya con ✓✓ (contraprueba)
  await A.win.vaultAppendMessage(idB, mk(M1, 'por el relé 1', 'sent', s0 + 1, now - 300000));
  await A.win.vaultAppendMessage(idB, mk(M2, 'entregado 2', 'delivered', s0 + 2, now - 240000));
  await A.win.vaultAppendMessage(idB, mk(M3, 'ya lo tiene 3', 'sent', s0 + 3, now - 200000));
  await A.win.vaultAppendMessage(idB, mk(M4, 'con doble 4', 'delivered', s0 + 4, now - 180000));
  const rx = (id, txt, seq, ts0) => Object.assign({}, baseB, { msgId: id, messageId: id, id: id, content: txt, text: txt, seq: seq, timestamp: ts0 });
  // 5.ª condición: M5 borrado para todos, M6 temporal vencido (chat con 24 h desde hace 26 h, escrito hace 25 h), M7 editado
  const M5 = 'msg' + (now - 170000) + 'relebt5', M6 = 'msg' + (now - 25 * 3600000) + 'relebt6', M7 = 'msg' + (now - 160000) + 'relebt7';
  try { A.win.localStorage.setItem('nexo_disappear', JSON.stringify({ [idB]: { ttl: 86400000, ts: now - 26 * 3600000, by: idA } })); } catch (e) {}
  await A.win.vaultAppendMessage(idB, Object.assign(mk(M5, '', 'sent', s0 + 5, now - 170000), { deleted: true }));
  await A.win.vaultAppendMessage(idB, mk(M6, 'temporal 6', 'sent', s0 - 1, now - 25 * 3600000));
  await A.win.vaultAppendMessage(idB, Object.assign(mk(M7, 'editado 7 nuevo', 'sent', s0 + 6, now - 160000), { edited: true }));
  await B.win.vaultAppendMessage(idA, rx(M2, 'entregado 2', s0 + 2, now - 240000));
  await B.win.vaultAppendMessage(idA, rx(M3, 'ya lo tiene 3', s0 + 3, now - 200000));
  await B.win.vaultAppendMessage(idA, rx(M4, 'con doble 4', s0 + 4, now - 180000));

  // Cuántas veces sale cada id de A hacia B (cualquier camino) desde aquí
  const outs = {};
  const AS = biA.ackSystem;
  const oSWR = AS.sendWithRetry.bind(AS), oSCM = AS.sendChunkedMessage.bind(AS);
  AS.sendWithRetry = function (d, txt, mid) { outs[mid] = (outs[mid] || 0) + 1; return oSWR.apply(null, arguments); };
  AS.sendChunkedMessage = function (d, txt, o, mid) { outs[mid] = (outs[mid] || 0) + 1; return oSCM.apply(null, arguments); };
  let relays = 0;
  try { const n = biA.net; if (n && typeof n.publish === 'function') { const op = n.publish.bind(n); n.publish = function () { relays++; return op.apply(null, arguments); }; } } catch (e) {}

  // Vuelve el Bluetooth
  radio.unblock(nA, nB);
  try { biA.openChat(idB); } catch (e) {}
  r.bt_de_nuevo = (await waitFor(() => !!biA._bleReadyFor(idB), 45000)) !== null;
  const stA = async (id) => ((await A.win.vaultLoadMessages(idB)).find((m) => idOf(m) === id) || {}).status;
  const hasB = async (id) => (await B.win.vaultLoadMessages(idA)).filter((m) => idOf(m) === id).length;
  // R1: M1 (hueco de seq, sin S1) llega a B y A ve ✓✓
  r.R1_llega_a_B = (await waitFor(async () => (await hasB(M1)) === 1, 60000)) !== null;
  r.R1_A_ve_doble = (await waitFor(async () => /delivered|read/.test(String(await stA(M1))), 20000)) !== null;
  // R2: M3 (B ya lo tenía) → A ve ✓✓ y B guarda una sola copia
  r.R2_A_ve_doble = (await waitFor(async () => /delivered|read/.test(String(await stA(M3))), 30000)) !== null;
  r.R2_una_copia = (await hasB(M3)) === 1;
  // R3: el editado llega con el texto de hoy
  r.R3_editado_como_hoy = (await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => idOf(m) === M7 && m.content === 'editado 7 nuevo'), 30000)) !== null;
  // R4: el archivo a medias se reanuda desde el gancho de enlace. Va con el enlace ya ASENTADO (tras R1–R3): justo al volver, el simulador
  // a veces tira una de las dos conexiones cruzadas y un archivo que salía en ese instante se queda en «cola llena» hasta su reintento
  // automático (falla aparte, anotada para la Cola; no es de este paquete). Se llama lo mismo que llama el gancho de enlace listo
  // (ble_links → _resendPendingMessages); nadie arma el informe de diagnóstico.
  const F1 = 'msg' + (Date.now() - 150000) + 'relebtf', fb64 = Buffer.from('x'.repeat(3000)).toString('base64');
  await A.win.vaultAppendMessage(idB, Object.assign(mk(F1, JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: fb64, meta: { name: 'r.bin', size: 3000 } }), 'sending', s0 + 7, Date.now() - 150000),
    { attachmentType: 'file', attachmentPayload: fb64, attachmentMeta: { name: 'r.bin', size: 3000 } }));
  r.R4_sin_vuelo = !biA._isMsgInFlight(F1);
  try { biA._resendPendingMessages(idB); } catch (e) {}
  r.R4_archivo_llega_a_B = (await waitFor(async () => (await hasB(F1)) === 1, 60000)) !== null;
  r.R4_A_ve_doble = (await waitFor(async () => /delivered|read/.test(String(await stA(F1))), 20000)) !== null;
  await sleep(3000);
  // Contrapruebas
  r.C5_borrado_no_sale = !outs[M5] && (await hasB(M5)) === 0;
  r.C5_temporal_vencido_no_sale = !outs[M6] && (await hasB(M6)) === 0;
  r.C1_con_doble_no_sale = !outs[M4];
  r.C2_una_salida_por_id = !Object.keys(outs).some((k) => outs[k] > 1);
  r.C3_nada_a_reles = relays === 0;
  r.C4_M1_no_baja_a_pendiente = !/pending|sending|failed/.test(String(await stA(M1)));
  // R5 (F-1): el enlace se corta justo cuando M8 iba a salir: no salió nada, así que no gasta su espera (1 min, 2, 4… hasta 30). Al volver el
  // enlace sale enseguida, sin esperar a que pase el minuto contado desde un envío que no hubo
  const M8 = 'msg' + (Date.now() - 140000) + 'relebt8'; let t8 = 0, fin8 = null, t8b = 0;
  radio.block(nA, nB); await waitFor(() => !biA._bleReadyFor(idB), 15000);
  await A.win.vaultAppendMessage(idB, mk(M8, 'se cortó al salir 8', 'sent', s0 + 8, Date.now() - 140000));
  const oSWR2 = AS.sendWithRetry;
  AS.sendWithRetry = function (d, txt, mid) {
    if (mid !== M8) return oSWR2.apply(null, arguments);
    if (t8) { t8b = t8b || Date.now(); return oSWR2.apply(null, arguments); }
    t8 = Date.now(); radio.block(nA, nB); // el corte
    const p = oSWR2.apply(null, arguments); p.then(() => { fin8 = 'salió'; }, (e) => { fin8 = String((e && e.code) || (e && e.message)); }); return p;
  };
  radio.unblock(nA, nB);
  r.R5_iba_a_salir = (await waitFor(() => !!t8, 60000)) !== null;
  r.R5_no_salio = (await waitFor(() => fin8 !== null, 50000)) !== null && fin8 !== 'salió' && (await hasB(M8)) === 0;
  r.motivo8 = fin8; r.fallo_tras_s = Math.round((Date.now() - t8) / 1000);
  await sleep(500); radio.unblock(nA, nB);
  r.R5_llega_a_B = (await waitFor(async () => (await hasB(M8)) === 1, 90000)) !== null;
  r.segunda_salida_s = t8b ? Math.round((t8b - t8) / 1000) : null;
  r.R5_sin_gastar_espera = !!t8b && t8b - t8 < 58000;
  r.salidas = outs;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|Assembly timeout|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = Object.keys(r).filter((k) => /^(R\d|C\d|emparejados|base_|B_fuera|bt_de)/.test(k)).every((k) => r[k] === true) && r.errores.length === 0;
  r.resultado = ok ? 'OK' : 'FALLO';
  if (!ok) fs.writeFileSync(path.join(__dirname, 'relebt.log'), logs.join('\n'));
  console.log('RELEBT ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('RELEBT FALLO:', e && e.stack); process.exit(1); });
