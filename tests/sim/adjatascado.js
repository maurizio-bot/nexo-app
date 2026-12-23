// Diagnóstico nx1e50c95d (08-12, S24 ↔ S23, 3248): un ADJUNTO con su puntero en el buzón de archivos del otro nunca se reenviaba directo:
// la sincronía (ble_sync._syncSendAtt) cedía «ya está en su buzón» SIN límite de tiempo; S24→S23 llevaba 71 h esperando aun con un enlace
// directo entre los dos. Ahora el puntero guarda su hora por contacto (rec.at[cid]) y la sincronía solo cede si es reciente (< 10 min);
// más viejo (o sin hora, de una build anterior) se le manda por el camino que haya.
//   A1 A le manda a B una foto (entregada) y B la pierde; en A queda un puntero VIEJO en el buzón de B (sin ✓✓, de hace 71 h) → una
//      sincronía se la reenvía y B la recupera, entera y una sola vez.
//   A2 contraprueba (blobdup, 3030: la misma foto NO sale por dos caminos): otra foto con su puntero RECIENTE en el buzón de B → la
//      sincronía cede (no la manda por otro camino).
//   A3 el puntero nuevo que se manda al buzón queda con su hora para ese contacto (rec.at[cid]).
// Contraprueba con la build anterior: A1 falla (la sincronía cede para siempre).
// Uso: node adjatascado.js <dir_build>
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

(async () => {
  const radio = new Radio();
  const nat = {}, P = {};
  ['A', 'B'].forEach((n, i) => { nat[n] = new NativePhone(n, Array(5).fill(n + n).join(':') + ':0' + (i + 1), Object.assign({}, opts)); radio.add(nat[n]); nat[n].load(); });
  P.A = await boot('A', nat.A); P.B = await boot('B', nat.B);
  const r = { prueba: 'adjatascado', build: path.basename(buildDir) };
  P.A.win.bleInterface.togglePanel(); r.empareja = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel(); await sleep(800);
  const idA = P.A.win.bleInterface.localNexoId.toLowerCase(), idB = P.B.win.bleInterface.localNexoId.toLowerCase();
  const ack = P.A.win.bleInterface.ackSystem;
  await openChat(P.A, idB);
  const IMG1 = mkImg(16000, 3), IMG2 = mkImg(15000, 5);
  P.A.win.NEXO_sendAttachment('image', IMG1, { format: 'jpeg', mime: 'image/jpeg' }, { contactId: idB });
  r.foto1_llega_s = await waitFor(async () => (await photosOf(P.B, idA)).length === 1, 60000);
  P.A.win.NEXO_sendAttachment('image', IMG2, { format: 'jpeg', mime: 'image/jpeg' }, { contactId: idB });
  r.foto2_llega_s = await waitFor(async () => (await photosOf(P.B, idA)).length === 2, 60000);
  await closeChat(P.A);
  await sleep(2500);
  const ph = await photosOf(P.B, idA);
  const f1 = (ph.find((m) => m.attachmentPayload === IMG1) || ph[0] || {}).msgId, f2 = (ph.find((m) => m.msgId !== f1) || {}).msgId;
  // B pierde las dos; en A, cada una con su puntero en el buzón de B sin ✓✓: la 1 de hace 71 h (y otra sin hora, de una build anterior),
  // la 2 de hace 1 min
  await P.B.win.vaultSaveMessages(idA, (await msgsOf(P.B, idA)).filter((m) => m.msgId !== f1 && m.msgId !== f2));
  // F-80b (regla 5, dueño 23-12): solo se retoma lo que quedó a medias (✓ sin ✓✓) en las últimas 24 h; lo entregado no vuelve solo (apertura.js)
  await P.A.win.vaultSaveMessages(idB, (await msgsOf(P.A, idB)).map((m) => (m.msgId === f1 || m.msgId === f2 ? Object.assign({}, m, { status: 'sent' }) : m)));
  ack._blobRecord('x');
  const now = Date.now(), ptr = { v: 1, hash: 'ab'.repeat(32), raw: 12000, chunks: ['c1'], relays: ['wss://r1'], expires: Math.floor(now / 1000) + 5 * 86400 };
  ack._blobOut.set(f1, { expires: now + 5 * 86400000, rec: null, ptr: ptr, to: { [idB]: 'sent' }, at: { [idB]: now - 71 * 3600000 } });
  ack._blobOut.set(f2, { expires: now + 5 * 86400000, rec: null, ptr: ptr, to: { [idB]: 'sent' }, at: { [idB]: now - 60000 } });
  r.perdidas = !!f1 && !!f2 && !(await photosOf(P.B, idA)).length;
  const bi = P.A.win.bleInterface;
  bi.ackSystem.sendSessionSync(bi._resolveDeviceIdForNexoId(idB), idB);
  r.A1_recupera_vieja_s = await waitFor(async () => (await photosOf(P.B, idA)).some((m) => m.msgId === f1), 60000);
  await sleep(6000);
  r.A1_entera = (await payloadOf(P.B, idA, f1)) === IMG1;
  r.A1_una_vez = (await photosOf(P.B, idA)).filter((m) => m.msgId === f1).length === 1;
  r.A2_reciente_cede = !(await photosOf(P.B, idA)).some((m) => m.msgId === f2) && logs.some((l) => l.indexOf(f2) >= 0 && /ya está en su buzón de archivos/.test(l));
  // A3: un puntero que se manda de verdad al buzón queda con su hora para ese contacto
  ack._blobOut.set('fA3x', { expires: now + 5 * 86400000, rec: null, ptr: ptr, to: {} });
  const sv = bi._sendViaNetMailbox; bi._sendViaNetMailbox = () => Promise.resolve();
  try { await ack._sendBlobPointer(idB, 'fA3x', ack._blobOut.get('fA3x'), { type: 'image' }); } catch (e) { r.A3_err = String(e && e.message); }
  bi._sendViaNetMailbox = sv;
  const a3 = ack._blobOut.get('fA3x') || {};
  r.A3_hora = !!(a3.at && a3.at[idB] && Math.abs(a3.at[idB] - Date.now()) < 60000 && a3.to[idB] === 'sent');
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.empareja && r.foto1_llega_s != null && r.foto2_llega_s != null && r.perdidas && r.A1_recupera_vieja_s != null && r.A1_entera && r.A1_una_vez && r.A2_reciente_cede && r.A3_hora && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ADJATASCADO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_adjatascado.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ADJATASCADO ' + JSON.stringify({ prueba: 'adjatascado', resultado: 'FALLO', error: String(e && e.message) })); fs.writeFileSync(path.join(__dirname, 'last_logs_adjatascado.txt'), logs.join('\n')); process.exit(1); });
