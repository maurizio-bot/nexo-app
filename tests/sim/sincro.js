// S1 — SINCRONÍA DE CHATS POR TRAMOS (dueño 27-11 y 01-12, docs/PLAN_CAPACIDAD_27-11.md §0; src/ui/ble_sync.js).
// La de antes («ss»/«sr») solo reenviaba MIS textos sin ✓✓ y con número mayor que el último del otro: lo que el otro tenía con ✓✓ y
// perdió (Katy y Austin, HONOR) o lo que perdí yo NO volvía nunca. Dos teléfonos por Bluetooth con 3+3 textos entregados:
//   (1) B pierde un texto de A ya entregado (y el cuadre del diagnóstico de cada autor lo marca como PERDIDO comprobado, 01-12); A pierde uno de B (en los dos sentidos); B borra «para mí» otro texto de A;
//   (2) una sincronía (la de entrar al chat o deslizar abajo) → A vuelve a tener el de B y B el de A, cada uno UNA vez, en su lugar
//       (con la hora de quien lo escribió, no al final); el borrado a propósito NO vuelve;
//   (3) otra sincronía con todo igual: ni un paquete «sd» (solo el resumen en el «ss»/«sr»).
// Contraprueba con la build anterior: los perdidos no vuelven.
// Uso: node sincro.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k)); if (!a) return d; const v = a.split('=')[1]; return v === undefined ? true : Number(v); };
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: arg('io-delay', 0), asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
// Lo que recibe cada teléfono por radio
const air = {};
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) { (air[this.name] = air[this.name] || []).push(String(chunk)); return orig.call(this, from, chunk, source); };
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
// Pulsa el "+" de la fila del teléfono `name` en "dispositivos nuevos" (puede haber otros listados)
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
const status = (p, text) => { const el = Array.from(p.win.document.querySelectorAll('#messages-container .message.own')).find((m) => m.textContent.indexOf(text) >= 0); const s = el && el.querySelector('.msg-status'); return s ? s.className.replace('msg-status status-', '') : null; };
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }

