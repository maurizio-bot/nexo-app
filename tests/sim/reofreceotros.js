// F-21, el resto (dueño 22-12): «cuando un mensaje nuevo llega (✓✓), los anteriores que no llegaron se mandan solos» vale también para las FOTOS y
// AUDIOS y para los mensajes de GRUPO (la copia de cada miembro). reofrece.js cubre los textos 1 a 1; aquí, la misma situación real: solo
// internet, B sin ninguna conexión, y los relés contestan OK a lo de A pero no lo guardan. A manda una foto, una nota de voz y un texto de grupo (todo
// queda en ✓). B vuelve, los relés se portan bien, A escribe N1 y queda ✓✓. A partir de ahí, por hechos:
//  O1  la foto y la nota de voz llegan solas a B (plazo 45 s), enteras, y quedan ✓✓ en A;
//  O2  el texto de grupo llega solo a B, en el chat del grupo, y su copia queda ✓✓;
//  O3  una sola vez cada uno, y B los coloca antes que N1;
//  O4  con otro ✓✓ (N2) no vuelven a salir; lo que A eliminó mientras tanto no sale.
//  O5  si B no tiene la foto y en A quedó a medias (✓ de hoy), la sincronía se la manda por internet.
//  O6  si los relés perdieron los trozos de una foto, A la sube otra vez (una) y B baja la nueva.
// Contraprueba (sin el arreglo): se quedan en ✓. Uso: node reofreceotros.js <dir_build>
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
const TAG = 'REOFRECEOTROS';
const LOGF = path.join(__dirname, 'last_logs_reofreceotros.txt');
const PTAG = (p) => 'p=' + p.name + '_';
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((x) => x.muteTag(PTAG(p))); }
function online(p) { p.noNet = false; relays.forEach((x) => x.wakeTag(PTAG(p))); p.native.setNetwork('cell'); }
// escribe con el reloj atrasado SOLO mientras se escribe y guarda (la hora del msgId): como uno escrito hace rato (llegatarde.js)
function sendViejo(p, t, haceMs) { const real = p.win.Date.now; p.win.Date.now = function () { return real.call(p.win.Date) - haceMs; }; try { sendText(p, t); } finally { p.win.Date.now = real; } }
function adelanta(p, ms) { if (!p.realNow) { const D = p.win.Date, f = D.now; p.realNow = () => f.call(D); } p.skew = (p.skew || 0) + ms; p.win.Date.now = () => p.realNow() + p.skew; }
const MIN = 60000, PLAZO_MS = 10000;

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
  const r = { prueba: 'reofreceotros', build: path.basename(buildDir) };
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log(TAG + ' ' + JSON.stringify(r)); fs.writeFileSync(LOGF, logs.join('\n')); return Promise.all(relays.map((x) => x.stop().catch(() => {}))).then(() => process.exit(ok ? 0 : 1)); };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.error = 'no empareja'; return fin(false); }
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2000);
  // (24-12) el corte del Bluetooth, con los dos saludos ya ✓✓: con carga, 2 s no bastaban y se cortaba antes del intercambio de llaves (2 de 12)
  const saludos = async () => [[A, idB, 'hola B'], [B, idA, 'hola A']].reduce(async (si, [p, cid, t]) => (await si) && (await p.win.vaultLoadMessages(cid)).some((m) => m._own && m.content === t && /^(delivered|read)$/.test(m.status)), Promise.resolve(true));
  r.saludos_s = await waitFor(saludos, 60000);
  radio.block(A.native, B.native);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  const enLinea = () => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet';
  r.en_linea_por_internet_s = await waitFor(enLinea, 60000);
  await sleep(500);

  const mio = async (t) => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && m.content === t) || null;
  const estado = async (t) => { const m = await mio(t); return m ? m.status : null; };
  const ok2 = (s) => s === 'delivered' || s === 'read';
  const enB = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && m.content === t);
  const bubbles = () => Array.from(B.win.document.querySelectorAll('#messages-container .message:not(.progress-placeholder)'));
  const idxB = (t) => bubbles().findIndex((m) => m.textContent.indexOf(t) >= 0);
  const nBurb = (t) => bubbles().filter((m) => m.textContent.indexOf(t) >= 0).length;
  const causas = () => { const s = A.win.bleInterface.net._calStats; return Object.assign({}, (s && s.causas) || {}); };
  // EVENT distintos que A publicó (por la etiqueta de su conexión) desde `t`
  const evDeA = (t) => { const ids = new Set(); relays.forEach((x) => (x.origen || new Map()).forEach((o, id) => { if (o.at >= t && o.tag.indexOf(PTAG(A)) >= 0) ids.add(id); })); return ids.size; };
  const todos = async (l, f) => { for (const t of l) if (!(await f(t))) return false; return true; };

  const PLAZO = 45000, foto = '/9j/' + 'QUJD'.repeat(1500), voz = 'GkXf' + 'Wk9Y'.repeat(1200), G1 = 'G1 al grupo cuando no tenias conexion', GX = 'GX del grupo que A elimina', N1 = 'N1 nuevo', N2 = 'N2 otro nuevo';
  const ga = A.win.bleInterface.groups, g = ga.create('Los dos', [idB]), gid = g.id;
  A.win.NEXO_sendGroupText(gid, JSON.stringify({ type: 'nexo_txt', t: '👥 Creó el grupo' }), 'creó');
  r.grupo_en_B_s = await waitFor(() => !!B.win.bleInterface.groups.get(gid), 30000);
  if (r.grupo_en_B_s === null) return fin(false);
  if (B.win.bleInterface.groups.isInvited(gid)) B.win.bleInterface.groups.acceptInvite(gid);
  await sleep(3000);
  const carga = async (p, cid) => p.win.vaultLoadMessages(cid);
  const adjA = async (tipo) => (await carga(A, idB)).find((m) => m._own && m.attachmentType === tipo) || {};
  const adjB = async (tipo) => (await carga(B, idA)).filter((m) => !m._own && m.attachmentType === tipo);
  const grB = async (t) => (await carga(B, gid)).filter((m) => !m._own && m.content === t);
  const grA = (id) => { const e = ga.st[id]; return e ? e.m[idB] : null; };
  // T-REOF (24-12): un ✓✓ de B que aún no salía cuando se le corta la red (con carga, 8 de 12) llega al volver, con los relés todavía tragando: dispara el
  // reenvío antes de N1, se pierde también, y la espera de ese reenvío (1 min) pasa del plazo. Antes de cortar, nada en camino entre los dos
  const quieto = async (menos) => (await carga(A, idB)).every((m) => !m._own || ok2(m.status) || m.attachmentType === menos) && (await carga(B, idA)).every((m) => !m._own || ok2(m.status));
  r.quieto_s = await waitFor(() => quieto(), 30000);
  offline(B); await sleep(3000);
  relays.forEach((x) => x.tragaTag(PTAG(A)));
  const real = A.win.Date.now, viejo = (min, f) => { A.win.Date.now = function () { return real.call(A.win.Date) - min * MIN; }; try { return f(); } finally { A.win.Date.now = real; } };
  viejo(30, () => A.win.NEXO_sendAttachment('image', foto, { format: 'jpeg', mime: 'image/jpeg' }, { contactId: idB })); await sleep(1500);
  viejo(28, () => A.win.NEXO_sendAttachment('audio', voz, { mime: 'audio/webm', duration: 2 }, { contactId: idB })); await sleep(1500);
  A.win.NEXO_openGroupChat(gid); await sleep(800);
  viejo(26, () => sendText(A, G1)); await sleep(1500);
  viejo(24, () => sendText(A, GX)); await sleep(1500);
  const lg = await carga(A, gid), g1 = (lg.find((m) => m._own && m.content === G1) || {}).msgId, gx = (lg.find((m) => m._own && m.content === GX) || {}).msgId;
  r.todo_en_una_palomita_s = await waitFor(async () => (await adjA('image')).status === 'sent' && (await adjA('audio')).status === 'sent' && grA(g1) === 'sent' && grA(gx) === 'sent', 30000);
  r.estados = [(await adjA('image')).status, (await adjA('audio')).status, grA(g1), grA(gx)];
  if (r.todo_en_una_palomita_s === null) return fin(false);
  await sleep(9000);
  // (24-12) el salto, con B sabiendo ya que no tiene relés: si aún los da por buenos (con carga, 1 de 12), el rato sin red cuenta como silencio de A, lo da
  // por ido, y lo que A dice para volver a verse se lo tragan los relés: B_vuelve no llega nunca
  r.B_sin_reles_s = await waitFor(() => !B.win.bleInterface.net.online(), 60000);
  adelanta(A, 11 * MIN); adelanta(B, 11 * MIN); // más que los 150 s de «en línea» y que los 10 min en que un puntero en su buzón aún puede bajarse
  await waitFor(() => !enLinea(), 30000);
  online(B);
  r.B_vuelve_s = await waitFor(enLinea, 60000);
  await sleep(14000); // el único envío automático de hoy (causa APP) también se lo traga el relé
  // A elimina GX (para sí): la copia de B tampoco debe salir
  ga.olvidaEnvio(gx); await A.win.vaultDeleteMessage(gid, gx); // lo que hace _deleteForMe: la copia de B, ya en ✓, sigue guardada
  relays.forEach((x) => x.noTragaTag(PTAG(A)));
  r.pre_B_no_los_tiene = !(await adjB('image')).length && !(await adjB('audio')).length && !(await grB(G1)).length;
  r.pre_estados = [(await adjA('image')).status, (await adjA('audio')).status, grA(g1)];
  await openChatWith(A, ['B', 'A']);
  sendText(A, N1);
  r.N1_doble_s = await waitFor(async () => ok2(await estado(N1)), 30000);
  const t0 = Date.now(), queda = () => Math.max(500, PLAZO - (Date.now() - t0));
  r.grupo_llega_s = await waitFor(async () => (await grB(G1)).length > 0, queda());
  r.foto_llega_s = await waitFor(async () => (await adjB('image')).length > 0, queda());
  r.voz_llega_s = await waitFor(async () => (await adjB('audio')).length > 0, queda());
  r.dobles_s = await waitFor(async () => ok2((await adjA('image')).status) && ok2((await adjA('audio')).status) && ok2(grA(g1)), queda());
  const entera = async (tipo) => { const l = await adjB(tipo); if (!l.length) return null; const h = await B.win.vaultHydrateAttachments([l[0]]); return (h && h[0] && h[0].attachmentPayload) || null; };
  r.enteras = (await entera('image')) === foto && (await entera('audio')) === voz;
  const tN2 = Date.now(); sendText(A, N2);
  r.N2_doble_s = await waitFor(async () => ok2(await estado(N2)), 30000);
  await sleep(6000);
  r.eventos_tras_N2 = evDeA(tN2);
  const n1 = (await enB(N1))[0] || {}, f0 = (await adjB('image'))[0] || {}, v0 = (await adjB('audio'))[0] || {}, gB = (await grB(G1))[0] || {};
  r.copias = [(await adjB('image')).length, (await adjB('audio')).length, (await grB(G1)).length];
  r.GX_no_llega = !(await grB(GX)).length;
  r.antes_que_N1 = [f0, v0, gB].every((m) => m.timestamp > 0 && m.timestamp < n1.timestamp);
  const pre = r.grupo_en_B_s !== null && r.todo_en_una_palomita_s !== null && r.B_vuelve_s !== null && r.pre_B_no_los_tiene && r.N1_doble_s !== null;
  r.pre = pre;
  r.O1 = pre && r.foto_llega_s !== null && r.voz_llega_s !== null && r.enteras && ok2((await adjA('image')).status) && ok2((await adjA('audio')).status);
  r.O2 = pre && r.grupo_llega_s !== null && ok2(grA(g1));
  r.O3 = pre && r.copias.every((n) => n === 1) && r.antes_que_N1;
  r.O4 = pre && r.N2_doble_s !== null && r.eventos_tras_N2 <= 12 && r.GX_no_llega;
  // O5: B no tiene la foto y en A quedó a medias (✓ sin ✓✓, de hoy): la siguiente sincronía se la manda, también por internet. (F-80b, regla 5, dueño
  // 23-12: si ya tenía ✓✓ no vuelve sola: eso lo prueba apertura.js)
  if (r.O1) {
    await A.win.vaultSaveMessages(idB, (await carga(A, idB)).map((m) => (m._own && m.attachmentType === 'image' ? Object.assign({}, m, { status: 'sent' }) : m)));
    await B.win.vaultSaveMessages(idA, (await carga(B, idA)).filter((m) => m.attachmentType !== 'image'));
    adelanta(A, 10 * MIN); adelanta(B, 10 * MIN); // la espera creciente de lo ya reenviado (1 → 2 → 4 min) ya pasó
    const pideSync = () => { const bi = B.win.bleInterface; bi.ackSystem.sendSessionSync(bi._resolveDeviceIdForNexoId(idA), idA); };
    r.O5_perdida = (await adjB('image')).length === 0; let k = 0;
    r.O5_vuelve_s = await waitFor(async () => { if (k++ % 40 === 0) pideSync(); return (await adjB('image')).length > 0; }, 45000);
  }
  r.O5 = r.O1 && r.O5_perdida && r.O5_vuelve_s !== null && (await entera('image')) === foto;
  // O6: el aviso de otra foto sí llega, pero los relés perdieron sus trozos: B no la puede bajar. Pasado un rato, al ✓✓ de uno nuevo A la sube otra
  // vez y B baja la nueva (no se queda con el aviso viejo hasta que caduque); con más ✓✓ no se vuelve a subir
  if (r.O5) {
    const foto2 = '/9j/' + 'REVG'.repeat(1500), kind = 1064, subidas = () => logs.filter((l) => l.indexOf('[A]') >= 0 && /\(image, \d+ KB\) → buzón de archivos: cifro/.test(l)).length;
    r.O6_quieto_s = await waitFor(() => quieto('image'), 30000); // menos la foto de O5: su ✓ lo puso la prueba a mano y así se queda (29 de 29 vueltas)
    offline(B); await sleep(3000); adelanta(A, 3 * MIN); adelanta(B, 3 * MIN); await waitFor(() => !enLinea(), 30000);
    const s0 = subidas(); A.win.NEXO_sendAttachment('image', foto2, { format: 'jpeg', mime: 'image/jpeg' }, { contactId: idB });
    const nueva = async () => (await carga(A, idB)).filter((m) => m._own && m.attachmentType === 'image').pop() || {};
    r.O6_palomita_s = await waitFor(async () => (await nueva()).status === 'sent' && subidas() === s0 + 1, 20000);
    relays.forEach((x) => { x.events = x.events.filter((e) => e.kind !== kind); });
    online(B);
    r.O6_no_se_baja_s = await waitFor(() => logs.some((l) => l.indexOf('[B]') >= 0 && /no se pudo bajar/.test(l)), 40000);
    adelanta(A, 11 * MIN); adelanta(B, 11 * MIN); await sleep(1000); await waitFor(enLinea, 30000);
    sendText(A, 'N5 nuevo'); await waitFor(async () => ok2(await estado('N5 nuevo')), 30000);
    r.O6_llega_s = await waitFor(async () => (await adjB('image')).length === 2, 30000);
    r.O6_doble_s = await waitFor(async () => ok2((await nueva()).status), 10000);
    r.O6_subidas = subidas() - s0;
  }
  r.O6 = !!r.O5 && r.O6_no_se_baja_s !== null && r.O6_llega_s !== null && r.O6_doble_s !== null && r.O6_subidas === 2;
  ['O1', 'O2', 'O3', 'O4', 'O5', 'O6'].forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k));
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
  return fin(r.O1 && r.O2 && r.O3 && r.O4 && r.O5 && r.O6);
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
