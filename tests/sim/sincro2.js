// S2/S3 — SINCRONÍA IGUAL PARA TODO (dueño 02-12, docs/AREAS.md «Falta»; diseño en src/ui/ble_sync.js y docs/PLAN_CAPACIDAD_27-11.md §0):
// S1 ya comparaba los TEXTOS 1 a 1; los archivos y los mensajes de grupo perdidos no volvían nunca. Dos teléfonos por Bluetooth:
//   (1) A le manda a B una foto y B a A otra (entregadas); A crea un grupo con B y cada uno escribe uno;
//   (2) pérdidas: B pierde la foto de A y A la de B (S2, en los dos sentidos); B pierde el texto de grupo de A y A el de B (S3);
//       además B borra «para mí» un texto de grupo de A: ese NO debe volver;
//   (3) una sincronía (entrar al chat / deslizar abajo) → cada uno recupera lo suyo, UNA vez, la foto con su contenido entero, el
//       texto de grupo con su autor y en su lugar (hora del autor);
//       los avisos del grupo que cada teléfono pone a su manera («✅ Se unió al grupo») no viajan;
//   (4) otra sincronía enseguida con todo igual: ni un paquete «sd».
//   (5) SEGURIDAD (07-12): B, haciéndose el listo, le manda a A por el chat 1 a 1 un «gsy» con un mensaje con el nombre de A (A lo
//       guardaría como suyo y lo reenviaría a todos) y uno suyo legítimo con datos de adjunto con puntero local; y un historial («ghr»)
//       que A no pidió. Solo entra el suyo, sin el puntero; lo de «A» y el historial no pedido se descartan.
// Contraprueba con la build anterior (S1 solo): nada de eso vuelve.
// Uso: node sincro2.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const air = {};
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) { (air[this.name] = air[this.name] || []).push(String(chunk)); return orig.call(this, from, chunk, source); };
const logs = [];
const T0 = Date.now();
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${((Date.now() - T0) / 1000).toFixed(1)}s [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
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
const msgsOf = async (p, cid) => { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } };
const visible = async (p, cid) => (await msgsOf(p, cid)).filter((m) => !m.hidden);
const mkImg = (n, seed) => { const b = Buffer.alloc(n); let x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x & 255; } b[0] = 0xff; b[1] = 0xd8; return b.toString('base64'); };
const photosOf = async (p, cid) => (await visible(p, cid)).filter((m) => m.attachmentType === 'image' && m._own !== true); // las recibidas
const payloadOf = async (p, cid, id) => { const m = (await msgsOf(p, cid)).find((x) => (x.msgId || x.messageId) === id); if (!m) return null; const h = await p.win.vaultHydrateAttachments([m]); return (h && h[0] && h[0].attachmentPayload) || null; };
const grpWith = async (p, gid, re) => (await visible(p, gid)).filter((m) => re.test(String(m.content || m.text || '')));
const base = (id) => String(id || '').replace(/_[0-9a-z]{8}$/, '');