(async () => {
  const radio = new Radio();
  const names = ['A', 'B'];
  const nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, Array(5).fill(n + n).join(':') + ':0' + (i + 1), opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].win.bleInterface.localNexoId;
  const r = { prueba: 'sincro', build: path.basename(buildDir) };
  P.A.win.bleInterface.togglePanel(); r.empareja = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel(); await sleep(800);
  const idA = id('A'), idB = id('B');
  const has = async (p, cid, t) => (await p.win.vaultLoadMessages(cid)).filter((m) => (m.content || m.text) === t);
  const sendAndWait = async (p, other, cid, t) => { await sendText(p, t); return waitFor(async () => (await has(other, cid, t)).length > 0, 30000); };
  await openChatWith(P.A, 'B');
  for (const t of ['A0 hola', 'A1 se pierde en B', 'A2 B lo borra']) r['llega_' + t.substring(0, 2)] = await sendAndWait(P.A, P.B, idA, t);
  await closeChat(P.A);
  await openChatWith(P.B, 'A');
  for (const t of ['B0 hola', 'B1 se pierde en A', 'B2 ok']) r['llega_' + t.substring(0, 2)] = await sendAndWait(P.B, P.A, idB, t);
  await closeChat(P.B);
  await sleep(3000);
  const cB = P.A.win.vaultLoadContacts().find((c) => c.nexoId.toLowerCase() === idB.toLowerCase()) || {};
  r.pareja_con_clave = cB.proto === 2 && !!cB.publicKey;
  // (1) las pérdidas
  const a1 = (await has(P.B, idA, 'A1 se pierde en B'))[0] || {};
  const a1id = a1.msgId, a1ts = Number((/^msg_?(\d{13})/.exec(a1id || '') || [])[1] || 0);
  await P.B.win.vaultSaveMessages(idA, (await P.B.win.vaultLoadMessages(idA)).filter((m) => m.msgId !== a1id));
  const b1id = ((await has(P.A, idB, 'B1 se pierde en A'))[0] || {}).msgId;
  await P.A.win.vaultSaveMessages(idB, (await P.A.win.vaultLoadMessages(idB)).filter((m) => m.msgId !== b1id));
  const a2id = ((await has(P.B, idA, 'A2 B lo borra'))[0] || {}).msgId;
  await P.B.win.vaultDeleteMessage(idA, a2id);
  // 02-12 (dueño, diag. vivo↔S24↔tablet 3205): una pérdida VIEJA (de hace días, de versiones anteriores) se recupera igual pero
  // SIN alarma (sin síntoma ni diagnóstico automático); solo cuenta aparte como «viejos recuperados»
  const tpl = ((await has(P.A, idB, 'A0 hola'))[0]) || {};
  const oldTs = Date.now() - 5 * 86400000, oldId = 'msg' + oldTs + 'viejo9x';
  await P.A.win.vaultSaveMessages(idB, (await P.A.win.vaultLoadMessages(idB)).concat([Object.assign({}, tpl, { msgId: oldId, id: oldId, content: 'A9 viejo', text: 'A9 viejo', timestamp: oldTs, status: 'read' })]));
  await sleep(500);
  r.perdidas_hechas = !!a1id && !!b1id && !!a2id && !(await has(P.B, idA, 'A1 se pierde en B')).length && !(await has(P.A, idB, 'B1 se pierde en A')).length;
  // (2) una sincronía (la de entrar al chat / deslizar abajo)
  if (process.env.DBG) names.forEach((n) => P[n].win.addEventListener('nexo:ble:messageReceived', (e) => logs.push('EVT [' + n + '] ' + JSON.stringify(e.detail).substring(0, 200))));
  const sd = () => (air.A || []).concat(air.B || []).filter((c) => /"t":"sd"/.test(c)).length;
  const sd0 = sd();
  const sync = () => { const bi = P.A.win.bleInterface; bi.ackSystem.sendSessionSync(bi._resolveDeviceIdForNexoId(idB), idB); };
  // 02-12 (diag. S23↔S24 3204 21:40: las dos apps entran al chat a la vez y la sincronía corre dos veces en 1 s: reenviaba lo mismo dos
  // veces y el cuadre contaba la pérdida doble, 12+9+7): los DOS lados piden a la vez
  const syncB = () => { const bi = P.B.win.bleInterface; bi.ackSystem.sendSessionSync(bi._resolveDeviceIdForNexoId(idA), idA); };
  sync(); syncB(); setTimeout(sync, 300); setTimeout(syncB, 350); setTimeout(sync, 700);
  r.B_recupera_A1_s = await waitFor(async () => (await has(P.B, idA, 'A1 se pierde en B')).length > 0, 30000);
  r.A_recupera_B1_s = await waitFor(async () => (await has(P.A, idB, 'B1 se pierde en A')).length > 0, 30000);
  // F-80b (regla 4): sale primero lo más reciente; el de hace 5 días va detrás y llega unos segundos después: se espera a que llegue
  await waitFor(async () => (await has(P.B, idA, 'A9 viejo')).length > 0, 30000);
  await sleep(4000);
  r.paquetes_sd = sd() - sd0;
  r.A_reenvios_sync = logs.filter((l) => /\[A\].*\[SYNC\].*le reenvío \d+/.test(l)).reduce((a, l) => a + Number(/le reenvío (\d+)/.exec(l)[1]), 0);
  // 02-12 (dueño: aviso y «mensaje nuevo» en la lista de lo que la sincronía recupera, que al abrir el chat estaba arriba, en su fecha): callado
  { const u = (P.B.win.bleInterface.unreadSummary() || []).find((x) => String(x.chatId || "").toLowerCase() === idA.toLowerCase()); r.B_sin_no_leidos_por_recuperado = !u || !u.count; }
  r.A1_una_vez = (await has(P.B, idA, 'A1 se pierde en B')).length === 1;
  r.B1_una_vez = (await has(P.A, idB, 'B1 se pierde en A')).length === 1;
  const a1b = (await has(P.B, idA, 'A1 se pierde en B'))[0] || {};
  r.A1_hora_del_autor = !!a1ts && a1b.timestamp === a1ts;
  const a0b = ((await has(P.B, idA, 'A0 hola'))[0] || {}).timestamp || 0, b0b = ((await has(P.B, idA, 'B0 hola'))[0] || {}).timestamp || 0;
  r.A1_en_su_lugar = !!a1b.timestamp && a1b.timestamp >= a0b && (!b0b || a1b.timestamp < b0b);
  r.A2_borrado_no_vuelve = !(await has(P.B, idA, 'A2 B lo borra')).length;
  // (2b) 01-12, diagnóstico de transporte (diag_cuadre.js): cada AUTOR ve su pérdida comprobada en el cuadre, con el síntoma
  const cuad = (p) => { const t = String(p.win.NEXO_diagText()); const i = t.indexOf('CUADRE DE HOY'); return i < 0 ? '' : t.substring(i, t.indexOf('\n', t.indexOf('\n', i) + 1)); };
  const cA = cuad(P.A), cBq = cuad(P.B);
  if (process.env.DBG) console.log(cA + '\n' + cBq);
  r.cuadre_A_perdido = /⚠/.test(cA) && /PERDIDOS comprobados 1 ⚠/.test(cA) && /salieron 3 · ✓✓ 3/.test(cA) && /llegaron 4/.test(cA);
  r.cuadre_B_perdido = /PERDIDOS comprobados 1 ⚠/.test(cBq);
  r.cuadre_A_tiempo = (cA.match(/texto hasta ✓✓ \(media\): [^·\n]+/) || [''])[0]; // 04-12: calidad por contacto (CALIDAD_CAMINOS §6 hueco 3)
  r.B_recupera_viejo = (await has(P.B, idA, 'A9 viejo')).length === 1;
  r.cuadre_A_viejo_sin_alarma = /viejos recuperados 1 /.test(cA) && /PERDIDOS comprobados 1 ⚠/.test(cA);
  r.faltaban_una_vez = /me faltaban 1 /.test(cA) && /me faltaban 2 /.test(cBq); // B: A1 y el viejo A9
  r.sintoma_perdido = logs.some((l) => /\[A\].*\[AUTODIAG\] síntoma «perdido_recuperado»/.test(l)) || logs.some((l) => /\[A\].*\[CUADRE\] PÉRDIDA comprobada/.test(l));
  // 02-12 (dueño, S24 3204: «veo el aviso y en la lista de chats el mensaje nuevo, pero al entrar al chat no hay nada»): tras la sincronía,
  // B abre el chat de A en pantalla, A manda uno nuevo y todo se ve
  await openChatWith(P.B, 'A');
  await sleep(2500);
  const burb = () => P.B.win.document.querySelectorAll('.message[data-msg-id]').length;
  r.B_burbujas_al_abrir = burb();
  await openChatWith(P.A, 'B'); await sendText(P.A, 'A3 nuevo tras sincronía');
  await sleep(4000);
  r.B_burbujas_tras_nuevo = burb();
  r.B_ve_nuevo = /A3 nuevo tras sincronía/.test(P.B.win.document.body.textContent);
  // (3) todo igual: solo el resumen
  const sd1 = sd(); sync(); await sleep(6000);
  r.igual_sin_sd = sd() - sd1 === 0;
  // (4) 04-12 (diag. S23 3213: «pendientes 8, el más viejo 47 h» con el chat IGUAL): A perdió el ✓✓ de un texto que B SÍ tiene → la
  //     sincronía (todo igual, respuesta firmada de B) lo demuestra y A lo pasa a ✓✓ (antes quedaba con una sola ✓ para siempre)
  {
    const a0 = ((await has(P.A, idB, 'A0 hola'))[0]) || {};
    await P.A.win.vaultSaveMessages(idB, (await P.A.win.vaultLoadMessages(idB)).map((m) => (m.msgId === a0.msgId ? Object.assign({}, m, { status: 'sent' }) : m)));
    await sleep(300);
    r.A0_sin_dobleck_antes = ((await has(P.A, idB, 'A0 hola'))[0] || {}).status === 'sent';
    await sleep(15000); // la comparación anterior con B (rol A) cuenta como «en marcha» 20 s (ble_sync._syncStart)
    sync(); await sleep(5000);
    r.A0_dobleck_por_sincronia = ((await has(P.A, idB, 'A0 hola'))[0] || {}).status === 'delivered';
  }
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.pareja_con_clave && r.perdidas_hechas && r.B_recupera_A1_s != null && r.A_recupera_B1_s != null && r.A1_una_vez && r.B1_una_vez &&
    r.A1_hora_del_autor && r.A1_en_su_lugar && r.A2_borrado_no_vuelve && r.igual_sin_sd && r.paquetes_sd > 0 && !r.errores.length &&
    r.cuadre_A_perdido && r.cuadre_B_perdido && /^texto hasta ✓✓ \(media\): \S+ [\d,]+ s \(máx [\d,]+/.test(r.cuadre_A_tiempo) && r.sintoma_perdido && r.A_reenvios_sync === 2 && r.B_recupera_viejo && r.cuadre_A_viejo_sin_alarma && r.B_sin_no_leidos_por_recuperado && r.faltaban_una_vez && r.A0_sin_dobleck_antes && r.A0_dobleck_por_sincronia;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('SINCRO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_sincro.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('SINCRO ' + JSON.stringify({ prueba: 'sincro', resultado: 'FALLO', error: String(e && e.message) })); fs.writeFileSync(path.join(__dirname, 'last_logs_sincro.txt'), logs.join('\n')); process.exit(1); });