(async () => {
  const radio = new Radio();
  const nat = {}, P = {};
  ['A', 'B'].forEach((n, i) => { nat[n] = new NativePhone(n, Array(5).fill(n + n).join(':') + ':0' + (i + 1), Object.assign({}, opts)); radio.add(nat[n]); nat[n].load(); });
  P.A = await boot('A', nat.A); P.B = await boot('B', nat.B);
  const r = { prueba: 'sincro2', build: path.basename(buildDir) };
  P.B.win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { P.B.win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50));
  P.A.win.bleInterface.togglePanel(); r.empareja = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel(); await sleep(800);
  const idA = P.A.win.bleInterface.localNexoId.toLowerCase(), idB = P.B.win.bleInterface.localNexoId.toLowerCase();
  await openChat(P.A, idB); typeSend(P.A, 'hola B'); await sleep(300);
  r.texto_llega_s = await waitFor(async () => (await visible(P.B, idA)).some((m) => m.content === 'hola B'), 30000);
  // (1) fotos 1 a 1 en los dos sentidos
  const IMG_A = mkImg(20000, 7), IMG_B = mkImg(18000, 9);
  P.A.win.NEXO_sendAttachment('image', IMG_A, { format: 'jpeg', mime: 'image/jpeg' }, { contactId: idB });
  r.fotoA_llega_s = await waitFor(async () => (await photosOf(P.B, idA)).length === 1, 60000);
  await closeChat(P.A);
  await openChat(P.B, idA);
  P.B.win.NEXO_sendAttachment('image', IMG_B, { format: 'jpeg', mime: 'image/jpeg' }, { contactId: idA });
  r.fotoB_llega_s = await waitFor(async () => (await photosOf(P.A, idB)).length === 1, 60000);
  await closeChat(P.B);
  // grupo de A con B; un texto de cada uno y otro de A que B borrará «para mí»
  const gid = P.A.win.bleInterface.groups.create('Sincro', [idB]).id;
  P.A.win.NEXO_sendGroupText(gid, JSON.stringify({ type: 'nexo_txt', t: '👥 Creó el grupo «Sincro»' }), 'creó');
  r.grupo_s = await waitFor(() => !!P.B.win.bleInterface.groups.get(gid) && !P.B.win.bleInterface.groups.isInvited(gid), 60000);
  await sleep(1500);
  const sendG = async (p, t) => { p.win.NEXO_openGroupChat(gid); await sleep(600); typeSend(p, t); await sleep(300); await closeChat(p); };
  await sendG(P.A, 'G1 de A se pierde en B');
  r.G1_llega_s = await waitFor(async () => (await grpWith(P.B, gid, /G1 de A/)).length > 0, 30000);
  await sendG(P.B, 'G2 de B se pierde en A');
  r.G2_llega_s = await waitFor(async () => (await grpWith(P.A, gid, /G2 de B/)).length > 0, 30000);
  await sendG(P.A, 'G3 de A B lo borra');
  r.G3_llega_s = await waitFor(async () => (await grpWith(P.B, gid, /G3 de A/)).length > 0, 30000);
  await sleep(3000);
  // (2) las pérdidas
  const fA = ((await photosOf(P.B, idA))[0] || {}).msgId, fB = ((await photosOf(P.A, idB))[0] || {}).msgId;
  // F-80b (regla 5, dueño 23-12): un archivo ya entregado no se vuelve a mandar solo; sí el que quedó a medias en las últimas 24 h: las dos fotos están
  // en ✓ (sin ✓✓) en el teléfono de quien las mandó
  const aMedias = async (p, cid, f) => p.win.vaultSaveMessages(cid, (await msgsOf(p, cid)).map((m) => (m.msgId === f ? Object.assign({}, m, { status: 'sent' }) : m)));
  await aMedias(P.A, idB, fA); await aMedias(P.B, idA, fB);
  r.fotoA_estado = ((await msgsOf(P.A, idB)).find((m) => m.msgId === fA) || {}).status;
  await P.B.win.vaultSaveMessages(idA, (await msgsOf(P.B, idA)).filter((m) => m.msgId !== fA));
  await P.A.win.vaultSaveMessages(idB, (await msgsOf(P.A, idB)).filter((m) => m.msgId !== fB));
  const g1 = (await grpWith(P.B, gid, /G1 de A/))[0] || {}, g2 = (await grpWith(P.A, gid, /G2 de B/))[0] || {}, g3 = (await grpWith(P.B, gid, /G3 de A/))[0] || {};
  const g1ts = Number((/^gm(\d{13})/.exec(base(g1.msgId || g1.messageId)) || [])[1] || 0);
  await P.B.win.vaultSaveMessages(gid, (await msgsOf(P.B, gid)).filter((m) => (m.msgId || m.messageId) !== (g1.msgId || g1.messageId)));
  await P.A.win.vaultSaveMessages(gid, (await msgsOf(P.A, gid)).filter((m) => (m.msgId || m.messageId) !== (g2.msgId || g2.messageId)));
  await P.B.win.vaultDeleteMessage(gid, g3.msgId || g3.messageId);
  await sleep(500);
  r.perdidas_dbg = [!!fA, !!fB, !!g1.content, !!g2.content, !!g3.content, (await photosOf(P.B, idA)).length, (await photosOf(P.A, idB)).length, (await grpWith(P.B, gid, /G1 de A/)).length, (await grpWith(P.A, gid, /G2 de B/)).length, (await grpWith(P.B, gid, /G3 de A/)).length].join(',');
  r.perdidas_hechas = !!fA && !!fB && !!g1.content && !!g2.content && !!g3.content && !(await photosOf(P.B, idA)).length && !(await photosOf(P.A, idB)).length &&
    !(await grpWith(P.B, gid, /G1 de A/)).length && !(await grpWith(P.A, gid, /G2 de B/)).length && !(await grpWith(P.B, gid, /G3 de A/)).length;
  // (3) una sincronía (los dos lados piden a la vez, como al entrar los dos al chat)
  const sd = () => (air.A || []).concat(air.B || []).filter((c) => /"t":"sd"/.test(c)).length;
  const sync = () => { const bi = P.A.win.bleInterface; bi.ackSystem.sendSessionSync(bi._resolveDeviceIdForNexoId(idB), idB); };
  const syncB = () => { const bi = P.B.win.bleInterface; bi.ackSystem.sendSessionSync(bi._resolveDeviceIdForNexoId(idA), idA); };
  const unread0 = (P.B.win.bleInterface.groups.get(gid) || {}).unreadCount || 0;
  // los avisos del grupo que cada teléfono pone o calla a su manera («✅ Se unió al grupo»: el que entra no guarda el suyo) no viajan
  const nUnio = async () => (await grpWith(P.A, gid, /Se unió/)).length + '/' + (await grpWith(P.B, gid, /Se unió/)).length, unio0 = await nUnio();
  sync(); setTimeout(syncB, 300);
  r.S2_B_recupera_foto_s = await waitFor(async () => (await photosOf(P.B, idA)).length > 0, 60000);
  r.S2_A_recupera_foto_s = await waitFor(async () => (await photosOf(P.A, idB)).length > 0, 60000);
  r.S3_B_recupera_G1_s = await waitFor(async () => (await grpWith(P.B, gid, /G1 de A/)).length > 0, 60000);
  r.S3_A_recupera_G2_s = await waitFor(async () => (await grpWith(P.A, gid, /G2 de B/)).length > 0, 30000);
  await sleep(5000);
  r.foto_una_vez = (await photosOf(P.B, idA)).length === 1 && (await photosOf(P.A, idB)).length === 1;
  r.foto_contenido_entero = (await payloadOf(P.B, idA, fA)) === IMG_A && (await payloadOf(P.A, idB, fB)) === IMG_B;
  r.foto_mismo_id = ((await photosOf(P.B, idA))[0] || {}).msgId === fA;
  const g1b = await grpWith(P.B, gid, /G1 de A/), g2a = await grpWith(P.A, gid, /G2 de B/);
  r.grupo_una_vez = g1b.length === 1 && g2a.length === 1;
  r.G1_autor = !!g1b[0] && g1b[0]._own !== true && String(g1b[0].senderNexoId || '').toLowerCase() === idA;
  r.G1_hora_del_autor = !!g1b[0] && !!g1ts && Number(g1b[0].timestamp) === g1ts;
  r.G1_mismo_id = !!g1b[0] && (g1b[0].msgId || g1b[0].messageId) === (g1.msgId || g1.messageId);
  if (process.env.DBG) for (const p of [P.A, P.B]) console.log(p.name, JSON.stringify((await msgsOf(p, gid)).map((m) => [m.msgId || m.messageId, m.hidden ? 'H' : '', m.syncBy || '', String(m.content).substring(0, 40), m.timestamp])));
  r.G3_borrado_no_vuelve = !(await grpWith(P.B, gid, /G3 de A/)).length;
  r.avisos_grupo_no_viajan = (await nUnio()) === unio0;
  r.grupo_sin_no_leidos = ((P.B.win.bleInterface.groups.get(gid) || {}).unreadCount || 0) === unread0;
  // (4) todo igual: ni un «sd»
  await sleep(20000); // la comparación anterior cuenta como «en marcha» 20 s (ble_sync._syncStart)
  const sd1 = sd(); sync(); await sleep(6000);
  r.igual_sin_sd = sd() - sd1 === 0;
  // (5) suplantación
  const now5 = Date.now(), idFalso = 'gm' + now5 + 'f4ls0a', idLegit = 'gm' + (now5 + 1) + 'l3g1tb', idHist = 'gm' + (now5 + 2) + 'h1st0b';
  const gsy = { type: 'nexo_act', act: 'gsy', g: gid, it: [{ i: idFalso, f: idA, ts: now5, c: 'FALSO con el nombre de A' }, { i: idLegit, f: idB, ts: now5 + 1, c: 'G4 legítimo de B', am: { blobPtr: 'secreto', caption: 'x' } }] };
  const ghr = { type: 'nexo_act', act: 'ghr', g: gid, p: 1, n: 1, it: [{ i: idHist, f: idB, ts: now5 + 2, c: 'HISTORIAL no pedido' }] };
  await P.B.win.bleInterface.sendChatMessage(idA, JSON.stringify(gsy), 'msg_' + now5 + '_gsy').catch(() => {});
  await sleep(300);
  await P.B.win.bleInterface.sendChatMessage(idA, JSON.stringify(ghr), 'msg_' + (now5 + 3) + '_ghr').catch(() => {});
  r.S5_legitimo_entra_s = await waitFor(async () => (await grpWith(P.A, gid, /G4 legítimo de B/)).length > 0, 30000);
  await sleep(3000);
  const g4 = (await grpWith(P.A, gid, /G4 legítimo de B/))[0] || {};
  r.S5_legitimo_de_B = g4._own !== true && String(g4.senderNexoId || '').toLowerCase() === idB;
  r.S5_sin_puntero_local = !!g4.content && !(g4.attachmentMeta && g4.attachmentMeta.blobPtr);
  r.S5_falso_como_A_fuera = !(await grpWith(P.A, gid, /FALSO con el nombre/)).length;
  r.S5_historial_no_pedido_fuera = !(await grpWith(P.A, gid, /HISTORIAL no pedido/)).length;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.empareja && r.perdidas_hechas && r.S2_B_recupera_foto_s != null && r.S2_A_recupera_foto_s != null && r.foto_una_vez && r.foto_contenido_entero && r.foto_mismo_id &&
    r.S3_B_recupera_G1_s != null && r.S3_A_recupera_G2_s != null && r.grupo_una_vez && r.G1_autor && r.G1_hora_del_autor && r.G1_mismo_id && r.G3_borrado_no_vuelve &&
    r.grupo_sin_no_leidos && r.avisos_grupo_no_viajan && r.igual_sin_sd && r.S5_legitimo_entra_s != null && r.S5_legitimo_de_B &&
    r.S5_sin_puntero_local && r.S5_falso_como_A_fuera && r.S5_historial_no_pedido_fuera && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('SINCRO2 ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_sincro2.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('SINCRO2 ' + JSON.stringify({ prueba: 'sincro2', resultado: 'FALLO', error: String(e && e.message) })); fs.writeFileSync(path.join(__dirname, 'last_logs_sincro2.txt'), logs.join('\n')); process.exit(1); });
